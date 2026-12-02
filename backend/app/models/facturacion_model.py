"""Facturación electrónica (centro listo para un proveedor tecnológico).

- `ConfigFacturacion`: una sola fila (por agencia en la fase multi-agencia,
  `id_agencia` nulo hoy) con los datos del emisor, la resolución de
  numeración que autoriza la DIAN y el modelo de ingreso.
- `FacturaElectronica`: facturas, notas crédito y notas débito. Guardan una
  fotografía (snapshot) del adquirente y de las líneas al momento de emitir:
  cambios posteriores del cliente o de la reserva no alteran un documento ya
  expedido.

Los documentos del proveedor SIMULADO quedan con `es_prueba=True` y nunca
llevan CUFE/CUDE: no tienen validez ante la DIAN (ver docs/facturacion-dian.md).
Valores en pesos colombianos enteros guardados como Numeric(14, 2).
"""

from sqlalchemy import (
    JSON,
    TIMESTAMP,
    Boolean,
    CheckConstraint,
    Column,
    Date,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import relationship

from app.core.database import Base
from app.models.agencia_model import DeAgencia

TIPOS_DOCUMENTO = ("factura", "nota_credito", "nota_debito")
ESTADOS_DOCUMENTO = ("borrador", "emitida", "aceptada", "rechazada", "anulada")


class ConfigFacturacion(DeAgencia, Base):
    __tablename__ = "config_facturacion"
    __table_args__ = (
        CheckConstraint("tipo_persona IS NULL OR tipo_persona IN ('natural', 'juridica')", name="ck_cfgfac_persona"),
        CheckConstraint("ambiente IN ('pruebas', 'produccion')", name="ck_cfgfac_ambiente"),
        CheckConstraint("modelo_ingreso IN ('venta_directa', 'intermediacion')", name="ck_cfgfac_modelo"),
    )

    id_config = Column(Integer, primary_key=True)
    # Una sola fila por agencia (multi-agencia, ver agencia_model.py).
    id_agencia = Column(
        Integer, ForeignKey("agencias.id_agencia", ondelete="RESTRICT"), nullable=False, unique=True, index=True
    )

    # --- Emisor ---
    razon_social = Column(String(200))
    nombre_comercial = Column(String(200))
    nit = Column(String(15))
    dv = Column(String(1))
    tipo_persona = Column(String(10))
    # responsable_iva | no_responsable_iva
    regimen_iva = Column(String(30))
    # Códigos del RUT casilla 53 (ej. O-13, O-15, O-23, O-47, R-99-PN).
    responsabilidades_fiscales = Column(JSON, nullable=False, default=list)
    ciiu = Column(String(10))
    direccion = Column(String(200))
    municipio = Column(String(100))
    departamento = Column(String(100))
    codigo_municipio = Column(String(10))
    telefono = Column(String(30))
    correo_facturacion = Column(String(150))

    # --- Resolución de numeración (autorizada por la DIAN) ---
    resolucion_numero = Column(String(30))
    resolucion_fecha = Column(Date)
    prefijo = Column(String(4))
    rango_desde = Column(Integer)
    rango_hasta = Column(Integer)
    vigencia_desde = Column(Date)
    vigencia_hasta = Column(Date)
    # Próximo número a asignar dentro del rango. Se lee y avanza con
    # SELECT ... FOR UPDATE (ver services/facturacion/numeracion.py).
    siguiente_consecutivo = Column(Integer)
    # Las notas no tienen numeración autorizada por la DIAN: serie propia.
    prefijo_nota_credito = Column(String(6), nullable=False, default="NC")
    siguiente_nota_credito = Column(Integer, nullable=False, default=1)
    prefijo_nota_debito = Column(String(6), nullable=False, default="ND")
    siguiente_nota_debito = Column(Integer, nullable=False, default=1)

    # --- Operación ---
    ambiente = Column(String(12), nullable=False, default="pruebas")
    proveedor = Column(String(30), nullable=False, default="simulado")
    iva_default = Column(Numeric(5, 2), nullable=False, default=19)
    # {"hotel": 19, "paquete": 19, "vuelo": 0, "comision": 19} -- lo que no
    # esté aquí usa iva_default. Validar tarifas con el contador.
    iva_por_concepto = Column(JSON, nullable=False, default=dict)
    # venta_directa: se factura el total cobrado. intermediacion: se factura
    # como ingreso propio solo la comisión; el resto se informa como
    # recaudo para terceros (no gravado por la agencia).
    modelo_ingreso = Column(String(20), nullable=False, default="venta_directa")
    porcentaje_comision = Column(Numeric(5, 2), nullable=False, default=10)

    fecha_actualizacion = Column(TIMESTAMP, server_default=func.now(), onupdate=func.now())


class FacturaElectronica(DeAgencia, Base):
    __tablename__ = "facturas_electronicas"
    __table_args__ = (
        # La numeración es de cada agencia (cada una tiene su resolución DIAN).
        UniqueConstraint("id_agencia", "prefijo", "consecutivo", name="uq_factura_prefijo_consecutivo"),
        CheckConstraint(f"tipo IN {TIPOS_DOCUMENTO}", name="ck_factura_tipo"),
        CheckConstraint(f"estado IN {ESTADOS_DOCUMENTO}", name="ck_factura_estado"),
    )

    id_factura = Column(Integer, primary_key=True, index=True)
    tipo = Column(String(15), nullable=False, default="factura")
    # Un borrador (configuración incompleta) todavía no tiene número.
    prefijo = Column(String(6))
    consecutivo = Column(Integer)
    numero = Column(String(30), index=True)
    # Nota crédito/débito -> factura que corrige.
    id_factura_origen = Column(Integer, ForeignKey("facturas_electronicas.id_factura", ondelete="SET NULL"))
    estado = Column(String(12), nullable=False, default="borrador", index=True)
    # Por qué quedó en borrador o fue rechazada (visible para el admin).
    motivo_estado = Column(Text)
    motivo_nota = Column(Text)
    # factura-pago-<id> / nc-factura-<id>: impide duplicar un documento
    # si el evento de pago llega dos veces.
    clave_idempotencia = Column(String(60), unique=True)

    cufe = Column(String(120))
    es_prueba = Column(Boolean, nullable=False, default=True)
    ambiente = Column(String(12))
    proveedor = Column(String(30))
    fecha_emision = Column(TIMESTAMP)
    fecha_creacion = Column(TIMESTAMP, server_default=func.now())

    adquirente = Column(JSON, nullable=False, default=dict)
    emisor = Column(JSON, nullable=False, default=dict)
    resolucion = Column(JSON)
    lineas = Column(JSON, nullable=False, default=list)
    subtotal = Column(Numeric(14, 2), nullable=False, default=0)
    iva = Column(Numeric(14, 2), nullable=False, default=0)
    total = Column(Numeric(14, 2), nullable=False, default=0)
    # Recaudo para terceros (modelo de intermediación): informativo.
    valor_terceros = Column(Numeric(14, 2), nullable=False, default=0)
    forma_pago = Column(String(10), nullable=False, default="contado")
    medio_pago = Column(String(50))

    id_reserva = Column(Integer, ForeignKey("reservas.id_reserva", ondelete="SET NULL"), index=True)
    id_pago = Column(Integer, ForeignKey("pagos.id_pago", ondelete="SET NULL"), index=True)
    id_cliente = Column(Integer, ForeignKey("clientes.id_cliente", ondelete="SET NULL"), index=True)

    respuesta_proveedor = Column(JSON)
    xml_url = Column(String(500))
    pdf_url = Column(String(500))
    intentos = Column(Integer, nullable=False, default=0)

    factura_origen = relationship("FacturaElectronica", remote_side=[id_factura])
