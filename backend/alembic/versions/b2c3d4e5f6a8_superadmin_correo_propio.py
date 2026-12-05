"""La cuenta de plataforma inicial usa un correo propio.

El correo del dueño ya existe como cuenta de la agencia 1 y el login la
encontraba primero. La cuenta de plataforma pasa a superadmin@aliktours.com
(misma contraseña inicial; solo se guarda su hash).

Revision ID: b2c3d4e5f6a8
Revises: a1b2c3d4e5f7
"""

import sqlalchemy as sa

from alembic import op

revision = "b2c3d4e5f6a8"
down_revision = "a1b2c3d4e5f7"
branch_labels = None
depends_on = None

ANTERIOR = "juanpablo207k@gmail.com"
CORREO = "superadmin@aliktours.com"
USUARIO = "superadmin"
HASH = "$2b$12$.Zf3qS2rAl5P6nr0blDe.Oe0XANSOvAKK9uNy5Mtu3I0aHuyG809u"


def upgrade() -> None:
    bind = op.get_bind()
    if bind.execute(sa.text("SELECT 1 FROM usuarios WHERE correo_electronico = :c"), {"c": CORREO}).first():
        return
    actualizada = bind.execute(
        sa.text(
            "UPDATE usuarios SET correo_electronico = :c "
            "WHERE id_agencia IS NULL AND correo_electronico = :a AND password_hash = :h"
        ),
        {"c": CORREO, "a": ANTERIOR, "h": HASH},
    ).rowcount
    if actualizada:
        return
    rol = bind.execute(
        sa.text("SELECT id_rol FROM roles WHERE nombre_rol = 'superadmin' AND id_agencia IS NULL")
    ).scalar()
    if rol is None:
        rol = bind.execute(sa.text("INSERT INTO roles (nombre_rol) VALUES ('superadmin') RETURNING id_rol")).scalar()
    username = USUARIO
    if bind.execute(
        sa.text("SELECT 1 FROM usuarios WHERE id_agencia IS NULL AND username = :u"), {"u": username}
    ).first():
        username = "superadmin_plataforma"
    id_usuario = bind.execute(
        sa.text(
            "INSERT INTO usuarios (id_agencia, username, correo_electronico, password_hash, activo, verificado) "
            "VALUES (NULL, :u, :c, :h, true, true) RETURNING id_usuario"
        ),
        {"u": username, "c": CORREO, "h": HASH},
    ).scalar()
    bind.execute(
        sa.text("INSERT INTO usuarios_roles (id_usuario, id_rol) VALUES (:u, :r)"), {"u": id_usuario, "r": rol}
    )


def downgrade() -> None:
    op.get_bind().execute(
        sa.text(
            "UPDATE usuarios SET correo_electronico = :a "
            "WHERE id_agencia IS NULL AND correo_electronico = :c AND password_hash = :h"
        ),
        {"a": ANTERIOR, "c": CORREO, "h": HASH},
    )
