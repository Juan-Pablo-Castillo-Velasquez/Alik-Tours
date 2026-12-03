"""constructor avanzado: borrador/publicado, versiones, papelera, SEO, menú y medios

- secciones.estilo (JSON, lista blanca validada en el backend).
- paginas: acceso_por_enlace, seo_titulo, seo_imagen_url, noindex,
  id_version_publicada, publicada_en, id_version_programada, publicar_en,
  eliminado_en (papelera).
- Tablas nuevas: pagina_versiones, pagina_redirecciones, sitio_menus, medios.
  Todas por agencia (id_agencia obligatorio, FK a agencias, como el mixin
  DeAgencia); slugs viejos únicos por agencia y un menú por ubicación y agencia.

Las páginas que hoy están publicadas u ocultas reciben su versión 1 con el
contenido actual, así el sitio público se ve exactamente igual tras migrar.

Revision ID: e5f6a7b8c9d0
Revises: f4a7c2d9e1b3
Create Date: 2026-12-02
"""

import json
from datetime import UTC, datetime

import sqlalchemy as sa

from alembic import op

revision = "e5f6a7b8c9d0"
down_revision = "f4a7c2d9e1b3"
branch_labels = None
depends_on = None


def _col_agencia() -> sa.Column:
    return sa.Column(
        "id_agencia", sa.Integer(), sa.ForeignKey("agencias.id_agencia", ondelete="RESTRICT"), nullable=False
    )


