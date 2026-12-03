"""Cobro de la suscripción con Stripe Billing (cuenta de la PLATAFORMA).

Capa adaptable: las rutas y el ciclo de suscripción usan `proveedor()`,
que por defecto es `StripeBilling` (SDK oficial con
STRIPE_BILLING_SECRET_KEY / STRIPE_BILLING_WEBHOOK_SECRET). Las pruebas lo
reemplazan con `usar_proveedor(falso)` (no hay red hacia Stripe). La cuenta
de Stripe Billing es DISTINTA de las credenciales de pasarela de cada
agencia (STRIPE_SECRET_KEY, app/services/pasarelas).

- Checkout en modo subscription (la tarjeta nunca toca nuestro servidor:
  página alojada por Stripe, alcance PCI SAQ A). Clave de idempotencia
  derivada de la operación (agencia + plan + ciclo + hora).
- Customer Portal para tarjeta, facturas, cancelar y cambiar de plan.
- Webhook propio de la plataforma: firma verificada, evento guardado en
  `eventos_stripe_billing` ANTES de procesarlo y marcado como procesado
  solo cuando el efecto quedó guardado (idempotente ante reintentos y
  duplicados). Los eventos de suscripción más viejos que el último
  aplicado se ignoran (llegan fuera de orden).
"""

from __future__ import annotations

import json
import logging
from datetime import UTC, datetime, timedelta
from typing import Protocol

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core import reloj
from app.core.agencia import TODAS_LAS_AGENCIAS, usar_agencia
from app.core.config import settings
from app.core.errores_negocio import ErrorNegocio
from app.models.agencia_model import Agencia
from app.models.suscripcion_model import EventoStripeBilling, PagoSuscripcion, Plan, Suscripcion
from app.services import auditoria, suscripciones
from app.services.suscripciones import STRIPE

logger = logging.getLogger(__name__)

MAX_INTENTOS = 5
MAPEO_ESTADOS = {
    "active": "activa",
    "past_due": "vencida",
    "unpaid": "suspendida",
    "canceled": "cancelada",
}


class FirmaInvalida(Exception):
    pass


class NoConfigurado(Exception):
    pass


class ErrorProveedor(Exception):
    pass


class ProveedorCobro(Protocol):
    def crear_checkout(
        self,
        *,
        price_id: str,
        id_agencia: int,
        customer_id: str | None,
        correo: str | None,
        url_exito: str,
        url_cancelacion: str,
        metadata: dict,
        clave_idempotencia: str,
    ) -> dict: ...

    def crear_portal(self, *, customer_id: str, url_retorno: str) -> str: ...

    def cambiar_precio(self, *, subscription_id: str, price_id: str, clave_idempotencia: str) -> None: ...

    def cancelar_al_final(self, *, subscription_id: str, cancelar: bool) -> None: ...

    def verificar_webhook(self, cuerpo: bytes, firma: str | None) -> dict: ...


