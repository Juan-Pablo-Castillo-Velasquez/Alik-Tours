"""Aplica los eventos (ya verificados) de una pasarela al ciclo de pago.

Idempotencia: el id del evento se inserta en `eventos_pasarela` (único por
proveedor) en la MISMA transacción que sus efectos. Si algo falla se hace
rollback de todo y la pasarela reintenta; si el evento ya estaba, se
ignora. Distintos eventos del mismo cobro (checkout.session.completed y
payment_intent.succeeded) convergen: aprobar un pago ya 'pagado' no hace
nada.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.agencia import TODAS_LAS_AGENCIAS, id_agencia_actual, usar_agencia
from app.models.pago_pasarela_model import EventoPasarela, Reembolso
from app.models.reserva_model import Pago, Reserva
from app.services.ciclo_pago import (
    ahora_utc,
    bloquear_pago_y_su_reserva,
    dinero,
    registrar_reembolso,
)
from app.services.notificacion_service import crear_notificacion
from app.services.pago_estado_service import cambiar_estado_pago
from app.services.pasarelas.base import (
    EVENTO_APROBADO,
    EVENTO_EXPIRADO,
    EVENTO_FALLIDO,
    EVENTO_INTENTO_FALLIDO,
    EVENTO_REEMBOLSO,
    EventoPago,
)
from app.services.pasarelas.stripe_pasarela import MONEDA, a_unidad_minima

logger = logging.getLogger(__name__)


@dataclass
class ResultadoEvento:
    resultado: str
    reserva_confirmada: Reserva | None = None


def _buscar_id_pago(db: Session, proveedor: str, evento: EventoPago) -> int | None:
    # Multi-agencia: el webhook no trae cabecera de agencia (llega de la
    # pasarela), así que el pago se busca en TODAS y la agencia sale de él.
    if evento.id_pago:
        return evento.id_pago
    q = db.query(Pago.id_pago).execution_options(**TODAS_LAS_AGENCIAS).filter(Pago.pasarela == proveedor)
    if evento.referencia_externa:
        encontrado = q.filter(Pago.referencia_externa == evento.referencia_externa).scalar()
        if encontrado:
            return encontrado
    if evento.intento_externo:
        return q.filter(Pago.intento_externo == evento.intento_externo).scalar()
    return None


def agencia_del_evento(db: Session, proveedor: str, evento: EventoPago) -> int | None:
    """Agencia dueña del pago al que se refiere el evento (None si no se
    encuentra el pago)."""
    id_pago = _buscar_id_pago(db, proveedor, evento)
    if id_pago is None:
        return None
    return db.query(Pago.id_agencia).execution_options(**TODAS_LAS_AGENCIAS).filter(Pago.id_pago == id_pago).scalar()


def procesar_evento(db: Session, proveedor: str, evento: EventoPago) -> ResultadoEvento:
    """Procesa y confirma (commit) un evento verificado, en el contexto de
    la agencia dueña del pago (nunca la de la cabecera de la petición)."""
    agencia = agencia_del_evento(db, proveedor, evento)
    with usar_agencia(agencia if agencia is not None else id_agencia_actual()):
        return _procesar_evento(db, proveedor, evento)


def _procesar_evento(db: Session, proveedor: str, evento: EventoPago) -> ResultadoEvento:
    registro = EventoPasarela(proveedor=proveedor, id_evento=evento.id_evento[:255], tipo=evento.tipo_original[:100])
    db.add(registro)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        logger.info("Evento %s de %s repetido: se ignora", evento.id_evento, proveedor)
        return ResultadoEvento("duplicado")

    resultado = ResultadoEvento("ignorado")
    id_pago = _buscar_id_pago(db, proveedor, evento)
    if evento.tipo in (EVENTO_APROBADO, EVENTO_FALLIDO, EVENTO_EXPIRADO, EVENTO_REEMBOLSO, EVENTO_INTENTO_FALLIDO):
        if id_pago is None:
            resultado = ResultadoEvento("pago_desconocido")
        else:
            pago, reserva = bloquear_pago_y_su_reserva(db, id_pago)
            if pago is None or reserva is None or pago.pasarela != proveedor:
                resultado = ResultadoEvento("pago_desconocido")
            elif evento.tipo == EVENTO_APROBADO:
                resultado = _aprobar(db, pago, reserva, evento)
            elif evento.tipo in (EVENTO_FALLIDO, EVENTO_EXPIRADO):
                resultado = _cerrar_sin_cobro(db, pago, reserva, evento)
            elif evento.tipo == EVENTO_REEMBOLSO:
                resultado = _reembolso(db, pago, evento)
            else:
                # Tarjeta rechazada dentro de Checkout: el cliente puede
                # reintentar en la misma sesión; el pago sigue en proceso.
                resultado = ResultadoEvento("intento_fallido")

    registro.resultado = resultado.resultado[:60]
    registro.detalle = f"id_pago={id_pago}" if id_pago else None
    db.commit()
    return resultado


def _aprobar(db: Session, pago: Pago, reserva: Reserva, evento: EventoPago) -> ResultadoEvento:
    if evento.intento_externo and not pago.intento_externo:
        pago.intento_externo = evento.intento_externo[:255]
    if pago.estado == "pagado":
        return ResultadoEvento("ya_aprobado")

    esperado = a_unidad_minima(pago.monto)
    if (evento.moneda and evento.moneda != MONEDA) or (
        evento.monto_minimo is not None and evento.monto_minimo != esperado
    ):
        # Nunca se aprueba un monto distinto del cobrado: queda en proceso y
        # el equipo lo revisa contra el panel de Stripe.
        logger.error("Pago %s: la pasarela cobró un monto o moneda distintos", pago.id_pago)
        crear_notificacion(
            db,
            tipo="pago",
            titulo=f"Revisar pago #{pago.id_pago}: el monto no coincide",
            mensaje="La pasarela informó un cobro con monto o moneda distintos a los del pago. No se aprobó.",
            id_referencia=reserva.id_reserva,
            commit=False,
        )
        return ResultadoEvento("monto_no_coincide")

    if pago.estado in ("pendiente", "procesando") and reserva.estado in ("pendiente", "confirmada"):
        estado_antes = reserva.estado
        cambiar_estado_pago(
            db,
            pago,
            reserva,
            "pagado",
            f"Pago #{pago.id_pago} aprobado por {pago.pasarela} ({evento.intento_externo or evento.referencia_externa})",
        )
        _reembolsar_excedente(db, pago, reserva)
        confirmada = reserva if estado_antes != "confirmada" and reserva.estado == "confirmada" else None
        return ResultadoEvento("aprobado", confirmada)

    # El dinero llegó para un pago cancelado o una reserva cancelada/vencida
    # (el cliente pagó en una pestaña vieja): se registra para devolverlo.
    if not db.query(Reembolso.id_reembolso).filter(Reembolso.id_pago == pago.id_pago).first():
        registrar_reembolso(
            db,
            pago,
            pago.monto,
            f"Pago recibido por {pago.pasarela} con la reserva #{reserva.id_reserva} "
            f"en estado '{reserva.estado}' y el pago '{pago.estado}': devolver al cliente",
        )
    return ResultadoEvento("reembolso_por_reserva_inactiva")


def _reembolsar_excedente(db: Session, pago: Pago, reserva: Reserva) -> None:
    """Si con este cobro lo pagado supera el total (p. ej. el equipo
    registró un pago en efectivo mientras el cliente pagaba en línea), el
    excedente queda como reembolso pendiente."""
    total = dinero(reserva.precio_total)
    pagado = sum((dinero(p.monto) for p in reserva.pagos if p.estado == "pagado"), dinero(0))
    if pagado > total:
        registrar_reembolso(
            db, pago, min(pagado - total, dinero(pago.monto)), "Pago por encima del total de la reserva: devolver"
        )


def _cerrar_sin_cobro(db: Session, pago: Pago, reserva: Reserva, evento: EventoPago) -> ResultadoEvento:
    if pago.estado not in ("pendiente", "procesando"):
        return ResultadoEvento("sin_cambios")
    if evento.tipo == EVENTO_EXPIRADO:
        cambiar_estado_pago(db, pago, reserva, "cancelado", f"Pago #{pago.id_pago}: la sesión de pago venció sin cobro")
        return ResultadoEvento("expirado")
    cambiar_estado_pago(db, pago, reserva, "rechazado", f"Pago #{pago.id_pago} rechazado por {pago.pasarela}")
    return ResultadoEvento("rechazado")


def _reembolso(db: Session, pago: Pago, evento: EventoPago) -> ResultadoEvento:
    monto = dinero((evento.monto_reembolsado_minimo or 0) / 100)
    if monto <= 0:
        return ResultadoEvento("sin_cambios")
    abiertos = (
        db.query(Reembolso)
        .filter(Reembolso.id_pago == pago.id_pago, Reembolso.estado.in_(("pendiente", "procesando")))
        .order_by(Reembolso.id_reembolso)
        .all()
    )
    if abiertos:
        for r in abiertos:
            r.estado = "completado"
            r.fecha_resolucion = ahora_utc()
            r.referencia_externa = r.referencia_externa or evento.referencia_reembolso
        return ResultadoEvento("reembolso_completado")
    ya_registrado = sum(
        (dinero(r.monto) for r in db.query(Reembolso).filter(Reembolso.id_pago == pago.id_pago).all()), dinero(0)
    )
    if monto <= ya_registrado:
        return ResultadoEvento("sin_cambios")
    registrar_reembolso(
        db,
        pago,
        monto - ya_registrado,
        f"Reembolso hecho desde el panel de {pago.pasarela}",
        estado="completado",
        referencia_externa=evento.referencia_reembolso,
    )
    return ResultadoEvento("reembolso_registrado")
