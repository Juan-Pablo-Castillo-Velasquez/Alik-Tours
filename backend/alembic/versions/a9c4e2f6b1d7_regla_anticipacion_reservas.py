"""regla de anticipación máxima para reservas

Revision ID: a9c4e2f6b1d7
Revises: f7b2c5d8e1a3
Create Date: 2026-11-28
"""

import sqlalchemy as sa

from alembic import op

revision = "a9c4e2f6b1d7"
down_revision = "f7b2c5d8e1a3"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Deja el parámetro visible y editable en el módulo Configuración del admin.
    op.execute(
        sa.text(
            "INSERT INTO configuracion_sistema (clave, valor, descripcion) "
            "SELECT 'reservas_anticipacion_max_dias', '150', "
            "'Días máximos de anticipación para que un cliente reserve en línea (150 ≈ 5 meses, 90 = 3 meses)' "
            "WHERE NOT EXISTS (SELECT 1 FROM configuracion_sistema WHERE clave = 'reservas_anticipacion_max_dias')"
        )
    )


def downgrade() -> None:
    op.execute(sa.text("DELETE FROM configuracion_sistema WHERE clave = 'reservas_anticipacion_max_dias'"))
