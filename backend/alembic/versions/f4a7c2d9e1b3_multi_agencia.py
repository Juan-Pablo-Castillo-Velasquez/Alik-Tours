"""multi-agencia: tabla agencias e id_agencia en los datos de cada agencia

Fase 2 del SaaS (ver docs/MULTI-AGENCIA.md):
- Crea `agencias` y la agencia 1 "Alik Tours" (slug "aliktours", plan
  "fundador"), dueña de todos los datos que ya existían.
- Agrega `id_agencia` (FK a agencias) a cada tabla de negocio, la llena con 1
  y la vuelve obligatoria. sitio_config, paginas, config_facturacion y
  facturas_electronicas ya tenían la columna (nula): se llena y gana la FK.
- Lo que era único en toda la base pasa a ser único por agencia: correo y
  usuario de usuarios, cédula y correo de clientes y empleados, slug de
  páginas, clave de configuración y de temas, numeración de facturas,
  nombre de rol.
- Roles: los que trae el producto (admin, cliente, empleado, supervisor...)
  quedan compartidos (id_agencia NULL); los creados desde el panel pasan a la
  agencia 1. Se crea el rol
  "superadmin" (de plataforma). Los permisos de cada rol son por agencia.
- `usuarios.id_agencia` queda nulo solo para cuentas de plataforma.
- La vista vista_paquetes_populares expone id_agencia para poder filtrarla.

El downgrade solo es posible mientras exista únicamente la agencia 1.

Revision ID: f4a7c2d9e1b3
Revises: d1e2f3a4b5c6
Create Date: 2026-12-02
"""

import sqlalchemy as sa

from alembic import op

revision = "f4a7c2d9e1b3"
down_revision = "d1e2f3a4b5c6"
branch_labels = None
depends_on = None

# Tablas que reciben la columna nueva (obligatoria, llena con 1).
TABLAS_NUEVAS = [
    "clientes",
    "empleados",
    "preferencias_cliente",
    "banners_publicitarios",
    "publicaciones_comunidad",
    "imagenes_publicacion",
    "comentarios_comunidad",
    "videos_agencia",
    "configuracion_sistema",
    "solicitudes_corporativas",
    "favoritos",
    "hoteles",
    "imagenes_hotel",
    "hotel_caracteristicas",
    "habitaciones",
    "imagenes_habitacion",
    "dispositivos_iot",
    "lecturas_iot",
    "mensajes_chat",
    "metodos_pago_guardados",
    "notificaciones",
    "reembolsos",
    "pqrs",
    "pqr_actuaciones",
    "resenas",
    "paquetes",
    "paquete_servicios",
    "paquete_hotel",
    "itinerario_paquete",
    "paquete_inclusiones",
    "salidas_paquete",
    "imagenes_paquete",
    "reservas",
    "reserva_habitaciones",
    "reserva_servicios",
    "reserva_conceptos",
    "viajeros_reserva",
    "pagos",
    "historial_reservas",
    "solicitudes_cancelacion",
    "servicios",
    "proveedores",
    "servicio_proveedor",
    "destinos",
    "secciones",
    "temas_color",
    "ofertas_vuelo",
    "paquete_vuelos",
]
# Ya tenían id_agencia (nula, sin FK) desde la fase 1.
TABLAS_EXISTENTES = ["sitio_config", "paginas", "config_facturacion", "facturas_electronicas"]

# Los que siembra 2b118189cd9d_seed_roles_iniciales: vienen con el producto.
ROLES_DEL_SISTEMA = (
    "admin",
    "cliente",
    "empleado",
    "supervisor",
    "gerente",
    "agente_ventas",
    "soporte",
    "guia_turistico",
    "auditor",
    "marketing",
)

# (tabla, constraint vieja, columnas viejas, constraint nueva, columnas nuevas)
UNICOS = [
    ("usuarios", "usuarios_correo_electronico_key", ["correo_electronico"], "uq_usuarios_agencia_correo",
     ["id_agencia", "correo_electronico"]),
    ("usuarios", "usuarios_username_key", ["username"], "uq_usuarios_agencia_username", ["id_agencia", "username"]),
    ("clientes", "clientes_cedula_key", ["cedula"], "uq_clientes_agencia_cedula", ["id_agencia", "cedula"]),
    ("clientes", "clientes_correo_key", ["correo"], "uq_clientes_agencia_correo", ["id_agencia", "correo"]),
    ("empleados", "empleados_cedula_key", ["cedula"], "uq_empleados_agencia_cedula", ["id_agencia", "cedula"]),
    ("empleados", "empleados_correo_electronico_key", ["correo_electronico"], "uq_empleados_agencia_correo",
     ["id_agencia", "correo_electronico"]),
    ("configuracion_sistema", "configuracion_sistema_clave_key", ["clave"], "uq_configuracion_agencia_clave",
     ["id_agencia", "clave"]),
    ("facturas_electronicas", "uq_factura_prefijo_consecutivo", ["prefijo", "consecutivo"],
     "uq_factura_prefijo_consecutivo", ["id_agencia", "prefijo", "consecutivo"]),
]  # fmt: skip

