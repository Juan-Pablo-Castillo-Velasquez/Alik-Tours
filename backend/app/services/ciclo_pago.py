"""Ciclo de vida del pago de una reserva: montos, cancelación, reembolsos y
vencimiento de reservas pendientes.

Reglas (todas en el backend):
- Anticipo del 50% en pesos enteros con ROUND_HALF_UP; el saldo absorbe
  la diferencia (total 150.001 -> anticipo 75.001, saldo 75.000).
- Ningún pago (cliente o equipo) puede superar el saldo pendiente, y se
  valida con la reserva bloqueada (SELECT ... FOR UPDATE).
- Orden de bloqueo en todo el módulo: primero la reserva, luego sus pagos.
  Así dos caminos concurrentes (webhook, confirmación del equipo,
  cancelación, vencimiento) nunca se bloquean en cruz.
- Cancelar una reserva cancela sus pagos pendientes/en proceso y, por cada
  pago aprobado, registra un reembolso pendiente y emite pago_reversado.
- Una reserva 'pendiente' sin pagos aprobados ni en proceso se cancela
  sola al llegar a `expira_en` y libera su cupo (habitaciones, salidas,
  sillas de vuelo cuentan solo reservas pendientes/confirmadas).
"""

from __future__ import annotations

import logging
from datetime import UTC, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy.orm import Session

from app.core.cache import delete_pattern
from app.models.pago_pasarela_model import Reembolso
from app.models.reserva_model import HistorialReserva, Pago, Reserva
from app.services import eventos_pago
from app.services.notificacion_service import crear_notificacion
from app.services.pago_estado_service import cambiar_estado_pago

logger = logging.getLogger(__name__)

ESTADOS_RESERVA_PAGABLE = ("pendiente", "confirmada")
PAGOS_ABIERTOS = ("pendiente", "procesando")
_UN_PESO = Decimal("1")
_CENTAVO = Decimal("0.01")


class ErrorCobro(Exception):
    """Regla de cobro incumplida; la ruta la traduce a HTTP."""

    def __init__(self, status_code: int, detail: str):
        self.status_code = status_code
        self.detail = detail
        super().__init__(detail)


def ahora_utc() -> datetime:
    """UTC sin zona (así se guardan los TIMESTAMP del proyecto)."""
    return datetime.now(UTC).replace(tzinfo=None)


def dinero(valor) -> Decimal:
    return Decimal(str(valor or 0)).quantize(_CENTAVO, rounding=ROUND_HALF_UP)


def anticipo_de(total) -> Decimal:
    """50% del total redondeado a pesos enteros (ROUND_HALF_UP)."""
    return (Decimal(str(total or 0)) * Decimal("0.5")).quantize(_UN_PESO, rounding=ROUND_HALF_UP)


def total_aprobado(reserva: Reserva) -> Decimal:
    return sum((dinero(p.monto) for p in reserva.pagos if p.estado == "pagado"), Decimal("0"))


def saldo_de(reserva: Reserva) -> Decimal:
    return max(dinero(reserva.precio_total) - total_aprobado(reserva), Decimal("0"))


def pesos(valor) -> str:
    return f"${float(valor):,.0f}".replace(",", ".")


# ---------------------------------------------------------------------------
# Montos
# ---------------------------------------------------------------------------


def monto_a_cobrar(reserva: Reserva, tipo_pago: str) -> tuple[Decimal, str]:
    """Monto que corresponde cobrar (nunca uno propuesto por el navegador).

    Lanza ErrorCobro si no hay nada que cobrar o si el anticipo ya se pagó."""
    total = dinero(reserva.precio_total)
    if total <= 0:
        raise ErrorCobro(422, "Esta reserva no tiene habitaciones ni servicios asociados, no hay nada que cobrar")
    pagado = total_aprobado(reserva)
    saldo = max(total - pagado, Decimal("0"))
    if saldo <= 0:
        raise ErrorCobro(409, "Esta reserva ya está pagada en su totalidad")
    if tipo_pago == "parcial":
        if pagado > 0:
            raise ErrorCobro(409, "El anticipo ya fue pagado; ahora corresponde pagar el saldo")
        return anticipo_de(total), "anticipo (50%)"
    return saldo, {"saldo": "saldo", "completo": "completo"}.get(tipo_pago, "completo")