class StripeBilling:
    """Implementación real con el SDK de Stripe (v1 namespace)."""

    def __init__(self, secret_key: str, webhook_secret: str | None):
        self._secret_key = secret_key
        self._webhook_secret = webhook_secret
        self._cliente = None

    @classmethod
    def desde_settings(cls) -> StripeBilling:
        secreto = (settings.STRIPE_BILLING_SECRET_KEY or "").strip()
        if not secreto:
            raise NoConfigurado("Falta STRIPE_BILLING_SECRET_KEY")
        return cls(secreto, (settings.STRIPE_BILLING_WEBHOOK_SECRET or "").strip() or None)

    @property
    def cliente(self):
        if self._cliente is None:
            import stripe

            self._cliente = stripe.StripeClient(self._secret_key, max_network_retries=2)
        return self._cliente

    def crear_checkout(
        self, *, price_id, id_agencia, customer_id, correo, url_exito, url_cancelacion, metadata, clave_idempotencia
    ) -> dict:
        params = {
            "mode": "subscription",
            "line_items": [{"price": price_id, "quantity": 1}],
            "client_reference_id": str(id_agencia),
            "metadata": metadata,
            # Los eventos customer.subscription.* traen la agencia aquí.
            "subscription_data": {"metadata": metadata},
            "success_url": url_exito,
            "cancel_url": url_cancelacion,
            "locale": "es",
        }
        if customer_id:
            params["customer"] = customer_id
        elif correo:
            params["customer_email"] = correo
        try:
            sesion = self.cliente.v1.checkout.sessions.create(
                params=params, options={"idempotency_key": clave_idempotencia}
            )
        except Exception as e:  # noqa: BLE001 - errores del SDK se normalizan
            logger.error("Stripe Billing no creó el Checkout de la agencia %s: %s", id_agencia, type(e).__name__)
            raise ErrorProveedor("No se pudo abrir el pago con tarjeta") from e
        return {"id": sesion["id"], "url": sesion.get("url")}

    def crear_portal(self, *, customer_id, url_retorno) -> str:
        try:
            sesion = self.cliente.v1.billing_portal.sessions.create(
                params={"customer": customer_id, "return_url": url_retorno, "locale": "es"}
            )
        except Exception as e:  # noqa: BLE001
            logger.error("Stripe Billing no abrió el portal: %s", type(e).__name__)
            raise ErrorProveedor("No se pudo abrir el portal de pagos") from e
        return sesion["url"]

    def cambiar_precio(self, *, subscription_id, price_id, clave_idempotencia) -> None:
        try:
            sub = self.cliente.v1.subscriptions.retrieve(subscription_id)
            item = sub["items"]["data"][0]["id"]
            self.cliente.v1.subscriptions.update(
                subscription_id,
                params={"items": [{"id": item, "price": price_id}], "proration_behavior": "none"},
                options={"idempotency_key": clave_idempotencia},
            )
        except Exception as e:  # noqa: BLE001
            logger.error("Stripe Billing no cambió el precio de %s: %s", subscription_id, type(e).__name__)
            raise ErrorProveedor("No se pudo cambiar el plan en Stripe") from e

    def cancelar_al_final(self, *, subscription_id, cancelar) -> None:
        try:
            self.cliente.v1.subscriptions.update(subscription_id, params={"cancel_at_period_end": cancelar})
        except Exception as e:  # noqa: BLE001
            logger.error("Stripe Billing no actualizó la cancelación de %s: %s", subscription_id, type(e).__name__)
            raise ErrorProveedor("No se pudo actualizar la cancelación en Stripe") from e

    def verificar_webhook(self, cuerpo: bytes, firma: str | None) -> dict:
        import stripe

        if not self._webhook_secret:
            raise NoConfigurado("Falta STRIPE_BILLING_WEBHOOK_SECRET")
        if not firma:
            raise FirmaInvalida("Falta la cabecera Stripe-Signature")
        try:
            texto = cuerpo.decode("utf-8")
            stripe.WebhookSignature.verify_header(texto, firma, self._webhook_secret, tolerance=300)
            evento = json.loads(texto)
        except (stripe.SignatureVerificationError, UnicodeDecodeError, ValueError) as e:
            raise FirmaInvalida("Firma de Stripe inválida") from e
        if not isinstance(evento, dict) or not evento.get("id") or not evento.get("type"):
            raise FirmaInvalida("Evento de Stripe mal formado")
        return evento


_proveedor_forzado: ProveedorCobro | None = None


def usar_proveedor(proveedor: ProveedorCobro | None) -> None:
    """Pruebas: reemplaza a Stripe por un doble (None vuelve al real)."""
    global _proveedor_forzado
    _proveedor_forzado = proveedor


def disponible() -> bool:
    return _proveedor_forzado is not None or bool((settings.STRIPE_BILLING_SECRET_KEY or "").strip())


def proveedor() -> ProveedorCobro:
    if _proveedor_forzado is not None:
        return _proveedor_forzado
    try:
        return StripeBilling.desde_settings()
    except NoConfigurado as e:
        raise ErrorNegocio(
            503, "stripe_no_configurado", "El pago con tarjeta no está disponible. Usa transferencia o Nequi."
        ) from e