VISTA_SIN_AGENCIA = """
CREATE VIEW vista_paquetes_populares AS
SELECT p.id_paquete, p.nombre_paquete, p.descripcion, p.duracion_dias, p.precio_base, p.activo,
       count(r.id_reserva) AS total_reservas,
       round(avg(CASE WHEN pa.estado::text = 'pagado'::text THEN 1.0 ELSE 0.0 END) * 5::numeric, 1)
           AS calificacion_estimada
FROM paquetes p
LEFT JOIN reservas r ON r.id_paquete = p.id_paquete
LEFT JOIN pagos pa ON pa.id_reserva = r.id_reserva
WHERE p.activo = true
GROUP BY p.id_paquete
ORDER BY count(r.id_reserva) DESC,
         round(avg(CASE WHEN pa.estado::text = 'pagado'::text THEN 1.0 ELSE 0.0 END) * 5::numeric, 1) DESC
"""

# Misma vista con id_agencia al final (CREATE OR REPLACE solo permite
# agregar columnas al final).
VISTA_CON_AGENCIA = """
CREATE OR REPLACE VIEW vista_paquetes_populares AS
SELECT p.id_paquete, p.nombre_paquete, p.descripcion, p.duracion_dias, p.precio_base, p.activo,
       count(r.id_reserva) AS total_reservas,
       round(avg(CASE WHEN pa.estado::text = 'pagado'::text THEN 1.0 ELSE 0.0 END) * 5::numeric, 1)
           AS calificacion_estimada,
       p.id_agencia
FROM paquetes p
LEFT JOIN reservas r ON r.id_paquete = p.id_paquete
LEFT JOIN pagos pa ON pa.id_reserva = r.id_reserva
WHERE p.activo = true
GROUP BY p.id_paquete
ORDER BY count(r.id_reserva) DESC,
         round(avg(CASE WHEN pa.estado::text = 'pagado'::text THEN 1.0 ELSE 0.0 END) * 5::numeric, 1) DESC
"""


def _es_postgres() -> bool:
    return op.get_bind().dialect.name == "postgresql"


def _hay_vista() -> bool:
    if not _es_postgres():
        return False
    return bool(
        op.get_bind().execute(sa.text("SELECT 1 FROM pg_views WHERE viewname = 'vista_paquetes_populares'")).scalar()
    )


def _fk(tabla: str) -> str:
    return f"fk_{tabla}_agencia"


def _ix(tabla: str) -> str:
    return f"ix_{tabla}_id_agencia"