def validar_monto_contra_saldo(reserva: Reserva, monto, excluir_id_pago: int | None = None) -> None:
    """El monto de un pago nunca supera lo que falta por pagar."""
    monto = dinero(monto)
    if monto <= 0:
        raise ErrorCobro(422, "El monto del pago debe ser mayor que cero")
    pagado = sum(
        (dinero(p.monto) for p in reserva.pagos if p.estado == "pagado" and p.id_pago != excluir_id_pago),
        Decimal("0"),
    )
    saldo = max(dinero(reserva.precio_total) - pagado, Decimal("0"))
    if monto > saldo:
        raise ErrorCobro(409, f"El monto ({pesos(monto)}) supera el saldo pendiente de la reserva ({pesos(saldo)})")


def exigir_reserva_pagable(reserva: Reserva, ahora: datetime | None = None) -> None:
    if reserva.estado not in ESTADOS_RESERVA_PAGABLE:
        raise ErrorCobro(409, f"Esta reserva está en estado '{reserva.estado}', no admite pagos")
    if reserva_vencida(reserva, ahora):
        raise ErrorCobro(409, "Esta reserva venció porque no se pagó a tiempo. Haz una nueva reserva.")


def existe_pago_abierto(reserva: Reserva, excluir_id_pago: int | None = None) -> bool:
    return any(p.estado in PAGOS_ABIERTOS and p.id_pago != excluir_id_pago for p in reserva.pagos)


def bloquear_reserva(db: Session, id_reserva: int) -> Reserva | None:
    return db.query(Reserva).filter(Reserva.id_reserva == id_reserva).with_for_update().first()


def bloquear_pago(db: Session, id_pago: int) -> Pago | None:
    return db.query(Pago).filter(Pago.id_pago == id_pago).with_for_update().first()


def bloquear_pago_y_su_reserva(db: Session, id_pago: int) -> tuple[Pago | None, Reserva | None]:
    """Bloquea en el orden del módulo (reserva -> pago) partiendo del pago."""
    id_reserva = db.query(Pago.id_reserva).filter(Pago.id_pago == id_pago).scalar()
    if id_reserva is None:
        return None, None
    reserva = bloquear_reserva(db, id_reserva)
    pago = bloquear_pago(db, id_pago)
    return pago, reserva


# ---------------------------------------------------------------------------
# Vencimiento
# ---------------------------------------------------------------------------


def calcular_expira_en(db: Session, desde: datetime | None = None) -> datetime:
    from app.services.reglas_reserva import horas_vencimiento

    return (desde or ahora_utc()) + timedelta(hours=horas_vencimiento(db))


def reserva_vencida(reserva: Reserva, ahora: datetime | None = None) -> bool:
    return bool(
        reserva.estado == "pendiente" and reserva.expira_en is not None and reserva.expira_en <= (ahora or ahora_utc())
    )


def _tiene_pagos_vivos(reserva: Reserva) -> bool:
    return any(p.estado in ("pagado", "procesando") for p in reserva.pagos)


def invalidar_caches_reservas() -> None:
    delete_pattern("reservas:list:*")
    delete_pattern("paquetes:detalle:*")
    delete_pattern("vuelos:*")
    delete_pattern("hoteles:combo:*")
    delete_pattern("pagos:list:*")
    delete_pattern("kpi:dashboard:resumen")


def vencer_reserva(db: Session, reserva: Reserva, ahora: datetime | None = None) -> bool:
    """Cancela una reserva vencida (la reserva ya debe estar bloqueada). No
    hace commit. Devuelve False si no corresponde vencerla."""
    if not reserva_vencida(reserva, ahora) or _tiene_pagos_vivos(reserva):
        return False
    for pago in reserva.pagos:
        if pago.estado == "pendiente":
            cambiar_estado_pago(db, pago, reserva, "cancelado", f"Pago #{pago.id_pago} cancelado: la reserva venció")
    reserva.estado = "cancelada"
    db.add(
        HistorialReserva(
            id_reserva=reserva.id_reserva,
            estado_anterior="pendiente",
            estado_nuevo="cancelada",
            comentarios="Reserva vencida: no se pagó antes del plazo. Se liberó el cupo.",
        )
    )
    crear_notificacion(
        db,
        tipo="reserva",
        titulo="Tu reserva venció",
        mensaje=(
            f"La reserva #{reserva.id_reserva} se canceló porque no se pagó a tiempo. "
            "Si todavía quieres viajar, puedes hacer una nueva reserva o escribirnos."
        ),
        id_referencia=reserva.id_reserva,
        id_cliente=reserva.id_cliente,
        commit=False,
    )
    return True