def upgrade() -> None:
    op.add_column("secciones", sa.Column("estilo", sa.JSON(), nullable=True))
    op.execute("UPDATE secciones SET estilo = '{}'")
    op.alter_column("secciones", "estilo", nullable=False)

    op.add_column(
        "paginas", sa.Column("acceso_por_enlace", sa.Boolean(), nullable=False, server_default=sa.false())
    )
    op.add_column("paginas", sa.Column("seo_titulo", sa.String(70), nullable=True))
    op.add_column("paginas", sa.Column("seo_imagen_url", sa.String(500), nullable=True))
    op.add_column("paginas", sa.Column("noindex", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column("paginas", sa.Column("id_version_publicada", sa.Integer(), nullable=True))
    op.add_column("paginas", sa.Column("publicada_en", sa.TIMESTAMP(), nullable=True))
    op.add_column("paginas", sa.Column("id_version_programada", sa.Integer(), nullable=True))
    op.add_column("paginas", sa.Column("publicar_en", sa.TIMESTAMP(), nullable=True))
    op.add_column("paginas", sa.Column("eliminado_en", sa.TIMESTAMP(), nullable=True))
    op.create_index("ix_paginas_publicar_en", "paginas", ["publicar_en"])
    op.create_index("ix_paginas_eliminado_en", "paginas", ["eliminado_en"])

    op.create_table(
        "pagina_versiones",
        sa.Column("id", sa.Integer(), primary_key=True),
        _col_agencia(),
        sa.Column("id_pagina", sa.Integer(), sa.ForeignKey("paginas.id", ondelete="CASCADE"), nullable=False),
        sa.Column("numero", sa.Integer(), nullable=False),
        sa.Column("contenido", sa.JSON(), nullable=False),
        sa.Column("nota", sa.String(120), nullable=True),
        sa.Column("id_usuario", sa.Integer(), nullable=True),
        sa.Column("creado_en", sa.TIMESTAMP(), nullable=False),
    )
    op.create_index("ix_pagina_versiones_id", "pagina_versiones", ["id"])
    op.create_index("ix_pagina_versiones_id_agencia", "pagina_versiones", ["id_agencia"])
    op.create_index("ix_pagina_versiones_pagina_numero", "pagina_versiones", ["id_pagina", "numero"])

    op.create_table(
        "pagina_redirecciones",
        sa.Column("id", sa.Integer(), primary_key=True),
        _col_agencia(),
        sa.Column("slug_antiguo", sa.String(80), nullable=False),
        sa.Column("id_pagina", sa.Integer(), sa.ForeignKey("paginas.id", ondelete="CASCADE"), nullable=False),
        sa.Column("creado_en", sa.TIMESTAMP(), server_default=sa.func.now()),
    )
    op.create_index("ix_pagina_redirecciones_id", "pagina_redirecciones", ["id"])
    op.create_index("ix_pagina_redirecciones_id_agencia", "pagina_redirecciones", ["id_agencia"])
    op.create_index("ix_pagina_redirecciones_slug_antiguo", "pagina_redirecciones", ["slug_antiguo"])
    op.create_unique_constraint(
        "uq_pagina_redirecciones_agencia_slug", "pagina_redirecciones", ["id_agencia", "slug_antiguo"]
    )
    op.create_index("ix_pagina_redirecciones_id_pagina", "pagina_redirecciones", ["id_pagina"])

    op.create_table(
        "sitio_menus",
        sa.Column("id", sa.Integer(), primary_key=True),
        _col_agencia(),
        sa.Column("ubicacion", sa.String(20), nullable=False),
        sa.Column("items", sa.JSON(), nullable=False),
        sa.Column("fecha_actualizacion", sa.TIMESTAMP(), server_default=sa.func.now()),
        sa.CheckConstraint("ubicacion IN ('principal', 'pie')", name="ck_sitio_menus_ubicacion"),
        sa.UniqueConstraint("id_agencia", "ubicacion", name="uq_sitio_menus_agencia_ubicacion"),
    )
    op.create_index("ix_sitio_menus_id", "sitio_menus", ["id"])
    op.create_index("ix_sitio_menus_id_agencia", "sitio_menus", ["id_agencia"])
    op.create_index("ix_sitio_menus_ubicacion", "sitio_menus", ["ubicacion"])

    op.create_table(
        "medios",
        sa.Column("id", sa.Integer(), primary_key=True),
        _col_agencia(),
        sa.Column("url", sa.String(500), nullable=False),
        sa.Column("nombre", sa.String(160), nullable=False),
        sa.Column("alt", sa.String(160), nullable=False, server_default=""),
        sa.Column("tipo_mime", sa.String(40), nullable=False),
        sa.Column("tamano_bytes", sa.Integer(), nullable=False),
        sa.Column("id_usuario", sa.Integer(), nullable=True),
        sa.Column("fecha_creacion", sa.TIMESTAMP(), server_default=sa.func.now()),
    )
    op.create_index("ix_medios_id", "medios", ["id"])
    op.create_index("ix_medios_id_agencia", "medios", ["id_agencia"])

    _sembrar_versiones()


def _sembrar_versiones() -> None:
    """Versión 1 = contenido actual de cada página publicada u oculta."""
    conn = op.get_bind()
    paginas = sa.table(
        "paginas",
        sa.column("id", sa.Integer),
        sa.column("id_agencia", sa.Integer),
        sa.column("titulo", sa.String),
        sa.column("descripcion_seo", sa.String),
        sa.column("estado", sa.String),
        sa.column("id_version_publicada", sa.Integer),
        sa.column("publicada_en", sa.TIMESTAMP),
    )
    secciones = sa.table(
        "secciones",
        sa.column("id", sa.Integer),
        sa.column("id_pagina", sa.Integer),
        sa.column("tipo", sa.String),
        sa.column("orden", sa.Integer),
        sa.column("visible", sa.Boolean),
        sa.column("datos", sa.JSON),
    )
    versiones = sa.table(
        "pagina_versiones",
        sa.column("id", sa.Integer),
        sa.column("id_agencia", sa.Integer),
        sa.column("id_pagina", sa.Integer),
        sa.column("numero", sa.Integer),
        sa.column("contenido", sa.JSON),
        sa.column("nota", sa.String),
        sa.column("creado_en", sa.TIMESTAMP),
    )
    ahora = datetime.now(UTC).replace(tzinfo=None)
    filas = conn.execute(
        sa.select(paginas.c.id, paginas.c.id_agencia, paginas.c.titulo, paginas.c.descripcion_seo).where(
            paginas.c.estado.in_(("publicada", "oculta"))
        )
    ).fetchall()
    for id_pagina, id_agencia, titulo, descripcion in filas:
        secs = conn.execute(
            sa.select(
                secciones.c.id, secciones.c.tipo, secciones.c.orden, secciones.c.visible, secciones.c.datos
            )
            .where(secciones.c.id_pagina == id_pagina)
            .order_by(secciones.c.orden)
        ).fetchall()
        contenido = {
            "titulo": titulo,
            "descripcion_seo": descripcion,
            "seo_titulo": None,
            "seo_imagen_url": None,
            "noindex": False,
            "secciones": [
                {"id": s.id, "tipo": s.tipo, "orden": s.orden, "visible": s.visible, "datos": s.datos or {}, "estilo": {}}
                for s in secs
            ],
        }
        id_version = conn.execute(
            versiones.insert()
            .values(
                id_agencia=id_agencia,
                id_pagina=id_pagina,
                numero=1,
                contenido=contenido,
                nota="Contenido publicado antes del constructor avanzado",
                creado_en=ahora,
            )
            .returning(versiones.c.id)
        ).scalar_one()
        conn.execute(
            paginas.update()
            .where(paginas.c.id == id_pagina)
            .values(id_version_publicada=id_version, publicada_en=ahora)
        )


def downgrade() -> None:
    # Bajar descarta borradores sin publicar: se restaura en `secciones` el
    # contenido publicado para que el sitio siga viéndose igual.
    conn = op.get_bind()
    filas = conn.execute(
        sa.text(
            "SELECT p.id, p.id_agencia, v.contenido FROM paginas p "
            "JOIN pagina_versiones v ON v.id = p.id_version_publicada"
        )
    ).fetchall()
    for id_pagina, id_agencia, contenido in filas:
        if isinstance(contenido, str):
            contenido = json.loads(contenido)
        conn.execute(sa.text("DELETE FROM secciones WHERE id_pagina = :p"), {"p": id_pagina})
        for s in contenido.get("secciones", []):
            conn.execute(
                sa.text(
                    "INSERT INTO secciones (id_agencia, id_pagina, tipo, orden, visible, datos, estilo) "
                    "VALUES (:a, :p, :t, :o, :v, CAST(:d AS JSON), CAST('{}' AS JSON))"
                ),
                {"a": id_agencia, "p": id_pagina, "t": s["tipo"], "o": s["orden"], "v": s["visible"], "d": _json(s.get("datos"))},
            )
    # Las páginas en la papelera vuelven como borrador.
    conn.execute(sa.text("UPDATE paginas SET estado = 'borrador' WHERE eliminado_en IS NOT NULL"))

    op.drop_table("medios")
    op.drop_table("sitio_menus")
    op.drop_table("pagina_redirecciones")
    op.drop_table("pagina_versiones")
    op.drop_index("ix_paginas_eliminado_en", table_name="paginas")
    op.drop_index("ix_paginas_publicar_en", table_name="paginas")
    for col in (
        "eliminado_en",
        "publicar_en",
        "id_version_programada",
        "publicada_en",
        "id_version_publicada",
        "noindex",
        "seo_imagen_url",
        "seo_titulo",
        "acceso_por_enlace",
    ):
        op.drop_column("paginas", col)
    op.drop_column("secciones", "estilo")


def _json(valor) -> str:
    return json.dumps(valor or {})