def plan_publico(plan: Plan | None, *, con_privados: bool = False) -> dict | None:
    if plan is None:
        return None
    datos = {
        "clave": plan.clave,
        "nombre": plan.nombre,
        "descripcion": plan.descripcion,
        "precio_mensual_cop": int(plan.precio_mensual_cop or 0),
        "precio_anual_cop": int(plan.precio_anual_cop or 0),
        "precio_mensual_usd_ref": int(plan.precio_mensual_usd_ref or 0),
        "precio_anual_usd_ref": int(plan.precio_anual_usd_ref or 0),
        "limites": dict(plan.limites or {}),
        "orden": plan.orden,
        "visible": bool(plan.visible),
        "stripe_disponible": disponible() and bool(plan.stripe_price_mensual or plan.stripe_price_anual),
    }
    if con_privados:
        datos.update(
            activo=bool(plan.activo),
            stripe_price_mensual=plan.stripe_price_mensual,
            stripe_price_anual=plan.stripe_price_anual,
        )
    return datos


def _llamar(funcion, *args, **kwargs):
    try:
        return funcion(*args, **kwargs)
    except ErrorProveedor as e:
        raise ErrorNegocio(502, "error_stripe", str(e) or "Stripe no respondió. Intenta de nuevo.") from e


# ─── Acciones de la agencia ───────────────────────────────────────────────


def iniciar_checkout(db: Session, sus: Suscripcion, agencia: Agencia, plan: Plan, ciclo: str, correo: str | None):
    from app.services import urls_agencia

    if not disponible():
        proveedor()  # lanza 503 stripe_no_configurado
    price = plan.stripe_price_anual if ciclo == "anual" else plan.stripe_price_mensual
    if not price:
        raise ErrorNegocio(409, "plan_sin_precio_stripe", f"El plan {plan.nombre} aún no se puede pagar con tarjeta.")
    suscripciones.exigir_sin_excesos(db, sus, plan)
    metadata = {"id_agencia": str(agencia.id_agencia), "plan": plan.clave, "ciclo": ciclo}
    clave = f"alik-suscripcion-ag{agencia.id_agencia}-{plan.clave}-{ciclo}-{reloj.ahora():%Y%m%d%H}"
    return _llamar(
        proveedor().crear_checkout,
        price_id=price,
        id_agencia=agencia.id_agencia,
        customer_id=sus.stripe_customer_id,
        correo=correo,
        url_exito=urls_agencia.url_suscripcion(agencia, checkout="ok"),
        url_cancelacion=urls_agencia.url_suscripcion(agencia, checkout="cancelado"),
        metadata=metadata,
        clave_idempotencia=clave,
    )


def abrir_portal(sus: Suscripcion, agencia: Agencia) -> str:
    from app.services import urls_agencia

    if not disponible():
        proveedor()
    if not sus.stripe_customer_id:
        raise ErrorNegocio(409, "sin_cliente_stripe", "Aún no has pagado con tarjeta: elige un plan primero.")
    return _llamar(
        proveedor().crear_portal, customer_id=sus.stripe_customer_id, url_retorno=urls_agencia.url_suscripcion(agencia)
    )


def cambiar_precio(sus: Suscripcion, price_id: str, clave_plan: str, ciclo: str) -> None:
    _llamar(
        proveedor().cambiar_precio,
        subscription_id=sus.stripe_subscription_id,
        price_id=price_id,
        clave_idempotencia=f"alik-cambio-plan-{sus.stripe_subscription_id}-{clave_plan}-{ciclo}-{reloj.ahora():%Y%m%d%H}",
    )


def cancelar_al_final(sus: Suscripcion, cancelar: bool) -> None:
    _llamar(proveedor().cancelar_al_final, subscription_id=sus.stripe_subscription_id, cancelar=cancelar)


# ─── Webhook ──────────────────────────────────────────────────────────────


def _fecha(epoch) -> datetime | None:
    try:
        return datetime.fromtimestamp(int(epoch), UTC).replace(tzinfo=None) if epoch else None
    except (TypeError, ValueError):
        return None


def _id(valor) -> str | None:
    """Stripe manda a veces el id y a veces el objeto expandido."""
    if isinstance(valor, dict):
        return valor.get("id")
    return valor or None


