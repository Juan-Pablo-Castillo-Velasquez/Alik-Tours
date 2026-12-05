"""Cuenta de plataforma (superadmin) inicial para entrar a producción.

Crea la cuenta de plataforma del dueño si no existe. Solo se guarda el hash
bcrypt de una contraseña aleatoria fuerte (nunca la contraseña): el dueño la
recibió por un canal privado y debe cambiarla después de entrar. Si la cuenta
ya existe, no se toca.

Revision ID: a1b2c3d4e5f7
Revises: f0a1b2c3d4e5
"""

import sqlalchemy as sa

from alembic import op

revision = "a1b2c3d4e5f7"
down_revision = "f0a1b2c3d4e5"
branch_labels = None
depends_on = None

CORREO = "juanpablo207k@gmail.com"
USUARIO = "superadmin"
HASH = "$2b$12$.Zf3qS2rAl5P6nr0blDe.Oe0XANSOvAKK9uNy5Mtu3I0aHuyG809u"


def upgrade() -> None:
    bind = op.get_bind()
    existe = bind.execute(
        sa.text("SELECT 1 FROM usuarios WHERE id_agencia IS NULL AND (correo_electronico = :c OR username = :u)"),
        {"c": CORREO, "u": USUARIO},
    ).first()
    if existe:
        return
    rol = bind.execute(
        sa.text("SELECT id_rol FROM roles WHERE nombre_rol = 'superadmin' AND id_agencia IS NULL")
    ).scalar()
    if rol is None:
        rol = bind.execute(
            sa.text("INSERT INTO roles (nombre_rol) VALUES ('superadmin') RETURNING id_rol")
        ).scalar()
    id_usuario = bind.execute(
        sa.text(
            "INSERT INTO usuarios (id_agencia, username, correo_electronico, password_hash, activo, verificado) "
            "VALUES (NULL, :u, :c, :h, true, true) RETURNING id_usuario"
        ),
        {"u": USUARIO, "c": CORREO, "h": HASH},
    ).scalar()
    bind.execute(
        sa.text("INSERT INTO usuarios_roles (id_usuario, id_rol) VALUES (:u, :r)"),
        {"u": id_usuario, "r": rol},
    )


def downgrade() -> None:
    # Solo borra la cuenta si sigue con la contraseña inicial (no destruye una
    # cuenta que el dueño ya personalizó).
    op.get_bind().execute(
        sa.text(
            "DELETE FROM usuarios WHERE id_agencia IS NULL AND correo_electronico = :c AND password_hash = :h"
        ),
        {"c": CORREO, "h": HASH},
    )
