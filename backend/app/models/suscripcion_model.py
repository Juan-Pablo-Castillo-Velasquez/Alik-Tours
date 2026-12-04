"""Negocio SaaS: planes, suscripciones, cobro, auditoría y modo soporte.

Ver docs/SAAS-PRODUCTO.md (producto) y docs/API-SAAS.md (contrato).

Qué tabla es de quién (docs/MULTI-AGENCIA.md, "Decisión por tabla"):

- Por agencia (mixin DeAgencia, filtradas solas en cada petición):
  `suscripciones` (una por agencia) y `pagos_suscripcion`. La plataforma las
  lee con TODAS_LAS_AGENCIAS y crea filas con `usar_agencia(id)`.
- Globales (plataforma): `planes`, `configuracion_plataforma`,
  `eventos_stripe_billing` (idempotencia del webhook: llega antes de saber
  la agencia), `auditoria_plataforma` (solo inserción) y `sesiones_soporte`.

Dinero: enteros en pesos colombianos (`*_cop`). Stripe trata COP como
moneda de dos decimales: lo que llega de Stripe en centavos se guarda tal
cual en `monto_unidades_menores` y se convierte a pesos en `monto_cop`.
Fechas: TIMESTAMP sin zona, en UTC (app/core/reloj.py).
"""

