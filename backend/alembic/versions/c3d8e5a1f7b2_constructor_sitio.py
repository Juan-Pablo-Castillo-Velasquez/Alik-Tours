"""constructor de sitio: identidad, páginas y secciones (fase 1 SaaS)

Crea sitio_config, paginas y secciones, y siembra:
- la identidad actual de la agencia (lo que hoy está fijo en el frontend,
  config/brand.ts); razón social, NIT, correo y dirección quedan vacíos
  porque hoy tampoco están publicados;
- la página de inicio (slug "inicio") con los bloques actuales del home en
  su orden actual, todos visibles.

Revision ID: c3d8e5a1f7b2
Revises: a9c4e2f6b1d7
Create Date: 2026-12-01
"""

import sqlalchemy as sa

from alembic import op

revision = "c3d8e5a1f7b2"
down_revision = "a9c4e2f6b1d7"
branch_labels = None
depends_on = None

BLOQUES_INICIO = [
    "inicio_hero",
    "inicio_confianza",
    "inicio_ofertas_vuelos",
    "inicio_banner_combo",
    "inicio_hoteles",
    "inicio_banners",
    "inicio_promociones",
    "inicio_ofertas_hoteles",
    "inicio_videos",
    "inicio_resenas",
    "inicio_blog",
]


def upgrade() -> None:
    sitio = op.create_table(
        "sitio_config",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("id_agencia", sa.Integer(), nullable=True),
        sa.Column("nombre_comercial", sa.String(80), nullable=False),
        sa.Column("razon_social", sa.String(150), nullable=True),
        sa.Column("nit", sa.String(20), nullable=True),
        sa.Column("eslogan", sa.String(120), nullable=True),
        sa.Column("logo_url", sa.String(500), nullable=True),
        sa.Column("favicon_url", sa.String(500), nullable=True),
        sa.Column("email_contacto", sa.String(150), nullable=True),
        sa.Column("telefono", sa.String(30), nullable=True),
        sa.Column("whatsapp", sa.String(30), nullable=True),
        sa.Column("direccion", sa.String(200), nullable=True),
        sa.Column("ciudad", sa.String(80), nullable=True),
        sa.Column("rnt", sa.String(20), nullable=True),
        sa.Column("instagram_url", sa.String(500), nullable=True),
        sa.Column("facebook_url", sa.String(500), nullable=True),
        sa.Column("tiktok_url", sa.String(500), nullable=True),
        sa.Column("youtube_url", sa.String(500), nullable=True),
        sa.Column("fecha_creacion", sa.TIMESTAMP(), server_default=sa.func.now()),
        sa.Column("fecha_actualizacion", sa.TIMESTAMP(), server_default=sa.func.now()),
    )
    op.create_index("ix_sitio_config_id", "sitio_config", ["id"])
    op.create_index("ix_sitio_config_id_agencia", "sitio_config", ["id_agencia"])

    paginas = op.create_table(
        "paginas",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("id_agencia", sa.Integer(), nullable=True),
        sa.Column("slug", sa.String(80), nullable=False),
        sa.Column("titulo", sa.String(120), nullable=False),
        sa.Column("descripcion_seo", sa.String(300), nullable=True),
        sa.Column("estado", sa.String(20), nullable=False, server_default="borrador"),
        sa.Column("en_menu", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("orden_menu", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("es_inicio", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("fecha_creacion", sa.TIMESTAMP(), server_default=sa.func.now()),
        sa.Column("fecha_actualizacion", sa.TIMESTAMP(), server_default=sa.func.now()),
        sa.CheckConstraint("estado IN ('borrador', 'publicada', 'oculta')", name="ck_paginas_estado"),
    )
    op.create_index("ix_paginas_id", "paginas", ["id"])
    op.create_index("ix_paginas_slug", "paginas", ["slug"], unique=True)
    op.create_index("ix_paginas_id_agencia", "paginas", ["id_agencia"])

    secciones = op.create_table(
        "secciones",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("id_pagina", sa.Integer(), sa.ForeignKey("paginas.id", ondelete="CASCADE"), nullable=False),
        sa.Column("tipo", sa.String(40), nullable=False),
        sa.Column("orden", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("visible", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("datos", sa.JSON(), nullable=False),
        sa.Column("fecha_creacion", sa.TIMESTAMP(), server_default=sa.func.now()),
        sa.Column("fecha_actualizacion", sa.TIMESTAMP(), server_default=sa.func.now()),
    )
    op.create_index("ix_secciones_id", "secciones", ["id"])
    op.create_index("ix_secciones_pagina_orden", "secciones", ["id_pagina", "orden"])

    op.bulk_insert(
        sitio,
        [
            {
                "nombre_comercial": "Alik Tours",
                "eslogan": "Viajar Para Vivir",
                "rnt": "224224",
                "telefono": "+57 322 812 7104",
                "whatsapp": "+57 322 817 4200",
                "instagram_url": "https://www.instagram.com/aliktours/",
                "logo_url": "/logo-alik-tours-160.png",
            }
        ],
    )
    op.bulk_insert(
        paginas,
        [
            {
                "slug": "inicio",
                "titulo": "Inicio",
                "descripcion_seo": None,
                "estado": "publicada",
                "en_menu": False,
                "orden_menu": 0,
                "es_inicio": True,
            }
        ],
    )
    id_inicio = op.get_bind().execute(sa.text("SELECT id FROM paginas WHERE slug = 'inicio'")).scalar_one()
    datos_videos = {"titulo": "", "subtitulo": "Lo que hacemos en cada viaje, contado por nuestro equipo."}
    op.bulk_insert(
        secciones,
        [
            {
                "id_pagina": id_inicio,
                "tipo": tipo,
                "orden": orden,
                "visible": True,
                "datos": datos_videos if tipo == "inicio_videos" else {},
            }
            for orden, tipo in enumerate(BLOQUES_INICIO)
        ],
    )


def downgrade() -> None:
    op.drop_index("ix_secciones_pagina_orden", table_name="secciones")
    op.drop_index("ix_secciones_id", table_name="secciones")
    op.drop_table("secciones")
    op.drop_index("ix_paginas_id_agencia", table_name="paginas")
    op.drop_index("ix_paginas_slug", table_name="paginas")
    op.drop_index("ix_paginas_id", table_name="paginas")
    op.drop_table("paginas")
    op.drop_index("ix_sitio_config_id_agencia", table_name="sitio_config")
    op.drop_index("ix_sitio_config_id", table_name="sitio_config")
    op.drop_table("sitio_config")
