"""Pasarela Stripe (Checkout alojado por Stripe, modo de prueba).

- La tarjeta nunca pasa por nuestros servidores: el cliente paga en la
  página de Stripe (alcance PCI SAQ A) y vuelve a /pago/resultado.
- El pago se da por aprobado SOLO con el webhook firmado
  (checkout.session.completed con payment_status='paid',
  checkout.session.async_payment_succeeded o payment_intent.succeeded),
  nunca porque el cliente volvió a la página de éxito.
- Cada sesión lleva una clave de idempotencia derivada del id del Pago y
  metadata id_pago/id_reserva para cruzar los eventos con la reserva.

Llaves solo desde el entorno: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET y
STRIPE_PUBLISHABLE_KEY (la única que puede ver el navegador).

Importante (decisión del dueño, dic. 2026): Stripe no abre cuentas a
empresas con sede en Colombia; para cobrar en vivo se necesita una
entidad en un país soportado (p. ej. con Stripe Atlas). En modo de prueba
funciona sin esa restricción. Ver docs/PAGOS-PASARELAS.md.
"""

from __future__ import annotations

import json
import logging
import os
from datetime import UTC, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal

from app.services.pasarelas.base import (
    EVENTO_APROBADO,
    EVENTO_EXPIRADO,
    EVENTO_FALLIDO,
    EVENTO_IGNORADO,
    EVENTO_INTENTO_FALLIDO,
    EVENTO_REEMBOLSO,
    EventoPago,
    FirmaInvalida,
    Pasarela,
    PasarelaError,
    PasarelaNoConfigurada,
    ResultadoReembolso,
    SesionPago,
)

logger = logging.getLogger(__name__)

MONEDA = "cop"

# Stripe trata COP como moneda de DOS decimales: los montos van en la
# unidad mínima (centavos), es decir pesos x 100. "Currencies are
# two-decimal currencies unless otherwise specified. All API requests
# expect amount values in the currency's minor unit [...] `1000` to charge
# 10 USD (or any other two-decimal currency)." COP no aparece en la lista
# de monedas de cero decimales ni en los casos especiales (ISK, HUF, TWD,
# UGX). Límite para COP en métodos distintos de tarjeta: 10 dígitos
# (99,999,999.99 COP); en tarjeta, 12 dígitos.
# Fuente: https://docs.stripe.com/currencies (consultado 2026-12-01).
MAXIMO_MINIMO_COP = 9_999_999_999

# Una sesión de Checkout puede vencer entre 30 minutos y 24 horas después
# de creada (expires_at). Se acota al vencimiento de la reserva.
_SESION_MIN = timedelta(minutes=31)
_SESION_MAX = timedelta(hours=23, minutes=55)


def a_unidad_minima(monto: Decimal | float | int) -> int:
    """Pesos -> centavos (entero) para la API de Stripe."""
    valor = (Decimal(str(monto)) * 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP)
    return int(valor)


def _entero(valor) -> int | None:
    try:
        return int(valor) if valor is not None else None
    except (TypeError, ValueError):
        return None