def _buscar(db: Session, *, id_agencia=None, subscription_id=None, customer_id=None) -> Suscripcion | None:
    q = db.query(Suscripcion).execution_options(**TODAS_LAS_AGENCIAS)
    if id_agencia:
        try:
            sus = q.filter(Suscripcion.id_agencia == int(id_agencia)).first()
        except (TypeError, ValueError):
            sus = None
        if sus is not None:
            return sus
    if subscription_id:
        sus = q.filter(Suscripcion.stripe_subscription_id == subscription_id).first()
        if sus is not None:
            return sus
    if customer_id:
        return q.filter(Suscripcion.stripe_customer_id == customer_id).first()
    return None


def _plan_por_price(db: Session, price_id: str | None) -> tuple[Plan | None, str | None]:
    if not price_id:
        return None, None
    plan = db.query(Plan).filter(Plan.stripe_price_mensual == price_id).first()
    if plan is not None:
        return plan, "mensual"
    plan = db.query(Plan).filter(Plan.stripe_price_anual == price_id).first()
    return (plan, "anual") if plan is not None else (None, None)


def _subscription_de_factura(factura: dict) -> str | None:
    sub = _id(factura.get("subscription"))
    if sub:
        return sub
    # API 2025+: invoice.parent.subscription_details.subscription
    detalles = ((factura.get("parent") or {}).get("subscription_details")) or {}
    return _id(detalles.get("subscription"))


def _estado_desde_stripe(db: Session, sus: Suscripcion, destino: str, motivo: str, **kw) -> None:
    """Aplica un estado que viene de Stripe respetando la suspensión manual
    del superadmin (un pago no la levanta) e ignorando transiciones que la
    tabla no permite (p. ej. vencida sobre cancelada): reintentar el evento
    no lo arreglaría."""
    if sus.suspension_manual and sus.estado == "suspendida" and destino != "cancelada":
        return
    if destino == sus.estado:
        return
    if destino not in suscripciones.TRANSICIONES.get(sus.estado, set()):
        logger.warning("Stripe pidió %s -> %s en la agencia %s: se ignora", sus.estado, destino, sus.id_agencia)
        return
    suscripciones.transicionar(db, sus, destino, STRIPE, motivo, **kw)


def _checkout_completado(db: Session, obj: dict) -> int | None:
    metadata = obj.get("metadata") or {}
    sus = _buscar(db, id_agencia=obj.get("client_reference_id") or metadata.get("id_agencia"))
    if sus is None:
        return None
    sus.stripe_customer_id = _id(obj.get("customer")) or sus.stripe_customer_id
    sus.stripe_subscription_id = _id(obj.get("subscription")) or sus.stripe_subscription_id
    if obj.get("payment_status") == "paid" and obj.get("mode") == "subscription":
        plan = db.query(Plan).filter(Plan.clave == metadata.get("plan")).first()
        if plan is not None:
            suscripciones._fijar_plan(db, sus, plan, metadata.get("ciclo") or "mensual")
        sus.metodo_cobro = "stripe"
        _estado_desde_stripe(db, sus, "activa", "Pago con tarjeta confirmado")
    return sus.id_agencia


def _suscripcion_actualizada(db: Session, obj: dict, creado: int | None, borrada: bool) -> int | None:
    metadata = obj.get("metadata") or {}
    sus = _buscar(
        db,
        id_agencia=metadata.get("id_agencia"),
        subscription_id=obj.get("id"),
        customer_id=_id(obj.get("customer")),
    )
    if sus is None:
        return None
    if creado is not None and sus.stripe_evento_ts is not None and int(creado) < sus.stripe_evento_ts:
        return sus.id_agencia  # evento viejo que llegó tarde: no pisa lo nuevo
    if creado is not None:
        sus.stripe_evento_ts = int(creado)
    sus.stripe_subscription_id = obj.get("id") or sus.stripe_subscription_id
    sus.stripe_customer_id = _id(obj.get("customer")) or sus.stripe_customer_id
    sus.metodo_cobro = "stripe"
    items = ((obj.get("items") or {}).get("data")) or []
    item = items[0] if items else {}
    plan, ciclo = _plan_por_price(db, _id(item.get("price") or {}))
    if plan is not None:
        suscripciones._fijar_plan(db, sus, plan, ciclo)
    # Desde la API 2025-03-31 el periodo vive en cada item; antes, arriba.
    fin = _fecha(item.get("current_period_end") or obj.get("current_period_end"))
    inicio = _fecha(item.get("current_period_start") or obj.get("current_period_start"))
    if fin:
        sus.periodo_fin = fin
    if inicio:
        sus.periodo_inicio = inicio
    sus.cancelar_al_final_periodo = bool(obj.get("cancel_at_period_end"))
    if borrada:
        _estado_desde_stripe(db, sus, "cancelada", "Stripe canceló la suscripción")
        return sus.id_agencia
    destino = MAPEO_ESTADOS.get(obj.get("status") or "")
    if destino is not None:
        _estado_desde_stripe(db, sus, destino, f"Stripe: {obj.get('status')}")
    return sus.id_agencia


