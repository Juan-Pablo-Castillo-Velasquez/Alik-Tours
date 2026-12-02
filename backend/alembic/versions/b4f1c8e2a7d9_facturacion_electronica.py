"""facturación electrónica: configuración del emisor y documentos

Revision ID: b4f1c8e2a7d9
Revises: a9c4e2f6b1d7
Create Date: 2026-12-01
"""

import sqlalchemy as sa

from alembic import op

revision = "b4f1c8e2a7d9"
down_revision = "a9c4e2f6b1d7"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "config_facturacion",
        sa.Column("id_config", sa.Integer(), primary_key=True),
        sa.Column("id_agencia", sa.Integer(), nullable=True, unique=True),
        sa.Column("razon_social", sa.String(200)),
        sa.Column("nombre_comercial", sa.String(200)),
        sa.Column("nit", sa.String(15)),
        sa.Column("dv", sa.String(1)),
        sa.Column("tipo_persona", sa.String(10)),
        sa.Column("regimen_iva", sa.String(30)),
        sa.Column("responsabilidades_fiscales", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("ciiu", sa.String(10)),
        sa.Column("direccion", sa.String(200)),
        sa.Column("municipio", sa.String(100)),
        sa.Column("departamento", sa.String(100)),
        sa.Column("codigo_municipio", sa.String(10)),
        sa.Column("telefono", sa.String(30)),
        sa.Column("correo_facturacion", sa.String(150)),
        sa.Column("resolucion_numero", sa.String(30)),
        sa.Column("resolucion_fecha", sa.Date()),
        sa.Column("prefijo", sa.String(4)),
        sa.Column("rango_desde", sa.Integer()),
        sa.Column("rango_hasta", sa.Integer()),
        sa.Column("vigencia_desde", sa.Date()),
        sa.Column("vigencia_hasta", sa.Date()),
        sa.Column("siguiente_consecutivo", sa.Integer()),
        sa.Column("prefijo_nota_credito", sa.String(6), nullable=False, server_default="NC"),
        sa.Column("siguiente_nota_credito", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("prefijo_nota_debito", sa.String(6), nullable=False, server_default="ND"),
        sa.Column("siguiente_nota_debito", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("ambiente", sa.String(12), nullable=False, server_default="pruebas"),
        sa.Column("proveedor", sa.String(30), nullable=False, server_default="simulado"),
        sa.Column("iva_default", sa.Numeric(5, 2), nullable=False, server_default="19"),
        sa.Column("iva_por_concepto", sa.JSON(), nullable=False, server_default="{}"),
        sa.Column("modelo_ingreso", sa.String(20), nullable=False, server_default="venta_directa"),
        sa.Column("porcentaje_comision", sa.Numeric(5, 2), nullable=False, server_default="10"),
        sa.Column("fecha_actualizacion", sa.TIMESTAMP(), server_default=sa.func.now()),
        sa.CheckConstraint("tipo_persona IS NULL OR tipo_persona IN ('natural', 'juridica')", name="ck_cfgfac_persona"),
        sa.CheckConstraint("ambiente IN ('pruebas', 'produccion')", name="ck_cfgfac_ambiente"),
        sa.CheckConstraint("modelo_ingreso IN ('venta_directa', 'intermediacion')", name="ck_cfgfac_modelo"),
    )

    op.create_table(
        "facturas_electronicas",
        sa.Column("id_factura", sa.Integer(), primary_key=True),
        sa.Column("id_agencia", sa.Integer(), nullable=True),
        sa.Column("tipo", sa.String(15), nullable=False, server_default="factura"),
        sa.Column("prefijo", sa.String(6)),
        sa.Column("consecutivo", sa.Integer()),
        sa.Column("numero", sa.String(30)),
        sa.Column(
            "id_factura_origen",
            sa.Integer(),
            sa.ForeignKey("facturas_electronicas.id_factura", ondelete="SET NULL"),
        ),
        sa.Column("estado", sa.String(12), nullable=False, server_default="borrador"),
        sa.Column("motivo_estado", sa.Text()),
        sa.Column("motivo_nota", sa.Text()),
        sa.Column("clave_idempotencia", sa.String(60), unique=True),
        sa.Column("cufe", sa.String(120)),
        sa.Column("es_prueba", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("ambiente", sa.String(12)),
        sa.Column("proveedor", sa.String(30)),
        sa.Column("fecha_emision", sa.TIMESTAMP()),
        sa.Column("fecha_creacion", sa.TIMESTAMP(), server_default=sa.func.now()),
        sa.Column("adquirente", sa.JSON(), nullable=False, server_default="{}"),
        sa.Column("emisor", sa.JSON(), nullable=False, server_default="{}"),
        sa.Column("resolucion", sa.JSON()),
        sa.Column("lineas", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("subtotal", sa.Numeric(14, 2), nullable=False, server_default="0"),
        sa.Column("iva", sa.Numeric(14, 2), nullable=False, server_default="0"),
        sa.Column("total", sa.Numeric(14, 2), nullable=False, server_default="0"),
        sa.Column("valor_terceros", sa.Numeric(14, 2), nullable=False, server_default="0"),
        sa.Column("forma_pago", sa.String(10), nullable=False, server_default="contado"),
        sa.Column("medio_pago", sa.String(50)),
        sa.Column("id_reserva", sa.Integer(), sa.ForeignKey("reservas.id_reserva", ondelete="SET NULL")),
        sa.Column("id_pago", sa.Integer(), sa.ForeignKey("pagos.id_pago", ondelete="SET NULL")),
        sa.Column("id_cliente", sa.Integer(), sa.ForeignKey("clientes.id_cliente", ondelete="SET NULL")),
        sa.Column("respuesta_proveedor", sa.JSON()),
        sa.Column("xml_url", sa.String(500)),
        sa.Column("pdf_url", sa.String(500)),
        sa.Column("intentos", sa.Integer(), nullable=False, server_default="0"),
        sa.UniqueConstraint("prefijo", "consecutivo", name="uq_factura_prefijo_consecutivo"),
        sa.CheckConstraint(
            "tipo IN ('factura', 'nota_credito', 'nota_debito')",
            name="ck_factura_tipo",
        ),
        sa.CheckConstraint(
            "estado IN ('borrador', 'emitida', 'aceptada', 'rechazada', 'anulada')",
            name="ck_factura_estado",
        ),
    )
    op.create_index("ix_facturas_electronicas_id_factura", "facturas_electronicas", ["id_factura"])
    op.create_index("ix_facturas_electronicas_numero", "facturas_electronicas", ["numero"])
    op.create_index("ix_facturas_electronicas_estado", "facturas_electronicas", ["estado"])
    op.create_index("ix_facturas_electronicas_id_reserva", "facturas_electronicas", ["id_reserva"])
    op.create_index("ix_facturas_electronicas_id_pago", "facturas_electronicas", ["id_pago"])
    op.create_index("ix_facturas_electronicas_id_cliente", "facturas_electronicas", ["id_cliente"])


def downgrade() -> None:
    for indice in ("id_cliente", "id_pago", "id_reserva", "estado", "numero", "id_factura"):
        op.drop_index(f"ix_facturas_electronicas_{indice}", table_name="facturas_electronicas")
    op.drop_table("facturas_electronicas")
    op.drop_table("config_facturacion")