class StripePasarela(Pasarela):
    nombre = "stripe"

    def __init__(
        self,
        secret_key: str | None,
        webhook_secret: str | None = None,
        publishable_key: str | None = None,
        cliente=None,
    ):
        self._secret_key = secret_key
        self._webhook_secret = webhook_secret
        self.publishable_key = publishable_key
        self._cliente = cliente

    @classmethod
    def desde_entorno(cls) -> StripePasarela:
        secret = os.getenv("STRIPE_SECRET_KEY", "").strip()
        if not secret:
            raise PasarelaNoConfigurada("Falta STRIPE_SECRET_KEY")
        return cls(
            secret_key=secret,
            webhook_secret=os.getenv("STRIPE_WEBHOOK_SECRET", "").strip() or None,
            publishable_key=os.getenv("STRIPE_PUBLISHABLE_KEY", "").strip() or None,
        )

    def _crear_cliente(self):
        import stripe

        return stripe.StripeClient(self._secret_key, max_network_retries=2)

    @property
    def cliente(self):
        if self._cliente is None:
            self._cliente = self._crear_cliente()
        return self._cliente

    # ------------------------------------------------------------------
    # Sesión de pago
    # ------------------------------------------------------------------
    def crear_sesion_pago(
        self,
        pago,
        reserva,
        *,
        descripcion: str,
        url_exito: str,
        url_cancelacion: str,
        correo_cliente: str | None = None,
        expira_en: datetime | None = None,
    ) -> SesionPago:
        monto = a_unidad_minima(pago.monto)
        if monto <= 0 or monto > MAXIMO_MINIMO_COP:
            raise PasarelaError("Monto fuera del rango que acepta la pasarela")
        ahora = datetime.now(UTC)
        vence = ahora + _SESION_MAX
        if expira_en is not None:
            limite = expira_en.replace(tzinfo=UTC) if expira_en.tzinfo is None else expira_en
            vence = min(vence, max(limite, ahora + _SESION_MIN))
        metadata = {"id_pago": str(pago.id_pago), "id_reserva": str(reserva.id_reserva)}
        params = {
            "mode": "payment",
            "line_items": [
                {
                    "quantity": 1,
                    "price_data": {
                        "currency": MONEDA,
                        "unit_amount": monto,
                        "product_data": {"name": descripcion[:250]},
                    },
                }
            ],
            "success_url": url_exito,
            "cancel_url": url_cancelacion,
            "client_reference_id": str(pago.id_pago),
            "metadata": metadata,
            "payment_intent_data": {"metadata": metadata},
            "expires_at": int(vence.timestamp()),
            "locale": "es",
        }
        if correo_cliente:
            params["customer_email"] = correo_cliente
        try:
            sesion = self.cliente.v1.checkout.sessions.create(
                params=params,
                # Un Pago = un intento: un reintento de red devuelve la misma sesión.
                options={"idempotency_key": f"alik-pago-{pago.id_pago}-checkout"},
            )
        except Exception as e:  # noqa: BLE001 - cualquier error del SDK se normaliza
            logger.error("Stripe no creó la sesión del pago %s: %s", pago.id_pago, type(e).__name__)
            raise PasarelaError("No se pudo abrir la sesión de pago") from e
        return SesionPago(referencia_externa=sesion["id"], url=sesion.get("url"))

    def cancelar_sesion(self, referencia_externa: str) -> bool:
        """Cierra la sesión de Checkout. True solo si Stripe la cerró (si el
        cliente ya pagó, Stripe se niega y se devuelve False)."""
        if not referencia_externa or not referencia_externa.startswith("cs_"):
            return False
        try:
            sesion = self.cliente.v1.checkout.sessions.expire(referencia_externa)
        except Exception as e:  # noqa: BLE001 - mejor esfuerzo: la sesión vence sola
            logger.warning("No se pudo cerrar la sesión de Stripe %s: %s", referencia_externa, type(e).__name__)
            return False
        return (sesion or {}).get("status", "expired") == "expired"

    # ------------------------------------------------------------------
    # Reembolsos
    # ------------------------------------------------------------------
    def reembolsar(self, pago, monto: Decimal, *, motivo: str, clave_idempotencia: str) -> ResultadoReembolso:
        if not pago.intento_externo:
            raise PasarelaError("El pago no tiene un cobro de Stripe asociado")
        try:
            reembolso = self.cliente.v1.refunds.create(
                params={
                    "payment_intent": pago.intento_externo,
                    "amount": a_unidad_minima(monto),
                    "metadata": {"id_pago": str(pago.id_pago), "motivo": motivo[:450]},
                },
                options={"idempotency_key": clave_idempotencia},
            )
        except Exception as e:  # noqa: BLE001
            logger.error("Stripe no hizo el reembolso del pago %s: %s", pago.id_pago, type(e).__name__)
            raise PasarelaError("No se pudo hacer el reembolso") from e
        estado = {"succeeded": "completado", "failed": "fallido", "canceled": "fallido"}.get(
            reembolso.get("status"), "procesando"
        )
        return ResultadoReembolso(referencia_externa=reembolso["id"], estado=estado)

    # ------------------------------------------------------------------
    # Webhooks
    # ------------------------------------------------------------------
    def verificar_webhook(self, cuerpo: bytes, firma: str | None) -> EventoPago:
        import stripe

        if not self._webhook_secret:
            raise PasarelaNoConfigurada("Falta STRIPE_WEBHOOK_SECRET")
        if not firma:
            raise FirmaInvalida("Falta la cabecera Stripe-Signature")
        try:
            texto = cuerpo.decode("utf-8")
            # Verifica HMAC-SHA256 y la marca de tiempo (máx. 5 minutos).
            stripe.WebhookSignature.verify_header(texto, firma, self._webhook_secret, tolerance=300)
            evento = json.loads(texto)
        except (stripe.SignatureVerificationError, UnicodeDecodeError, ValueError) as e:
            raise FirmaInvalida("Firma de Stripe inválida") from e
        if not isinstance(evento, dict) or not evento.get("id") or not evento.get("type"):
            raise FirmaInvalida("Evento de Stripe mal formado")
        return self.traducir_evento(evento)

    @staticmethod
    def traducir_evento(evento: dict) -> EventoPago:
        tipo = evento["type"]
        obj = (evento.get("data") or {}).get("object") or {}
        metadata = obj.get("metadata") or {}
        base = {
            "id_evento": evento["id"],
            "tipo_original": tipo,
            "id_pago": _entero(metadata.get("id_pago") or obj.get("client_reference_id")),
            "id_reserva": _entero(metadata.get("id_reserva")),
            "moneda": (obj.get("currency") or "").lower() or None,
            "datos": {"objeto": obj.get("id")},
        }

        if tipo.startswith("checkout.session."):
            sesion = {**base, "referencia_externa": obj.get("id"), "intento_externo": obj.get("payment_intent")}
            sesion["monto_minimo"] = _entero(obj.get("amount_total"))
            if tipo in ("checkout.session.completed", "checkout.session.async_payment_succeeded"):
                # 'unpaid' = método asíncrono (p. ej. transferencia): se
                # espera async_payment_succeeded antes de aprobar.
                if obj.get("payment_status") == "paid":
                    return EventoPago(tipo=EVENTO_APROBADO, **sesion)
                return EventoPago(tipo=EVENTO_IGNORADO, **sesion)
            if tipo == "checkout.session.async_payment_failed":
                return EventoPago(tipo=EVENTO_FALLIDO, **sesion)
            if tipo == "checkout.session.expired":
                return EventoPago(tipo=EVENTO_EXPIRADO, **sesion)
            return EventoPago(tipo=EVENTO_IGNORADO, **sesion)

        if tipo.startswith("payment_intent."):
            intento = {**base, "intento_externo": obj.get("id")}
            if tipo == "payment_intent.succeeded":
                return EventoPago(tipo=EVENTO_APROBADO, monto_minimo=_entero(obj.get("amount_received")), **intento)
            if tipo == "payment_intent.payment_failed":
                return EventoPago(tipo=EVENTO_INTENTO_FALLIDO, **intento)
            if tipo == "payment_intent.canceled":
                return EventoPago(tipo=EVENTO_FALLIDO, **intento)
            return EventoPago(tipo=EVENTO_IGNORADO, **intento)

        if tipo == "charge.refunded":
            reembolsos = ((obj.get("refunds") or {}).get("data")) or []
            return EventoPago(
                tipo=EVENTO_REEMBOLSO,
                intento_externo=obj.get("payment_intent"),
                monto_minimo=_entero(obj.get("amount")),
                monto_reembolsado_minimo=_entero(obj.get("amount_refunded")),
                referencia_reembolso=(reembolsos[0].get("id") if reembolsos else None) or obj.get("id"),
                **base,
            )

        return EventoPago(tipo=EVENTO_IGNORADO, **base)