def _price_de_linea(linea: dict) -> str | None:
    if linea.get("price"):
        return _id(linea["price"])
    # API 2025+: lines.data[].pricing.price_details.price
    return _id(((linea.get("pricing") or {}).get("price_details") or {}).get("price"))


class EventoSinAgencia(Exception):
    """Una factura pagada que aún no se puede asociar a ninguna agencia: se
    responde 500 para que Stripe (y el proceso periódico) la reintenten
    cuando ya haya llegado el evento que vincula al cliente."""


def _factura_pagada(db: Session, obj: dict) -> int | None:
    detalles = ((obj.get("parent") or {}).get("subscription_details")) or {}
    sus = _buscar(
        db,
        id_agencia=(obj.get("metadata") or {}).get("id_agencia") or (detalles.get("metadata") or {}).get("id_agencia"),
        subscription_id=_subscription_de_factura(obj),
        customer_id=_id(obj.get("customer")),
    )
    if sus is None:
        raise EventoSinAgencia(f"Factura {obj.get('id')} sin agencia asociada")
    lineas = ((obj.get("lines") or {}).get("data")) or []
    linea = lineas[0] if lineas else {}
    periodo = linea.get("period") or {}
    desde = _fecha(periodo.get("start") or obj.get("period_start"))
    hasta = _fecha(periodo.get("end") or obj.get("period_end"))
    plan, ciclo = _plan_por_price(db, _price_de_linea(linea))
    plan = plan or sus.plan
    ciclo = ciclo or sus.ciclo or "mensual"
    moneda = (obj.get("currency") or "cop").upper()
    menores = int(obj.get("amount_paid") or 0)
    id_factura = obj.get("id")
    existente = (
        db.query(PagoSuscripcion)
        .execution_options(**TODAS_LAS_AGENCIAS)
        .filter(PagoSuscripcion.stripe_invoice_id == id_factura)
        .first()
    )
    if existente is None:
        with usar_agencia(sus.id_agencia):
            db.add(
                PagoSuscripcion(
                    id_suscripcion=sus.id_suscripcion,
                    id_plan=plan.id_plan,
                    ciclo=ciclo,
                    metodo="stripe",
                    # Stripe trata COP como moneda de dos decimales: centavos → pesos.
                    monto_cop=menores // 100 if moneda == "COP" else 0,
                    moneda=moneda,
                    monto_unidades_menores=menores,
                    periodo_desde=desde,
                    periodo_hasta=hasta,
                    estado="aprobado",
                    referencia=obj.get("number") or id_factura,
                    fecha_pago=reloj.ahora().date(),
                    stripe_invoice_id=id_factura,
                    verificado_en=reloj.ahora(),
                    creado_en=reloj.ahora(),
                )
            )
            db.flush()
        auditoria.registrar(
            db,
            accion="stripe.pago",
            actor_tipo="stripe",
            id_agencia=sus.id_agencia,
            despues={"factura": id_factura, "monto_unidades_menores": menores, "moneda": moneda},
        )
    sus.metodo_cobro = "stripe"
    sus.stripe_customer_id = _id(obj.get("customer")) or sus.stripe_customer_id
    if hasta and (sus.periodo_fin is None or hasta > sus.periodo_fin):
        sus.periodo_fin = hasta
    if sus.estado == "activa":
        sus.gracia_hasta = None
    _estado_desde_stripe(db, sus, "activa", "Pago con tarjeta recibido")
    return sus.id_agencia