def vencer_reservas_pendientes(db: Session, ahora: datetime | None = None, limite: int = 200) -> int:
    """Cancela las reservas pendientes vencidas sin pagos aprobados ni en
    proceso y libera su inventario. Hace commit solo si venció alguna."""
    ahora = ahora or ahora_utc()
    ids = [
        fila[0]
        for fila in db.query(Reserva.id_reserva)
        .filter(Reserva.estado == "pendiente", Reserva.expira_en.isnot(None), Reserva.expira_en <= ahora)
        .order_by(Reserva.expira_en)
        .limit(limite)
        .all()
    ]
    if not ids:
        return 0
    vencidas = 0
    for id_reserva in ids:
        # skip_locked: si otra transacción la tiene (un pago entrando), se
        # deja para la próxima pasada en vez de esperar.
        reserva = db.query(Reserva).filter(Reserva.id_reserva == id_reserva).with_for_update(skip_locked=True).first()
        if reserva is not None and vencer_reserva(db, reserva, ahora):
            vencidas += 1
    if vencidas:
        db.commit()
        invalidar_caches_reservas()
        logger.info("Reservas vencidas y canceladas: %s", vencidas)
    else:
        db.rollback()
    return vencidas


def vencer_reservas_seguro(db: Session) -> None:
    """Versión perezosa para llamar al inicio de una consulta: nunca tumba
    la petición (si falla, se registra y la próxima pasada lo intenta)."""
    try:
        vencer_reservas_pendientes(db)
    except Exception:  # noqa: BLE001
        db.rollback()
        logger.exception("No se pudieron vencer las reservas pendientes")


def vencer_reservas_todas_las_agencias(db: Session) -> int:
    """Pasada del proceso en segundo plano (app/main.py): no hay petición ni
    agencia en el contexto, así que se recorre cada agencia con la suya
    fijada. Así el historial, las notificaciones y la caché que se tocan
    quedan en la agencia correcta y se usan sus propias reglas de
    vencimiento. Devuelve cuántas agencias se procesaron."""
    from app.core.agencia import usar_agencia
    from app.models.agencia_model import Agencia

    ids = [fila[0] for fila in db.query(Agencia.id_agencia).order_by(Agencia.id_agencia).all()]
    for id_agencia in ids:
        with usar_agencia(id_agencia):
            vencer_reservas_seguro(db)
    return len(ids)


# ---------------------------------------------------------------------------
# Cancelación y reembolsos
# ---------------------------------------------------------------------------


def registrar_reembolso(
    db: Session,
    pago: Pago,
    monto,
    motivo: str,
    *,
    estado: str = "pendiente",
    referencia_externa: str | None = None,
    id_empleado: int | None = None,
    emitir_reverso: bool | None = None,
) -> Reembolso:
    """Registra dinero por devolver/devuelto de un pago. La primera vez que
    un pago APROBADO tiene reembolso se emite pago_reversado (una sola vez
    por pago). `emitir_reverso` lo decide quien llama (True/False) cuando
    sabe si el reembolso es total o parcial (reembolso manual del panel).
    No hace commit."""
    if emitir_reverso is None:
        ya_reversado = db.query(Reembolso.id_reembolso).filter(Reembolso.id_pago == pago.id_pago).first() is not None
        emitir_reverso = not ya_reversado
    reembolso = Reembolso(
        id_pago=pago.id_pago,
        id_reserva=pago.id_reserva,
        monto=dinero(monto),
        motivo=motivo[:255],
        estado=estado,
        referencia_externa=referencia_externa,
        fecha_resolucion=ahora_utc() if estado == "completado" else None,
        id_empleado_responsable=id_empleado,
    )
    db.add(reembolso)
    db.flush()
    crear_notificacion(
        db,
        tipo="pago",
        titulo=f"Reembolso {'registrado' if estado == 'completado' else 'por gestionar'} — Reserva #{pago.id_reserva}",
        mensaje=f"Pago #{pago.id_pago}: {pesos(reembolso.monto)}. {motivo}",
        id_referencia=pago.id_reserva,
        commit=False,
    )
    if pago.estado == "pagado" and emitir_reverso:
        eventos_pago.pago_reversado(db, pago, motivo)
    return reembolso


def total_reembolsado(db: Session, pago: Pago) -> Decimal:
    """Suma de los reembolsos registrados de un pago (pendientes, en proceso,
    completados y fallidos: un fallido se reintenta, sigue comprometido)."""
    montos = db.query(Reembolso.monto).filter(Reembolso.id_pago == pago.id_pago).all()
    return sum((dinero(m) for (m,) in montos), dinero(0))