def upgrade() -> None:
    op.create_table(
        "agencias",
        sa.Column("id_agencia", sa.Integer(), primary_key=True),
        sa.Column("slug", sa.String(40), nullable=False),
        sa.Column("nombre", sa.String(120), nullable=False),
        sa.Column("estado", sa.String(12), nullable=False, server_default="activa"),
        sa.Column("dominio_personalizado", sa.String(253), nullable=True),
        sa.Column("plan", sa.String(40), nullable=False, server_default="fundador"),
        sa.Column("nombre_contacto", sa.String(120), nullable=True),
        sa.Column("email_contacto", sa.String(150), nullable=True),
        sa.Column("telefono_contacto", sa.String(30), nullable=True),
        sa.Column("pais", sa.String(60), nullable=True),
        sa.Column("motivo_suspension", sa.String(300), nullable=True),
        sa.Column("creada_en", sa.TIMESTAMP(), server_default=sa.func.now()),
        sa.Column("actualizada_en", sa.TIMESTAMP(), server_default=sa.func.now()),
        sa.CheckConstraint("estado IN ('activa', 'suspendida')", name="ck_agencias_estado"),
        sa.UniqueConstraint("dominio_personalizado", name="uq_agencias_dominio"),
    )
    op.create_index("ix_agencias_id_agencia", "agencias", ["id_agencia"])
    op.create_index("ix_agencias_slug", "agencias", ["slug"], unique=True)

    bind = op.get_bind()
    # Datos de contacto de la agencia 1: los de su sitio, si ya los tenía.
    contacto = bind.execute(
        sa.text("SELECT email_contacto, telefono FROM sitio_config ORDER BY id LIMIT 1")
    ).first()  # fmt: skip
    bind.execute(
        sa.text(
            "INSERT INTO agencias (id_agencia, slug, nombre, estado, plan, email_contacto, telefono_contacto, pais) "
            "VALUES (1, 'aliktours', 'Alik Tours', 'activa', 'fundador', :email, :tel, 'Colombia')"
        ),
        {"email": contacto[0] if contacto else None, "tel": contacto[1] if contacto else None},
    )
    if _es_postgres():
        # La próxima agencia creada desde la plataforma recibe el id 2.
        bind.execute(sa.text("SELECT setval(pg_get_serial_sequence('agencias', 'id_agencia'), 1)"))

    # --- Tablas de negocio: columna nueva obligatoria con FK e índice ---
    for tabla in TABLAS_NUEVAS:
        op.add_column(tabla, sa.Column("id_agencia", sa.Integer(), nullable=True))
        bind.execute(sa.text(f"UPDATE {tabla} SET id_agencia = 1"))  # noqa: S608 - nombres fijos de este archivo
        op.alter_column(tabla, "id_agencia", nullable=False)
        op.create_foreign_key(_fk(tabla), tabla, "agencias", ["id_agencia"], ["id_agencia"], ondelete="RESTRICT")
        op.create_index(_ix(tabla), tabla, ["id_agencia"])

    for tabla in TABLAS_EXISTENTES:
        bind.execute(sa.text(f"UPDATE {tabla} SET id_agencia = 1 WHERE id_agencia IS NULL"))  # noqa: S608
        op.alter_column(tabla, "id_agencia", existing_type=sa.Integer(), nullable=False)
        op.create_foreign_key(_fk(tabla), tabla, "agencias", ["id_agencia"], ["id_agencia"], ondelete="RESTRICT")
    # Faltaban índices en estas dos (config_facturacion ya tiene su único).
    op.create_index(_ix("facturas_electronicas"), "facturas_electronicas", ["id_agencia"])

    # --- Usuarios: de una agencia (o de plataforma, NULL) ---
    op.add_column("usuarios", sa.Column("id_agencia", sa.Integer(), nullable=True))
    bind.execute(sa.text("UPDATE usuarios SET id_agencia = 1"))
    op.create_foreign_key(_fk("usuarios"), "usuarios", "agencias", ["id_agencia"], ["id_agencia"], ondelete="RESTRICT")
    op.create_index(_ix("usuarios"), "usuarios", ["id_agencia"])

    # --- Únicos: de toda la base a por agencia ---
    for tabla, viejo, _cols_viejas, nuevo, cols_nuevas in UNICOS:
        op.drop_constraint(viejo, tabla, type_="unique")
        op.create_unique_constraint(nuevo, tabla, cols_nuevas)
    op.drop_index("ix_paginas_slug", table_name="paginas")
    op.create_index("ix_paginas_slug", "paginas", ["slug"])
    op.create_unique_constraint("uq_paginas_agencia_slug", "paginas", ["id_agencia", "slug"])
    op.drop_index("ix_temas_color_clave", table_name="temas_color")
    op.create_index("ix_temas_color_clave", "temas_color", ["clave"])
    op.create_unique_constraint("uq_temas_color_agencia_clave", "temas_color", ["id_agencia", "clave"])

    # --- Roles: los del sistema compartidos, los creados en el panel de la agencia 1 ---
    op.add_column("roles", sa.Column("id_agencia", sa.Integer(), nullable=True))
    bind.execute(
        sa.text("UPDATE roles SET id_agencia = 1 WHERE nombre_rol NOT IN :sistema").bindparams(
            sa.bindparam("sistema", expanding=True)
        ),
        {"sistema": list(ROLES_DEL_SISTEMA)},
    )
    op.create_foreign_key(_fk("roles"), "roles", "agencias", ["id_agencia"], ["id_agencia"], ondelete="RESTRICT")
    op.create_index(_ix("roles"), "roles", ["id_agencia"])
    op.drop_constraint("roles_nombre_rol_key", "roles", type_="unique")
    op.create_unique_constraint("uq_roles_agencia_nombre", "roles", ["id_agencia", "nombre_rol"])
    # Los compartidos (NULL) tampoco se repiten entre sí.
    op.create_index(
        "uq_roles_compartidos_nombre",
        "roles",
        ["nombre_rol"],
        unique=True,
        postgresql_where=sa.text("id_agencia IS NULL"),
        sqlite_where=sa.text("id_agencia IS NULL"),
    )
    if not bind.execute(sa.text("SELECT 1 FROM roles WHERE nombre_rol = 'superadmin'")).scalar():
        bind.execute(sa.text("INSERT INTO roles (nombre_rol, id_agencia) VALUES ('superadmin', NULL)"))

    # --- Permisos de cada rol: por agencia ---
    op.add_column("roles_permisos", sa.Column("id_agencia", sa.Integer(), nullable=True))
    bind.execute(sa.text("UPDATE roles_permisos SET id_agencia = 1"))
    op.alter_column("roles_permisos", "id_agencia", nullable=False)
    op.drop_constraint("roles_permisos_pkey", "roles_permisos", type_="primary")
    op.create_primary_key("roles_permisos_pkey", "roles_permisos", ["id_rol", "id_permiso", "id_agencia"])
    op.create_foreign_key(
        _fk("roles_permisos"), "roles_permisos", "agencias", ["id_agencia"], ["id_agencia"], ondelete="CASCADE"
    )
    op.create_index(_ix("roles_permisos"), "roles_permisos", ["id_agencia"])

    if _hay_vista():
        op.execute(VISTA_CON_AGENCIA)