from sqlalchemy import (
    JSON,
    TIMESTAMP,
    BigInteger,
    Boolean,
    CheckConstraint,
    Column,
    Date,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import relationship

from app.core.database import Base
from app.models.agencia_model import DeAgencia

# JSONB en PostgreSQL (como pide la especificación), JSON en SQLite (pruebas).
JSONB_O_JSON = JSON().with_variant(JSONB(), "postgresql")

ESTADOS_SUSCRIPCION = ("pendiente_verificacion", "prueba", "activa", "vencida", "suspendida", "cancelada")
CICLOS = ("mensual", "anual")
METODOS_COBRO = ("stripe", "manual")
METODOS_PAGO_SUSCRIPCION = ("stripe", "transferencia", "nequi")
ESTADOS_PAGO_SUSCRIPCION = ("pendiente_verificacion", "aprobado", "rechazado")
ACTORES_AUDITORIA = ("superadmin", "sistema", "stripe", "agencia")


def _en(valores: tuple[str, ...]) -> str:
    return "(" + ", ".join(f"'{v}'" for v in valores) + ")"


class Plan(Base):
    __tablename__ = "planes"

    id_plan = Column(Integer, primary_key=True, index=True)
    clave = Column(String(30), nullable=False, unique=True, index=True)
    nombre = Column(String(60), nullable=False)
    descripcion = Column(String(200), nullable=True)
    precio_mensual_cop = Column(BigInteger, nullable=False, default=0)
    precio_anual_cop = Column(BigInteger, nullable=False, default=0)
    precio_mensual_usd_ref = Column(Integer, nullable=False, default=0)
    precio_anual_usd_ref = Column(Integer, nullable=False, default=0)
    # price_id de Stripe Billing (price_...). Van aquí y no en el .env: el
    # superadmin los cambia sin desplegar.
    stripe_price_mensual = Column(String(100), nullable=True)
    stripe_price_anual = Column(String(100), nullable=True)
    # Claves de docs/SAAS-PRODUCTO.md §1.4, validadas con
    # app/services/planes_catalogo.LimitesPlan antes de guardar.
    limites = Column(JSONB_O_JSON, nullable=False, default=dict)
    visible = Column(Boolean, nullable=False, default=True)
    activo = Column(Boolean, nullable=False, default=True)
    orden = Column(Integer, nullable=False, default=0)
    creado_en = Column(TIMESTAMP, server_default=func.now())
    actualizado_en = Column(TIMESTAMP, server_default=func.now(), onupdate=func.now())


class Suscripcion(DeAgencia, Base):
    __tablename__ = "suscripciones"
    __table_args__ = (
        CheckConstraint(f"estado IN {_en(ESTADOS_SUSCRIPCION)}", name="ck_suscripciones_estado"),
        CheckConstraint(f"ciclo IS NULL OR ciclo IN {_en(CICLOS)}", name="ck_suscripciones_ciclo"),
        CheckConstraint(
            f"metodo_cobro IS NULL OR metodo_cobro IN {_en(METODOS_COBRO)}", name="ck_suscripciones_metodo"
        ),
        # Una suscripción por agencia (id_agencia lo agrega DeAgencia).
        UniqueConstraint("id_agencia", name="uq_suscripciones_agencia"),
    )

    id_suscripcion = Column(Integer, primary_key=True, index=True)
    id_plan = Column(Integer, ForeignKey("planes.id_plan", ondelete="RESTRICT"), nullable=False)
    estado = Column(String(25), nullable=False, default="pendiente_verificacion")
    ciclo = Column(String(10), nullable=True)
    metodo_cobro = Column(String(10), nullable=True)
    verificada_en = Column(TIMESTAMP, nullable=True)
    prueba_fin = Column(TIMESTAMP, nullable=True)
    periodo_inicio = Column(TIMESTAMP, nullable=True)
    periodo_fin = Column(TIMESTAMP, nullable=True)
    gracia_hasta = Column(TIMESTAMP, nullable=True)
    suspendida_en = Column(TIMESTAMP, nullable=True)
    # Suspensión del superadmin: un pago (webhook o manual) no la levanta.
    suspension_manual = Column(Boolean, nullable=False, default=False)
    motivo_suspension = Column(String(300), nullable=True)
    cancelada_en = Column(TIMESTAMP, nullable=True)
    cancelar_al_final_periodo = Column(Boolean, nullable=False, default=False)
    # Cambio de plan con cobro manual: se aplica con el siguiente pago aprobado.
    id_plan_siguiente = Column(Integer, ForeignKey("planes.id_plan", ondelete="SET NULL"), nullable=True)
    ciclo_siguiente = Column(String(10), nullable=True)
    stripe_customer_id = Column(String(100), nullable=True, index=True)
    stripe_subscription_id = Column(String(100), nullable=True, index=True)
    # event.created (epoch) del último evento de suscripción de Stripe
    # aplicado: los que llegan fuera de orden y son más viejos se ignoran.
    stripe_evento_ts = Column(BigInteger, nullable=True)
    limites_personalizados = Column(JSONB_O_JSON, nullable=True)
    extensiones_prueba = Column(Integer, nullable=False, default=0)
    # Hitos de aviso ya enviados ("prueba_7:2026-12-09", ...): un correo por hito.
    avisos_enviados = Column(JSONB_O_JSON, nullable=False, default=list)
    creado_en = Column(TIMESTAMP, server_default=func.now())
    actualizado_en = Column(TIMESTAMP, server_default=func.now(), onupdate=func.now())

    plan = relationship("Plan", foreign_keys=[id_plan], lazy="joined")
    plan_siguiente = relationship("Plan", foreign_keys=[id_plan_siguiente], lazy="joined")


class PagoSuscripcion(DeAgencia, Base):
    __tablename__ = "pagos_suscripcion"
    __table_args__ = (
        CheckConstraint(f"metodo IN {_en(METODOS_PAGO_SUSCRIPCION)}", name="ck_pagos_suscripcion_metodo"),
        CheckConstraint(f"estado IN {_en(ESTADOS_PAGO_SUSCRIPCION)}", name="ck_pagos_suscripcion_estado"),
        CheckConstraint("monto_cop >= 0", name="ck_pagos_suscripcion_monto"),
    )

    id_pago_suscripcion = Column(Integer, primary_key=True, index=True)
    id_suscripcion = Column(
        Integer, ForeignKey("suscripciones.id_suscripcion", ondelete="CASCADE"), nullable=False, index=True
    )
    id_plan = Column(Integer, ForeignKey("planes.id_plan", ondelete="RESTRICT"), nullable=False)
    ciclo = Column(String(10), nullable=False, default="mensual")
    metodo = Column(String(15), nullable=False)
    monto_cop = Column(BigInteger, nullable=False, default=0)
    moneda = Column(String(3), nullable=False, default="COP")
    monto_unidades_menores = Column(BigInteger, nullable=True)
    periodo_desde = Column(TIMESTAMP, nullable=True)
    periodo_hasta = Column(TIMESTAMP, nullable=True)
    estado = Column(String(25), nullable=False, default="pendiente_verificacion", index=True)
    referencia = Column(String(100), nullable=True)
    fecha_pago = Column(Date, nullable=True)
    comprobante_ref = Column(String(300), nullable=True)
    stripe_invoice_id = Column(String(100), nullable=True, unique=True)
    verificado_por = Column(Integer, ForeignKey("usuarios.id_usuario", ondelete="SET NULL"), nullable=True)
    verificado_en = Column(TIMESTAMP, nullable=True)
    motivo_rechazo = Column(String(300), nullable=True)
    # Factura de la plataforma a la agencia (pendiente de concepto contable, §2.5).
    factura_plataforma_id = Column(Integer, nullable=True)
    creado_en = Column(TIMESTAMP, server_default=func.now())

    plan = relationship("Plan", lazy="joined")


class EventoStripeBilling(Base):
    """Bandeja de entrada del webhook de Stripe Billing: cada evento
    verificado se guarda ANTES de procesarlo; `procesado_en` solo se marca
    cuando el efecto quedó guardado. Un duplicado ya procesado responde 200
    sin efectos; uno pendiente se vuelve a procesar."""

    __tablename__ = "eventos_stripe_billing"

    id_evento = Column(Integer, primary_key=True, index=True)
    stripe_event_id = Column(String(100), nullable=False, unique=True, index=True)
    tipo = Column(String(80), nullable=False)
    creado_stripe = Column(BigInteger, nullable=True)
    payload = Column(JSONB_O_JSON, nullable=False)
    id_agencia = Column(Integer, nullable=True, index=True)
    recibido_en = Column(TIMESTAMP, server_default=func.now())
    procesado_en = Column(TIMESTAMP, nullable=True)
    intentos = Column(Integer, nullable=False, default=0)
    error = Column(Text, nullable=True)


class AuditoriaPlataforma(Base):
    """Registro de auditoría de la plataforma. Solo inserción: el ORM rechaza
    UPDATE/DELETE (app/services/auditoria.py) y en PostgreSQL un trigger lo
    impide también a nivel de base de datos. Sin FK a agencias a propósito:
    el registro sobrevive a la purga de la agencia."""

    __tablename__ = "auditoria_plataforma"
    __table_args__ = (CheckConstraint(f"actor_tipo IN {_en(ACTORES_AUDITORIA)}", name="ck_auditoria_actor"),)

    id_auditoria = Column(BigInteger().with_variant(Integer, "sqlite"), primary_key=True, index=True)
    fecha = Column(TIMESTAMP, nullable=False, server_default=func.now(), index=True)
    actor_tipo = Column(String(12), nullable=False)
    actor_id = Column(Integer, nullable=True)
    id_agencia = Column(Integer, nullable=True, index=True)
    accion = Column(String(60), nullable=False, index=True)
    motivo = Column(String(300), nullable=True)
    datos_antes = Column(JSONB_O_JSON, nullable=True)
    datos_despues = Column(JSONB_O_JSON, nullable=True)
    ip = Column(String(64), nullable=True)
    user_agent = Column(String(300), nullable=True)
    sesion_soporte_id = Column(Integer, nullable=True, index=True)


class SesionSoporte(Base):
    __tablename__ = "sesiones_soporte"

    id_sesion_soporte = Column(Integer, primary_key=True, index=True)
    id_agencia = Column(Integer, ForeignKey("agencias.id_agencia", ondelete="CASCADE"), nullable=False, index=True)
    id_superadmin = Column(Integer, ForeignKey("usuarios.id_usuario", ondelete="CASCADE"), nullable=False)
    motivo = Column(String(300), nullable=False)
    motivo_escritura = Column(String(300), nullable=True)
    solo_lectura = Column(Boolean, nullable=False, default=True)
    inicio = Column(TIMESTAMP, nullable=False)
    expira_en = Column(TIMESTAMP, nullable=False)
    escritura_habilitada_en = Column(TIMESTAMP, nullable=True)
    cerrada_en = Column(TIMESTAMP, nullable=True)
    ip = Column(String(64), nullable=True)


class ConfiguracionPlataforma(Base):
    """Una sola fila (id 1). Los datos de pago manual (banco, cuenta, Nequi)
    viven aquí y nunca en el código."""

    __tablename__ = "configuracion_plataforma"

    id = Column(Integer, primary_key=True)
    trm_referencia = Column(Integer, nullable=False, default=4000)
    datos_pago_manual = Column(JSONB_O_JSON, nullable=False, default=dict)
    dias_gracia = Column(Integer, nullable=False, default=7)
    dias_prueba = Column(Integer, nullable=False, default=14)
    dias_suspension_a_cancelacion = Column(Integer, nullable=False, default=30)
    dias_retencion_post_cancelacion = Column(Integer, nullable=False, default=90)
    dias_sin_verificar = Column(Integer, nullable=False, default=7)
    actualizado_en = Column(TIMESTAMP, server_default=func.now(), onupdate=func.now())