def reembolsar_pago(db: Session, pago: Pago, monto, motivo: str, id_empleado: int | None = None) -> Reembolso:
    """Reembolso manual (total o parcial) de un pago aprobado, desde el panel.
    Valida el saldo reembolsable y emite pago_reversado solo cuando con este
    reembolso el pago queda devuelto por completo: la facturación responde a
    ese evento con una nota crédito por el total, que no corresponde a una
    devolución parcial. No hace commit."""
    if pago.estado != "pagado":
        raise ErrorCobro(409, "Solo se puede reembolsar un pago aprobado")
    ya = total_reembolsado(db, pago)
    disponible = dinero(pago.monto) - ya
    monto = disponible if monto is None else dinero(monto)
    if monto <= 0:
        raise ErrorCobro(422, "El monto a reembolsar debe ser mayor que cero")
    if disponible <= 0:
        raise ErrorCobro(409, "Este pago ya tiene reembolsado todo su valor")
    if monto > disponible:
        raise ErrorCobro(422, f"El monto supera lo que queda por reembolsar de este pago ({pesos(disponible)})")
    total = ya + monto >= dinero(pago.monto)
    tipo = "total" if total else "parcial"
    return registrar_reembolso(
        db,
        pago,
        monto,
        f"Reembolso {tipo} desde el panel: {motivo}",
        id_empleado=id_empleado,
        emitir_reverso=total,
    )


def resolver_pagos_por_cancelacion(
    db: Session, reserva: Reserva, motivo: str, id_empleado: int | None = None
) -> list[Reembolso]:
    """Al cancelar una reserva (ya bloqueada): cancela los pagos pendientes
    o en proceso y registra un reembolso pendiente por cada pago aprobado.
    No hace commit."""
    reembolsos = []
    sesiones_a_cerrar = []
    pagos = db.query(Pago).filter(Pago.id_reserva == reserva.id_reserva).order_by(Pago.id_pago).with_for_update().all()
    for pago in pagos:
        if pago.estado in PAGOS_ABIERTOS:
            cambiar_estado_pago(
                db,
                pago,
                reserva,
                "cancelado",
                f"Pago #{pago.id_pago} cancelado por la cancelación de la reserva",
                id_empleado=id_empleado,
            )
            if pago.pasarela == "stripe" and pago.referencia_externa:
                sesiones_a_cerrar.append(pago.referencia_externa)
        elif pago.estado == "pagado":
            existente = db.query(Reembolso).filter(Reembolso.id_pago == pago.id_pago).first()
            if existente is None:
                reembolsos.append(
                    registrar_reembolso(
                        db,
                        pago,
                        pago.monto,
                        f"Cancelación de la reserva #{reserva.id_reserva}: {motivo}",
                        id_empleado=id_empleado,
                    )
                )
    if sesiones_a_cerrar:
        _cerrar_sesiones_stripe(sesiones_a_cerrar)
    return reembolsos


def _cerrar_sesiones_stripe(referencias: list[str]) -> None:
    """Mejor esfuerzo: que el cliente ya no pueda pagar una reserva
    cancelada. Si igual paga, el webhook registra un reembolso."""
    from app.services.pasarelas import PasarelaError, StripePasarela

    try:
        pasarela = StripePasarela.desde_entorno()
    except PasarelaError:
        return
    for referencia in referencias:
        pasarela.cancelar_sesion(referencia)


def cancelar_reserva(
    db: Session, reserva: Reserva, comentario: str, motivo_reembolso: str, id_empleado: int | None = None
) -> list[Reembolso]:
    """Cancela una reserva (bloqueada) con sus pagos. No hace commit."""
    estado_anterior = reserva.estado
    reembolsos = resolver_pagos_por_cancelacion(db, reserva, motivo_reembolso, id_empleado)
    reserva.estado = "cancelada"
    db.add(
        HistorialReserva(
            id_reserva=reserva.id_reserva,
            estado_anterior=estado_anterior,
            estado_nuevo="cancelada",
            id_empleado_responsable=id_empleado,
            comentarios=comentario
            + (
                f" — {len(reembolsos)} reembolso(s) pendiente(s) por {pesos(sum(r.monto for r in reembolsos))}"
                if reembolsos
                else ""
            ),
        )
    )
    return reembolsos