def downgrade() -> None:
    bind = op.get_bind()
    otras = bind.execute(sa.text("SELECT count(*) FROM agencias WHERE id_agencia <> 1")).scalar()
    if otras:
        raise RuntimeError(
            f"No se puede deshacer multi-agencia con {otras} agencia(s) además de la 1: "
            "sus datos chocarían con los de la agencia 1 (correos, cédulas, slugs). Expórtalos y bórralos primero."
        )

    if _hay_vista():
        op.execute("DROP VIEW vista_paquetes_populares")
        op.execute(VISTA_SIN_AGENCIA)

    # Cuentas de plataforma (sin agencia): no existen antes de esta migración.
    bind.execute(sa.text("DELETE FROM usuarios WHERE id_agencia IS NULL"))

    op.drop_index(_ix("roles_permisos"), table_name="roles_permisos")
    op.drop_constraint(_fk("roles_permisos"), "roles_permisos", type_="foreignkey")
    op.drop_constraint("roles_permisos_pkey", "roles_permisos", type_="primary")
    op.create_primary_key("roles_permisos_pkey", "roles_permisos", ["id_rol", "id_permiso"])
    op.drop_column("roles_permisos", "id_agencia")

    bind.execute(sa.text("DELETE FROM roles WHERE nombre_rol = 'superadmin' AND id_agencia IS NULL"))
    op.drop_index("uq_roles_compartidos_nombre", table_name="roles")
    op.drop_constraint("uq_roles_agencia_nombre", "roles", type_="unique")
    op.create_unique_constraint("roles_nombre_rol_key", "roles", ["nombre_rol"])
    op.drop_index(_ix("roles"), table_name="roles")
    op.drop_constraint(_fk("roles"), "roles", type_="foreignkey")
    op.drop_column("roles", "id_agencia")

    op.drop_constraint("uq_temas_color_agencia_clave", "temas_color", type_="unique")
    op.drop_index("ix_temas_color_clave", table_name="temas_color")
    op.create_index("ix_temas_color_clave", "temas_color", ["clave"], unique=True)
    op.drop_constraint("uq_paginas_agencia_slug", "paginas", type_="unique")
    op.drop_index("ix_paginas_slug", table_name="paginas")
    op.create_index("ix_paginas_slug", "paginas", ["slug"], unique=True)
    for tabla, viejo, cols_viejas, nuevo, _cols_nuevas in reversed(UNICOS):
        op.drop_constraint(nuevo, tabla, type_="unique")
        op.create_unique_constraint(viejo, tabla, cols_viejas)

    op.drop_index(_ix("usuarios"), table_name="usuarios")
    op.drop_constraint(_fk("usuarios"), "usuarios", type_="foreignkey")
    op.drop_column("usuarios", "id_agencia")

    op.drop_index(_ix("facturas_electronicas"), table_name="facturas_electronicas")
    for tabla in TABLAS_EXISTENTES:
        op.drop_constraint(_fk(tabla), tabla, type_="foreignkey")
        op.alter_column(tabla, "id_agencia", existing_type=sa.Integer(), nullable=True)
        # Fase 1: estas filas no tenían agencia.
        bind.execute(sa.text(f"UPDATE {tabla} SET id_agencia = NULL"))  # noqa: S608

    for tabla in reversed(TABLAS_NUEVAS):
        op.drop_index(_ix(tabla), table_name=tabla)
        op.drop_constraint(_fk(tabla), tabla, type_="foreignkey")
        op.drop_column(tabla, "id_agencia")

    op.drop_index("ix_agencias_slug", table_name="agencias")
    op.drop_index("ix_agencias_id_agencia", table_name="agencias")
    op.drop_table("agencias")
