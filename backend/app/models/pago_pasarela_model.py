"""Tablas del ciclo de pago con pasarela: reembolsos y eventos de webhook.

- `reembolsos`: dinero que hay que devolver (o que ya se devolvió) de un
  pago aprobado. Se crea al cancelar una reserva con pagos aprobados, al
  recibir dinero por la pasarela para una reserva ya cancelada o vencida, o
  cuando la pasarela avisa un reembolso hecho desde su panel. El pago sigue
  'pagado' (el dinero SÍ se recibió); el reembolso es el registro aparte.
- `eventos_pasarela`: id de cada evento de webhook ya procesado. La
  restricción única hace que un evento repetido (Stripe reintenta y puede
  entregar dos veces) se ignore sin volver a aplicar nada.
"""

from sqlalchemy import TIMESTAMP, CheckConstraint, Column, ForeignKey, Integer, Numeric, String, Text, UniqueConstraint
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.core.database import Base
from app.models.agencia_model import DeAgencia

ESTADOS_REEMBOLSO = ("pendiente", "procesando", "completado", "fallido")


class Reembolso(DeAgencia, Base):
    __tablename__ = "reembolsos"
    __table_args__ = (
        CheckConstraint("monto > 0", name="ck_reembolso_monto"),
        CheckConstraint(f"estado IN {ESTADOS_REEMBOLSO}", name="ck_reembolso_estado"),
    )

    id_reembolso = Column(Integer, primary_key=True, index=True)
    id_pago = Column(Integer, ForeignKey("pagos.id_pago"), nullable=False, index=True)
    id_reserva = Column(Integer, ForeignKey("reservas.id_reserva"), nullable=False, index=True)
    monto = Column(Numeric(14, 2), nullable=False)
    motivo = Column(String(255), nullable=False)
    estado = Column(String(20), nullable=False, default="pendiente")
    # Id del reembolso en la pasarela (re_... en Stripe) o la referencia de
    # la transferencia con la que el equipo devolvió el dinero a mano.
    referencia_externa = Column(String(255), nullable=True)
    fecha_creacion = Column(TIMESTAMP, server_default=func.now())
    fecha_resolucion = Column(TIMESTAMP, nullable=True)
    id_empleado_responsable = Column(Integer, ForeignKey("empleados.id_empleado", ondelete="SET NULL"))

    pago = relationship("Pago")
    reserva = relationship("Reserva")


class EventoPasarela(Base):
    __tablename__ = "eventos_pasarela"
    __table_args__ = (UniqueConstraint("proveedor", "id_evento", name="uq_evento_pasarela"),)

    id = Column(Integer, primary_key=True)
    proveedor = Column(String(20), nullable=False)
    id_evento = Column(String(255), nullable=False)
    tipo = Column(String(100), nullable=False)
    # Qué se hizo con el evento (aprobado, duplicado, ignorado, monto_no_coincide...).
    resultado = Column(String(60), nullable=True)
    detalle = Column(Text, nullable=True)
    recibido_en = Column(TIMESTAMP, server_default=func.now())
