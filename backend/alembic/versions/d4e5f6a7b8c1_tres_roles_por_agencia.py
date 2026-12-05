"""Tres roles por agencia: admin, empleado y cliente.

Los roles de empleado de versiones anteriores (supervisor, gerente,
agente_ventas, soporte, guia_turistico, auditor, marketing) se unifican en
"empleado": sus usuarios pasan a ese rol (conservando los demás que tengan)
y los roles se borran. El superadmin no es un rol de agencia: administra la
plataforma desde su propia consola.

Revision ID: d4e5f6a7b8c1
Revises: c3d4e5f6a7b9
"""

import sqlalchemy as sa

from alembic import op

revision = "d4e5f6a7b8c1"
down_revision = "c3d4e5f6a7b9"
branch_labels = None
depends_on = None

ANTERIORES = ("supervisor", "gerente", "agente_ventas", "soporte", "guia_turistico", "auditor", "marketing")


def upgrade() -> None:
    bind = op.get_bind()
    empleado = bind.execute(
        sa.text("SELECT id_rol FROM roles WHERE nombre_rol = 'empleado' AND id_agencia IS NULL")
    ).scalar()
    if empleado is None:
        empleado = bind.execute(sa.text("INSERT INTO roles (nombre_rol) VALUES ('empleado') RETURNING id_rol")).scalar()
    ids = [
        r[0]
        for r in bind.execute(
            sa.text("SELECT id_rol FROM roles WHERE id_agencia IS NULL AND nombre_rol IN :n").bindparams(
                sa.bindparam("n", expanding=True)
            ),
            {"n": list(ANTERIORES)},
        )
    ]
    if not ids:
        return
    lista = sa.bindparam("ids", expanding=True)
    bind.execute(
        sa.text(
            "INSERT INTO usuarios_roles (id_usuario, id_rol) "
            "SELECT DISTINCT ur.id_usuario, :e FROM usuarios_roles ur WHERE ur.id_rol IN :ids "
            "AND NOT EXISTS (SELECT 1 FROM usuarios_roles x WHERE x.id_usuario = ur.id_usuario AND x.id_rol = :e)"
        ).bindparams(lista),
        {"e": empleado, "ids": ids},
    )
    for tabla in ("usuarios_roles", "roles_permisos"):
        bind.execute(sa.text(f"DELETE FROM {tabla} WHERE id_rol IN :ids").bindparams(lista), {"ids": ids})
    bind.execute(sa.text("DELETE FROM roles WHERE id_rol IN :ids").bindparams(lista), {"ids": ids})


def downgrade() -> None:
    # Se recrean los roles (vacíos); la asignación anterior de usuarios no se
    # puede reconstruir.
    bind = op.get_bind()
    for nombre in ANTERIORES:
        existe = bind.execute(
            sa.text("SELECT 1 FROM roles WHERE nombre_rol = :n AND id_agencia IS NULL"), {"n": nombre}
        ).first()
        if not existe:
            bind.execute(sa.text("INSERT INTO roles (nombre_rol) VALUES (:n)"), {"n": nombre})
