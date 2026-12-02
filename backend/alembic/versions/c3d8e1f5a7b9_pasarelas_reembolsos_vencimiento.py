"""pasarelas de pago, reembolsos, eventos de webhook y vencimiento de reservas

- Columnas de dinero Numeric(10,2) -> Numeric(14,2): con (10,2) el máximo
  era 99.999.999,99 COP, menos que un paquete grupal o una reserva grande.
- pagos.pasarela / referencia_externa / intento_externo (Stripe).
- reservas.expira_en: vencimiento de las reservas pendientes sin pago.
  Las reservas pendientes que ya existían quedan sin vencimiento (NULL):
  se acordaron antes de esta regla y no se cancelan solas.
- reembolsos y eventos_pasarela (idempotencia de webhooks).
- Regla editable `reservas_vencimiento_horas` = 48 en Configuración.

Revision ID: c3d8e1f5a7b9
Revises: a9c4e2f6b1d7
Create Date: 2026-12-01
"""

import sqlalchemy as sa

from alembic import op

revision = "c3d8e1f5a7b9"
down_revision = "a9c4e2f6b1d7"
branch_labels = None
depends_on = None

COLUMNAS_DINERO = [
    ("paquetes", "precio_base", False),
    ("paquetes", "precio_nino", True),
    ("paquetes", "precio_infante", True),
    ("reserva_habitaciones", "precio_acordado", True),
    ("reserva_servicios", "precio_acordado", True),
    ("pagos", "monto", False),
    ("servicios", "precio_base", False),
    ("servicio_proveedor", "precio_proveedor", True),
    ("habitaciones", "precio_noche", False),
]


def _vistas_dependientes() -> list[tuple[str, str]]:
    """Vistas de Postgres que dependen de las tablas con columnas de dinero.

    Postgres no deja cambiar el tipo de una columna usada por una vista
    (vista_paquetes_populares usa paquetes.precio_base), así que se guardan
    sus definiciones, se borran y se recrean después del cambio de tipo.
    """
    bind = op.get_bind()
    if bind.dialect.name != "postgresql":
        return []
    tablas = sorted({t for t, _, _ in COLUMNAS_DINERO})
    filas = bind.execute(
        sa.text(
            """
            SELECT DISTINCT v.relname, pg_get_viewdef(v.oid, true)
            FROM pg_depend d
            JOIN pg_rewrite r ON r.oid = d.objid
            JOIN pg_class v ON v.oid = r.ev_class
            JOIN pg_class t ON t.oid = d.refobjid
            WHERE v.relkind = 'v' AND t.relname = ANY(:tablas)
              AND v.relnamespace = 'public'::regnamespace
            """
        ),
        {"tablas": tablas},
    ).fetchall()
    return [(nombre, definicion) for nombre, definicion in filas]


def _cambiar_tipo_dinero(desde: sa.Numeric, hacia: sa.Numeric) -> None:
    vistas = _vistas_dependientes()
    for nombre, _ in vistas:
        op.execute(f'DROP VIEW IF EXISTS "{nombre}"')
    for tabla, columna, nula in COLUMNAS_DINERO:
        op.alter_column(
            tabla,
            columna,
            existing_type=desde,
            type_=hacia,
            existing_nullable=nula,
        )
    for nombre, definicion in vistas:
        op.execute(f'CREATE VIEW "{nombre}" AS {definicion}')


