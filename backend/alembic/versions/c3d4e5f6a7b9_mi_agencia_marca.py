"""Módulo "Mi agencia": marca, estilo y contacto en sitio_config.

Campos nuevos, todos opcionales (NULL = se usa el valor por defecto del
sitio): descripción corta, logo para fondo oscuro, colores de marca,
tipografía, estilo de esquinas, horario de atención, mapa y representante
legal.

Revision ID: c3d4e5f6a7b9
Revises: b2c3d4e5f6a8
"""

import sqlalchemy as sa

from alembic import op

revision = "c3d4e5f6a7b9"
down_revision = "b2c3d4e5f6a8"
branch_labels = None
depends_on = None

COLUMNAS = (
    ("descripcion", 300),
    ("logo_oscuro_url", 500),
    ("color_primario", 7),
    ("color_secundario", 7),
    ("tipografia", 20),
    ("esquinas", 20),
    ("horario", 200),
    ("mapa_url", 2100),
    ("representante_legal", 120),
)


def upgrade() -> None:
    for nombre, largo in COLUMNAS:
        op.add_column("sitio_config", sa.Column(nombre, sa.String(largo), nullable=True))


def downgrade() -> None:
    for nombre, _ in reversed(COLUMNAS):
        op.drop_column("sitio_config", nombre)
