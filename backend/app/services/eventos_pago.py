"""Eventos del ciclo de pago (punto de enchufe entre módulos).

Cuando un pago queda aprobado (pasarela, confirmación del equipo o modo
simulado), el módulo de pagos llama a `pago_aprobado(db, pago)`. Otros
módulos (facturación electrónica, notificaciones, contabilidad) se
registran con `al_aprobar_pago(funcion)` sin que pagos tenga que conocerlos.
Igual para anulaciones/reembolsos con `pago_reversado`.

Los oyentes no deben hacer commit: corren dentro de la transacción de quien
emite el evento. Si un oyente falla, se registra el error y el pago NO se
revierte (facturar puede reintentarse; cobrar dos veces no).
"""

from __future__ import annotations

import logging
from collections.abc import Callable

logger = logging.getLogger(__name__)

_al_aprobar: list[Callable] = []
_al_reversar: list[Callable] = []


def al_aprobar_pago(funcion: Callable) -> Callable:
    """Decorador/registro: `funcion(db, pago)` se llama al aprobarse un pago."""
    if funcion not in _al_aprobar:
        _al_aprobar.append(funcion)
    return funcion


def al_reversar_pago(funcion: Callable) -> Callable:
    """`funcion(db, pago, motivo)` se llama al anular o reembolsar un pago."""
    if funcion not in _al_reversar:
        _al_reversar.append(funcion)
    return funcion


def pago_aprobado(db, pago) -> None:
    for f in list(_al_aprobar):
        try:
            f(db, pago)
        except Exception:  # noqa: BLE001 - un oyente no tumba el pago
            logger.exception("Oyente de pago aprobado falló: %s", getattr(f, "__name__", f))


def pago_reversado(db, pago, motivo: str = "") -> None:
    for f in list(_al_reversar):
        try:
            f(db, pago, motivo)
        except Exception:  # noqa: BLE001
            logger.exception("Oyente de pago reversado falló: %s", getattr(f, "__name__", f))