def upgrade() -> None:
    _cambiar_tipo_dinero(sa.Numeric(10, 2), sa.Numeric(14, 2))

    op.add_column("reservas", sa.Column("expira_en", sa.TIMESTAMP(), nullable=True))
    op.create_index("ix_reservas_expira_en", "reservas", ["expira_en"])

    op.add_column("pagos", sa.Column("pasarela", sa.String(20), nullable=True))
    op.add_column("pagos", sa.Column("referencia_externa", sa.String(255), nullable=True))
    op.add_column("pagos", sa.Column("intento_externo", sa.String(255), nullable=True))
    op.create_index("ix_pagos_referencia_externa", "pagos", ["referencia_externa"])
    op.create_index("ix_pagos_intento_externo", "pagos", ["intento_externo"])

    op.create_table(
        "reembolsos",
        sa.Column("id_reembolso", sa.Integer(), primary_key=True),
        sa.Column("id_pago", sa.Integer(), sa.ForeignKey("pagos.id_pago"), nullable=False),
        sa.Column("id_reserva", sa.Integer(), sa.ForeignKey("reservas.id_reserva"), nullable=False),
        sa.Column("monto", sa.Numeric(14, 2), nullable=False),
        sa.Column("motivo", sa.String(255), nullable=False),
        sa.Column("estado", sa.String(20), nullable=False, server_default="pendiente"),
        sa.Column("referencia_externa", sa.String(255), nullable=True),
        sa.Column("fecha_creacion", sa.TIMESTAMP(), server_default=sa.func.now()),
        sa.Column("fecha_resolucion", sa.TIMESTAMP(), nullable=True),
        sa.Column(
            "id_empleado_responsable",
            sa.Integer(),
            sa.ForeignKey("empleados.id_empleado", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.CheckConstraint("monto > 0", name="ck_reembolso_monto"),
        sa.CheckConstraint(
            "estado IN ('pendiente', 'procesando', 'completado', 'fallido')", name="ck_reembolso_estado"
        ),
    )
    op.create_index("ix_reembolsos_id_reembolso", "reembolsos", ["id_reembolso"])
    op.create_index("ix_reembolsos_id_pago", "reembolsos", ["id_pago"])
    op.create_index("ix_reembolsos_id_reserva", "reembolsos", ["id_reserva"])

    op.create_table(
        "eventos_pasarela",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("proveedor", sa.String(20), nullable=False),
        sa.Column("id_evento", sa.String(255), nullable=False),
        sa.Column("tipo", sa.String(100), nullable=False),
        sa.Column("resultado", sa.String(60), nullable=True),
        sa.Column("detalle", sa.Text(), nullable=True),
        sa.Column("recibido_en", sa.TIMESTAMP(), server_default=sa.func.now()),
        sa.UniqueConstraint("proveedor", "id_evento", name="uq_evento_pasarela"),
    )

    op.execute(
        sa.text(
            "INSERT INTO configuracion_sistema (clave, valor, descripcion) "
            "SELECT 'reservas_vencimiento_horas', '48', "
            "'Horas que se guarda una reserva pendiente sin pago antes de cancelarse sola (48 = 2 días)' "
            "WHERE NOT EXISTS (SELECT 1 FROM configuracion_sistema WHERE clave = 'reservas_vencimiento_horas')"
        )
    )


def downgrade() -> None:
    op.execute(sa.text("DELETE FROM configuracion_sistema WHERE clave = 'reservas_vencimiento_horas'"))
    op.drop_table("eventos_pasarela")
    op.drop_index("ix_reembolsos_id_reserva", table_name="reembolsos")
    op.drop_index("ix_reembolsos_id_pago", table_name="reembolsos")
    op.drop_index("ix_reembolsos_id_reembolso", table_name="reembolsos")
    op.drop_table("reembolsos")
    op.drop_index("ix_pagos_intento_externo", table_name="pagos")
    op.drop_index("ix_pagos_referencia_externa", table_name="pagos")
    op.drop_column("pagos", "intento_externo")
    op.drop_column("pagos", "referencia_externa")
    op.drop_column("pagos", "pasarela")
    op.drop_index("ix_reservas_expira_en", table_name="reservas")
    op.drop_column("reservas", "expira_en")
    # Volver a (10,2) falla si ya hay montos que no caben: es intencional.
    _cambiar_tipo_dinero(sa.Numeric(14, 2), sa.Numeric(10, 2))
