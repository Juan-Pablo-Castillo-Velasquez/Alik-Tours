"""SaaS: planes, suscripciones, pagos de suscripción, eventos de Stripe Billing,
auditoría de plataforma (solo inserción), sesiones de soporte y configuración
de la plataforma.

- Siembra los planes de docs/SAAS-PRODUCTO.md §1.3-1.4 (prueba, inicial,
  profesional, empresarial) y "fundador" (oculto, sin límites).
- Cada agencia existente recibe su suscripción: la agencia 1 (Alik Tours) y
  toda agencia sin plan conocido quedan en "fundador", activa.
- agencias: ciudad y evidencia de aceptación de términos del alta pública.
- auditoria_plataforma: en PostgreSQL un trigger rechaza UPDATE y DELETE.

Los valores de los planes se copian aquí a propósito (una migración no debe
cambiar si mañana cambia el catálogo en el código).

Revision ID: b7d3e9f1a2c4
Revises: f4a7c2d9e1b3
Create Date: 2026-12-02
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "b7d3e9f1a2c4"
down_revision = "f4a7c2d9e1b3"
branch_labels = None
depends_on = None


def _json():
    return sa.JSON().with_variant(postgresql.JSONB(), "postgresql")


_BASE = {
    "temas_temporada": True,
    "modulo_iot": False,
    "subdominio": True,
    "pasarela_manual": True,
    "pasarela_nequi": True,
    "pasarela_paypal": True,
    "exportar_datos": True,
}

PLANES = [
    {
        "clave": "prueba",
        "nombre": "Prueba gratis",
        "descripcion": "14 días con las funciones de Profesional, sin tarjeta",
        "precios": (0, 0, 0, 0),
        "visible": False,
        "orden": 0,
        "limites": {
            **_BASE,
            "max_usuarios": 2,
            "max_productos": 10,
            "max_paginas": 5,
            "max_banners": 3,
            "almacenamiento_mb": 500,
            "modulo_vuelos": True,
            "modulo_comunidad": True,
            "modulo_empresas": True,
            "roles_personalizados": False,
            "dominio_propio": False,
            "dominios_adicionales": 0,
            "quitar_marca_plataforma": False,
            "pasarela_stripe": True,
            "facturacion_electronica": True,
            "max_documentos_dian_mes": 20,
            "retencion_actividad_dias": 30,
            "acceso_api": False,
            "soporte": "correo_72h",
        },
    },
    {
        "clave": "inicial",
        "nombre": "Inicial",
        "descripcion": "Agencia de 1 a 2 personas que quiere vender en línea",
        "precios": (129000, 1290000, 32, 323),
        "visible": True,
        "orden": 1,
        "limites": {
            **_BASE,
            "max_usuarios": 2,
            "max_productos": 30,
            "max_paginas": 5,
            "max_banners": 3,
            "almacenamiento_mb": 1024,
            "modulo_vuelos": False,
            "modulo_comunidad": False,
            "modulo_empresas": False,
            "roles_personalizados": False,
            "dominio_propio": False,
            "dominios_adicionales": 0,
            "quitar_marca_plataforma": False,
            "pasarela_stripe": False,
            "facturacion_electronica": False,
            "max_documentos_dian_mes": 0,
            "retencion_actividad_dias": 30,
            "acceso_api": False,
            "soporte": "correo_72h",
        },
    },
    {
        "clave": "profesional",
        "nombre": "Profesional",
        "descripcion": "Agencia establecida con asesores y dominio propio",
        "precios": (299000, 2990000, 75, 748),
        "visible": True,
        "orden": 2,
        "limites": {
            **_BASE,
            "max_usuarios": 8,
            "max_productos": 200,
            "max_paginas": 20,
            "max_banners": 15,
            "almacenamiento_mb": 5120,
            "modulo_vuelos": True,
            "modulo_comunidad": True,
            "modulo_empresas": True,
            "roles_personalizados": True,
            "dominio_propio": True,
            "dominios_adicionales": 0,
            "quitar_marca_plataforma": True,
            "pasarela_stripe": True,
            "facturacion_electronica": True,
            "max_documentos_dian_mes": 300,
            "retencion_actividad_dias": 180,
            "acceso_api": False,
            "soporte": "correo_chat_24h",
        },
    },
    {
        "clave": "empresarial",
        "nombre": "Empresarial",
        "descripcion": "Mayoristas u operadores con equipo grande y alto volumen DIAN",
        "precios": (699000, 6990000, 175, 1748),
        "visible": True,
        "orden": 3,
        "limites": {
            **_BASE,
            "max_usuarios": 30,
            "max_productos": None,
            "max_paginas": None,
            "max_banners": None,
            "almacenamiento_mb": 20480,
            "modulo_vuelos": True,
            "modulo_comunidad": True,
            "modulo_empresas": True,
            "roles_personalizados": True,
            "dominio_propio": True,
            "dominios_adicionales": 2,
            "quitar_marca_plataforma": True,
            "pasarela_stripe": True,
            "facturacion_electronica": True,
            "max_documentos_dian_mes": 3000,
            "retencion_actividad_dias": 730,
            "acceso_api": True,
            "soporte": "prioritario_4h",
        },
    },
    {
        "clave": "fundador",
        "nombre": "Fundador",
        "descripcion": "Plan interno de la agencia fundadora (Alik Tours): sin límites",
        "precios": (0, 0, 0, 0),
        "visible": False,
        "orden": 99,
        "limites": {
            **_BASE,
            "max_usuarios": None,
            "max_productos": None,
            "max_paginas": None,
            "max_banners": None,
            "almacenamiento_mb": None,
            "modulo_vuelos": True,
            "modulo_comunidad": True,
            "modulo_empresas": True,
            "roles_personalizados": True,
            "modulo_iot": True,
            "dominio_propio": True,
            "dominios_adicionales": None,
            "quitar_marca_plataforma": True,
            "pasarela_stripe": True,
            "facturacion_electronica": True,
            "max_documentos_dian_mes": None,
            "retencion_actividad_dias": None,
            "acceso_api": True,
            "soporte": "dedicado",
        },
    },
]


def upgrade() -> None:
    bind = op.get_bind()
    es_pg = bind.dialect.name == "postgresql"

    for columna in (
        sa.Column("ciudad", sa.String(80), nullable=True),
        sa.Column("terminos_version", sa.String(20), nullable=True),
        sa.Column("tratamiento_datos_version", sa.String(20), nullable=True),
        sa.Column("terminos_aceptados_en", sa.TIMESTAMP(), nullable=True),
        sa.Column("terminos_ip", sa.String(64), nullable=True),
    ):
        op.add_column("agencias", columna)

    planes = op.create_table(
        "planes",
        sa.Column("id_plan", sa.Integer(), primary_key=True),
        sa.Column("clave", sa.String(30), nullable=False),
        sa.Column("nombre", sa.String(60), nullable=False),
        sa.Column("descripcion", sa.String(200), nullable=True),
        sa.Column("precio_mensual_cop", sa.BigInteger(), nullable=False, server_default="0"),
        sa.Column("precio_anual_cop", sa.BigInteger(), nullable=False, server_default="0"),
        sa.Column("precio_mensual_usd_ref", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("precio_anual_usd_ref", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("stripe_price_mensual", sa.String(100), nullable=True),
        sa.Column("stripe_price_anual", sa.String(100), nullable=True),
        sa.Column("limites", _json(), nullable=False),
        sa.Column("visible", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("activo", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("orden", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("creado_en", sa.TIMESTAMP(), server_default=sa.func.now()),
        sa.Column("actualizado_en", sa.TIMESTAMP(), server_default=sa.func.now()),
    )
    op.create_index("ix_planes_clave", "planes", ["clave"], unique=True)
    op.create_index("ix_planes_id_plan", "planes", ["id_plan"])
    op.bulk_insert(
        planes,
        [
            {
                "clave": p["clave"],
                "nombre": p["nombre"],
                "descripcion": p["descripcion"],
                "precio_mensual_cop": p["precios"][0],
                "precio_anual_cop": p["precios"][1],
                "precio_mensual_usd_ref": p["precios"][2],
                "precio_anual_usd_ref": p["precios"][3],
                "limites": p["limites"],
                "visible": p["visible"],
                "activo": True,
                "orden": p["orden"],
            }
            for p in PLANES
        ],
    )

    op.create_table(
        "suscripciones",
        sa.Column("id_suscripcion", sa.Integer(), primary_key=True),
        sa.Column(
            "id_agencia", sa.Integer(), sa.ForeignKey("agencias.id_agencia", ondelete="RESTRICT"), nullable=False
        ),
        sa.Column("id_plan", sa.Integer(), sa.ForeignKey("planes.id_plan", ondelete="RESTRICT"), nullable=False),
        sa.Column("estado", sa.String(25), nullable=False, server_default="pendiente_verificacion"),
        sa.Column("ciclo", sa.String(10), nullable=True),
        sa.Column("metodo_cobro", sa.String(10), nullable=True),
        sa.Column("verificada_en", sa.TIMESTAMP(), nullable=True),
        sa.Column("prueba_fin", sa.TIMESTAMP(), nullable=True),
        sa.Column("periodo_inicio", sa.TIMESTAMP(), nullable=True),
        sa.Column("periodo_fin", sa.TIMESTAMP(), nullable=True),
        sa.Column("gracia_hasta", sa.TIMESTAMP(), nullable=True),
        sa.Column("suspendida_en", sa.TIMESTAMP(), nullable=True),
        sa.Column("suspension_manual", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("motivo_suspension", sa.String(300), nullable=True),
        sa.Column("cancelada_en", sa.TIMESTAMP(), nullable=True),
        sa.Column("cancelar_al_final_periodo", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column(
            "id_plan_siguiente", sa.Integer(), sa.ForeignKey("planes.id_plan", ondelete="SET NULL"), nullable=True
        ),
        sa.Column("ciclo_siguiente", sa.String(10), nullable=True),
        sa.Column("stripe_customer_id", sa.String(100), nullable=True),
        sa.Column("stripe_subscription_id", sa.String(100), nullable=True),
        sa.Column("stripe_evento_ts", sa.BigInteger(), nullable=True),
        sa.Column("limites_personalizados", _json(), nullable=True),
        sa.Column("extensiones_prueba", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("avisos_enviados", _json(), nullable=False, server_default=sa.text("'[]'")),
        sa.Column("creado_en", sa.TIMESTAMP(), server_default=sa.func.now()),
        sa.Column("actualizado_en", sa.TIMESTAMP(), server_default=sa.func.now()),
        sa.CheckConstraint(
            "estado IN ('pendiente_verificacion', 'prueba', 'activa', 'vencida', 'suspendida', 'cancelada')",
            name="ck_suscripciones_estado",
        ),
        sa.CheckConstraint("ciclo IS NULL OR ciclo IN ('mensual', 'anual')", name="ck_suscripciones_ciclo"),
        sa.CheckConstraint(
            "metodo_cobro IS NULL OR metodo_cobro IN ('stripe', 'manual')", name="ck_suscripciones_metodo"
        ),
        sa.UniqueConstraint("id_agencia", name="uq_suscripciones_agencia"),
    )
    op.create_index("ix_suscripciones_id_suscripcion", "suscripciones", ["id_suscripcion"])
    op.create_index("ix_suscripciones_id_agencia", "suscripciones", ["id_agencia"])
    op.create_index("ix_suscripciones_stripe_customer_id", "suscripciones", ["stripe_customer_id"])
    op.create_index("ix_suscripciones_stripe_subscription_id", "suscripciones", ["stripe_subscription_id"])

    # Toda agencia existente queda con suscripción activa: su plan si la
    # columna de texto nombra uno conocido, si no "fundador".
    op.execute(
        """
        INSERT INTO suscripciones (id_agencia, id_plan, estado, avisos_enviados)
        SELECT a.id_agencia,
               COALESCE(
                 (SELECT p.id_plan FROM planes p WHERE p.clave = a.plan AND p.clave <> 'prueba'),
                 (SELECT p.id_plan FROM planes p WHERE p.clave = 'fundador')
               ),
               'activa', '[]'
        FROM agencias a
        """
    )
    op.execute(
        """
        UPDATE agencias SET plan = (
          SELECT p.clave FROM suscripciones s JOIN planes p ON p.id_plan = s.id_plan
          WHERE s.id_agencia = agencias.id_agencia
        )
        """
    )

    op.create_table(
        "pagos_suscripcion",
        sa.Column("id_pago_suscripcion", sa.Integer(), primary_key=True),
        sa.Column(
            "id_agencia", sa.Integer(), sa.ForeignKey("agencias.id_agencia", ondelete="RESTRICT"), nullable=False
        ),
        sa.Column(
            "id_suscripcion",
            sa.Integer(),
            sa.ForeignKey("suscripciones.id_suscripcion", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("id_plan", sa.Integer(), sa.ForeignKey("planes.id_plan", ondelete="RESTRICT"), nullable=False),
        sa.Column("ciclo", sa.String(10), nullable=False, server_default="mensual"),
        sa.Column("metodo", sa.String(15), nullable=False),
        sa.Column("monto_cop", sa.BigInteger(), nullable=False, server_default="0"),
        sa.Column("moneda", sa.String(3), nullable=False, server_default="COP"),
        sa.Column("monto_unidades_menores", sa.BigInteger(), nullable=True),
        sa.Column("periodo_desde", sa.TIMESTAMP(), nullable=True),
        sa.Column("periodo_hasta", sa.TIMESTAMP(), nullable=True),
        sa.Column("estado", sa.String(25), nullable=False, server_default="pendiente_verificacion"),
        sa.Column("referencia", sa.String(100), nullable=True),
        sa.Column("fecha_pago", sa.Date(), nullable=True),
        sa.Column("comprobante_ref", sa.String(300), nullable=True),
        sa.Column("stripe_invoice_id", sa.String(100), nullable=True),
        sa.Column(
            "verificado_por", sa.Integer(), sa.ForeignKey("usuarios.id_usuario", ondelete="SET NULL"), nullable=True
        ),
        sa.Column("verificado_en", sa.TIMESTAMP(), nullable=True),
        sa.Column("motivo_rechazo", sa.String(300), nullable=True),
        sa.Column("factura_plataforma_id", sa.Integer(), nullable=True),
        sa.Column("creado_en", sa.TIMESTAMP(), server_default=sa.func.now()),
        sa.CheckConstraint("metodo IN ('stripe', 'transferencia', 'nequi')", name="ck_pagos_suscripcion_metodo"),
        sa.CheckConstraint(
            "estado IN ('pendiente_verificacion', 'aprobado', 'rechazado')", name="ck_pagos_suscripcion_estado"
        ),
        sa.CheckConstraint("monto_cop >= 0", name="ck_pagos_suscripcion_monto"),
        sa.UniqueConstraint("stripe_invoice_id", name="uq_pagos_suscripcion_stripe_invoice"),
    )
    op.create_index("ix_pagos_suscripcion_id_pago_suscripcion", "pagos_suscripcion", ["id_pago_suscripcion"])
    op.create_index("ix_pagos_suscripcion_id_agencia", "pagos_suscripcion", ["id_agencia"])
    op.create_index("ix_pagos_suscripcion_id_suscripcion", "pagos_suscripcion", ["id_suscripcion"])
    op.create_index("ix_pagos_suscripcion_estado", "pagos_suscripcion", ["estado"])

    op.create_table(
        "eventos_stripe_billing",
        sa.Column("id_evento", sa.Integer(), primary_key=True),
        sa.Column("stripe_event_id", sa.String(100), nullable=False),
        sa.Column("tipo", sa.String(80), nullable=False),
        sa.Column("creado_stripe", sa.BigInteger(), nullable=True),
        sa.Column("payload", _json(), nullable=False),
        sa.Column("id_agencia", sa.Integer(), nullable=True),
        sa.Column("recibido_en", sa.TIMESTAMP(), server_default=sa.func.now()),
        sa.Column("procesado_en", sa.TIMESTAMP(), nullable=True),
        sa.Column("intentos", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("error", sa.Text(), nullable=True),
    )
    op.create_index("ix_eventos_stripe_billing_id_evento", "eventos_stripe_billing", ["id_evento"])
    op.create_index(
        "ix_eventos_stripe_billing_stripe_event_id", "eventos_stripe_billing", ["stripe_event_id"], unique=True
    )
    op.create_index("ix_eventos_stripe_billing_id_agencia", "eventos_stripe_billing", ["id_agencia"])

    op.create_table(
        "auditoria_plataforma",
        sa.Column("id_auditoria", sa.BigInteger().with_variant(sa.Integer(), "sqlite"), primary_key=True),
        sa.Column("fecha", sa.TIMESTAMP(), nullable=False, server_default=sa.func.now()),
        sa.Column("actor_tipo", sa.String(12), nullable=False),
        sa.Column("actor_id", sa.Integer(), nullable=True),
        sa.Column("id_agencia", sa.Integer(), nullable=True),
        sa.Column("accion", sa.String(60), nullable=False),
        sa.Column("motivo", sa.String(300), nullable=True),
        sa.Column("datos_antes", _json(), nullable=True),
        sa.Column("datos_despues", _json(), nullable=True),
        sa.Column("ip", sa.String(64), nullable=True),
        sa.Column("user_agent", sa.String(300), nullable=True),
        sa.Column("sesion_soporte_id", sa.Integer(), nullable=True),
        sa.CheckConstraint("actor_tipo IN ('superadmin', 'sistema', 'stripe', 'agencia')", name="ck_auditoria_actor"),
    )
    for col in ("id_auditoria", "fecha", "id_agencia", "accion", "sesion_soporte_id"):
        op.create_index(f"ix_auditoria_plataforma_{col}", "auditoria_plataforma", [col])
    if es_pg:
        op.execute(
            """
            CREATE OR REPLACE FUNCTION auditoria_plataforma_solo_insercion() RETURNS trigger AS $$
            BEGIN
              RAISE EXCEPTION 'auditoria_plataforma es de solo inserción';
            END;
            $$ LANGUAGE plpgsql
            """
        )
        op.execute(
            """
            CREATE TRIGGER trg_auditoria_plataforma_solo_insercion
            BEFORE UPDATE OR DELETE ON auditoria_plataforma
            FOR EACH ROW EXECUTE FUNCTION auditoria_plataforma_solo_insercion()
            """
        )

    op.create_table(
        "sesiones_soporte",
        sa.Column("id_sesion_soporte", sa.Integer(), primary_key=True),
        sa.Column("id_agencia", sa.Integer(), sa.ForeignKey("agencias.id_agencia", ondelete="CASCADE"), nullable=False),
        sa.Column(
            "id_superadmin", sa.Integer(), sa.ForeignKey("usuarios.id_usuario", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("motivo", sa.String(300), nullable=False),
        sa.Column("motivo_escritura", sa.String(300), nullable=True),
        sa.Column("solo_lectura", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("inicio", sa.TIMESTAMP(), nullable=False),
        sa.Column("expira_en", sa.TIMESTAMP(), nullable=False),
        sa.Column("escritura_habilitada_en", sa.TIMESTAMP(), nullable=True),
        sa.Column("cerrada_en", sa.TIMESTAMP(), nullable=True),
        sa.Column("ip", sa.String(64), nullable=True),
    )
    op.create_index("ix_sesiones_soporte_id_sesion_soporte", "sesiones_soporte", ["id_sesion_soporte"])
    op.create_index("ix_sesiones_soporte_id_agencia", "sesiones_soporte", ["id_agencia"])

    configuracion = op.create_table(
        "configuracion_plataforma",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("trm_referencia", sa.Integer(), nullable=False, server_default="4000"),
        sa.Column("datos_pago_manual", _json(), nullable=False),
        sa.Column("dias_gracia", sa.Integer(), nullable=False, server_default="7"),
        sa.Column("dias_prueba", sa.Integer(), nullable=False, server_default="14"),
        sa.Column("dias_suspension_a_cancelacion", sa.Integer(), nullable=False, server_default="30"),
        sa.Column("dias_retencion_post_cancelacion", sa.Integer(), nullable=False, server_default="90"),
        sa.Column("dias_sin_verificar", sa.Integer(), nullable=False, server_default="7"),
        sa.Column("actualizado_en", sa.TIMESTAMP(), server_default=sa.func.now()),
    )
    # Los datos bancarios y de Nequi los llena el superadmin desde la consola.
    op.bulk_insert(configuracion, [{"id": 1, "datos_pago_manual": {}}])


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute("DROP TRIGGER IF EXISTS trg_auditoria_plataforma_solo_insercion ON auditoria_plataforma")
        op.execute("DROP FUNCTION IF EXISTS auditoria_plataforma_solo_insercion()")
    op.drop_table("configuracion_plataforma")
    op.drop_table("sesiones_soporte")
    op.drop_table("auditoria_plataforma")
    op.drop_table("eventos_stripe_billing")
    op.drop_table("pagos_suscripcion")
    op.drop_table("suscripciones")
    op.drop_table("planes")
    for columna in ("terminos_ip", "terminos_aceptados_en", "tratamiento_datos_version", "terminos_version", "ciudad"):
        op.drop_column("agencias", columna)