def _factura_fallida(db: Session, obj: dict) -> int | None:
    sus = _buscar(db, subscription_id=_subscription_de_factura(obj), customer_id=_id(obj.get("customer")))
    if sus is None:
        return None
    # Solo desde activa: un reintento fallido con la suscripción ya vencida
    # no reinicia la gracia.
    if sus.estado == "activa":
        dias = suscripciones.configuracion(db).dias_gracia
        _estado_desde_stripe(
            db, sus, "vencida", "Stripe no pudo cobrar el plan", gracia_hasta=reloj.ahora() + timedelta(days=dias)
        )
    return sus.id_agencia


def aplicar_evento(db: Session, evento: dict) -> tuple[str, int | None]:
    """Aplica el efecto de un evento (sin commit). (resultado, id_agencia)."""
    tipo = evento.get("type")
    obj = (evento.get("data") or {}).get("object") or {}
    creado = evento.get("created")
    if tipo == "checkout.session.completed":
        return "procesado", _checkout_completado(db, obj)
    if tipo in ("customer.subscription.created", "customer.subscription.updated"):
        return "procesado", _suscripcion_actualizada(db, obj, creado, borrada=False)
    if tipo == "customer.subscription.deleted":
        return "procesado", _suscripcion_actualizada(db, obj, creado, borrada=True)
    if tipo == "invoice.paid":
        return "procesado", _factura_pagada(db, obj)
    if tipo == "invoice.payment_failed":
        return "procesado", _factura_fallida(db, obj)
    return "ignorado", None


def _procesar_fila(db: Session, id_evento: int) -> str:
    fila = db.get(EventoStripeBilling, id_evento)
    try:
        resultado, id_agencia = aplicar_evento(db, fila.payload)
        fila.intentos = (fila.intentos or 0) + 1
        fila.procesado_en = reloj.ahora()
        fila.error = None
        fila.id_agencia = id_agencia
        db.commit()
        return resultado
    except Exception as e:
        db.rollback()
        fila = db.get(EventoStripeBilling, id_evento)
        fila.intentos = (fila.intentos or 0) + 1
        fila.error = f"{type(e).__name__}: {e}"[:1000]
        db.commit()
        raise


def recibir_evento(db: Session, evento: dict) -> str:
    """Guarda el evento verificado (bandeja durable) y lo procesa.
    "duplicado" si ya se había procesado; si quedó pendiente, se reintenta."""
    fila = db.query(EventoStripeBilling).filter(EventoStripeBilling.stripe_event_id == evento["id"]).first()
    if fila is not None and fila.procesado_en is not None:
        return "duplicado"
    if fila is None:
        fila = EventoStripeBilling(
            stripe_event_id=evento["id"],
            tipo=evento.get("type") or "",
            creado_stripe=evento.get("created"),
            payload=evento,
            recibido_en=reloj.ahora(),
            intentos=0,
        )
        db.add(fila)
        try:
            db.commit()
        except IntegrityError:
            # Otro proceso guardó el mismo evento al mismo tiempo.
            db.rollback()
            return "duplicado"
    return _procesar_fila(db, fila.id_evento)


def reprocesar_pendientes(db: Session) -> int:
    """Proceso periódico: reintenta eventos guardados que fallaron."""
    pendientes = [
        f.id_evento
        for f in db.query(EventoStripeBilling)
        .filter(EventoStripeBilling.procesado_en.is_(None), EventoStripeBilling.intentos < MAX_INTENTOS)
        .order_by(EventoStripeBilling.creado_stripe, EventoStripeBilling.id_evento)
        .all()
    ]
    hechos = 0
    for id_evento in pendientes:
        try:
            _procesar_fila(db, id_evento)
            hechos += 1
        except Exception:  # noqa: BLE001
            logger.exception("Sigue fallando el evento de Stripe Billing %s", id_evento)
    return hechos
