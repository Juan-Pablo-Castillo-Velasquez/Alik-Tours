"""Oyentes de los eventos de pago (app/services/eventos_pago.py).

- Pago aprobado -> factura de ese pago (idempotente por pago).
- Pago reversado (anulación/reembolso) -> nota crédito de su factura, o
  anulación si nunca llegó a expedirse.

Corren dentro de la transacción de quien emite el evento y no hacen
commit. Todo va en un SAVEPOINT: si la facturación falla, se deshace solo
lo de facturación y el pago sigue su curso (facturar se puede reintentar
desde el panel; cobrar dos veces no).
"""

import logging

from app.models.facturacion_model import FacturaElectronica
from app.services.eventos_pago import al_aprobar_pago, al_reversar_pago
from app.services.facturacion.servicio import anular_o_acreditar, clave_factura_pago, facturar_pago

logger = logging.getLogger(__name__)


@al_aprobar_pago
def facturar_pago_aprobado(db, pago) -> None:
    try:
        with db.begin_nested():
            facturar_pago(db, pago)
    except Exception:
        logger.exception("No se pudo facturar el pago %s; queda para reintento manual", getattr(pago, "id_pago", "?"))


@al_reversar_pago
def acreditar_pago_reversado(db, pago, motivo: str = "") -> None:
    try:
        with db.begin_nested():
            factura = (
                db.query(FacturaElectronica)
                .filter(FacturaElectronica.clave_idempotencia == clave_factura_pago(pago.id_pago))
                .first()
            )
            if factura is not None:
                anular_o_acreditar(db, factura, motivo or "Pago reversado")
    except Exception:
        logger.exception("No se pudo emitir la nota crédito del pago %s", getattr(pago, "id_pago", "?"))
