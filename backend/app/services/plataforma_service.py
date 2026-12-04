"""Alta y estado de agencias (plataforma multi-agencia).

Crear una agencia deja lista una instalación vacía y funcional:
- su identidad del sitio (sitio_config) con el nombre y contacto recibidos;
- la página de inicio con los mismos bloques que trae el producto;
- los permisos de los roles del sistema, copiados de la agencia 1 (plantilla);
- los temas de color base (solo colores e ícono: sin las imágenes ni videos
  que la agencia 1 haya subido);
- su primer usuario administrador.

Todo se crea con la agencia nueva en el contexto (usar_agencia), así que el
filtro y la asignación automática de app/core/agencia.py hacen el resto.
"""

from __future__ import annotations

import re

from sqlalchemy.orm import Session

from app.core.agencia import TODAS_LAS_AGENCIAS, usar_agencia
from app.core.security import hash_password
from app.models.agencia_model import AGENCIA_POR_DEFECTO, ROL_PLATAFORMA, Agencia
from app.models.auth_model import Rol, RolPermiso, UsuarioRol
from app.models.sitio_model import Pagina, PaginaVersion, Seccion, SitioConfig
from app.models.tema_model import Tema
from app.models.user_model import Usuario
from app.repositories.sitio_repository import ahora, foto_pagina
from app.schemas.agencia_schema import AgenciaCreate

# Mismos bloques y orden que la página de inicio de la agencia 1
# (migración c3d8e5a1f7b2_constructor_sitio).
BLOQUES_INICIO = (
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
)
_CAMPOS_TEMA = (
    "nombre",
    "clave",
    "color_primario_claro",
    "color_primario_oscuro",
    "color_secundario_claro",
    "color_secundario_oscuro",
    "activo",
    "es_predeterminado",
    "icono",
)


class ConflictoAgencia(Exception):
    """Slug o dominio ya usados por otra agencia."""


def _todas(db: Session, modelo):
    return db.query(modelo).execution_options(**TODAS_LAS_AGENCIAS)


def listar(db: Session) -> list[Agencia]:
    return db.query(Agencia).order_by(Agencia.id_agencia).all()


def _username_desde_correo(correo: str) -> str:
    base = re.sub(r"[^a-z0-9._-]", "", correo.split("@")[0].lower())[:40]
    return base if len(base) >= 3 else f"admin-{base}".strip("-")


def crear_agencia(
    db: Session,
    datos: AgenciaCreate,
    *,
    admin_verificado: bool = True,
    estado_suscripcion: str = "activa",
    extra_agencia: dict | None = None,
    commit: bool = True,
) -> tuple[Agencia, Usuario]:
    """Crea la agencia, su sitio base, su admin y su suscripción (plan
    `datos.plan`, estado `estado_suscripcion`). El alta pública la usa con
    admin sin verificar y suscripción en "pendiente_verificacion"."""
    from app.services import suscripciones
    from app.services.planes_catalogo import plan_por_clave

    if plan_por_clave(db, datos.plan) is None:
        raise ConflictoAgencia(f"El plan '{datos.plan}' no existe.")
    if db.query(Agencia).filter(Agencia.slug == datos.slug).first():
        raise ConflictoAgencia(f"Ya existe una agencia con el identificador '{datos.slug}'.")
    if (
        datos.dominio_personalizado
        and db.query(Agencia).filter(Agencia.dominio_personalizado == datos.dominio_personalizado).first()
    ):
        raise ConflictoAgencia(f"El dominio {datos.dominio_personalizado} ya lo usa otra agencia.")

    agencia = Agencia(
        slug=datos.slug,
        nombre=datos.nombre,
        dominio_personalizado=datos.dominio_personalizado,
        plan=datos.plan,
        nombre_contacto=datos.nombre_contacto,
        email_contacto=str(datos.email_contacto) if datos.email_contacto else None,
        telefono_contacto=datos.telefono_contacto,
        pais=datos.pais,
        estado="activa",
        **(extra_agencia or {}),
    )
    db.add(agencia)
    db.flush()

    # Plantillas de la agencia 1, leídas ANTES de cambiar de contexto.
    permisos_plantilla = [
        (rp.id_rol, rp.id_permiso)
        for rp in _todas(db, RolPermiso)
        .join(Rol, Rol.id_rol == RolPermiso.id_rol)
        .filter(RolPermiso.id_agencia == AGENCIA_POR_DEFECTO, Rol.id_agencia.is_(None))
        .all()
    ]
    temas_plantilla = [
        {campo: getattr(t, campo) for campo in _CAMPOS_TEMA}
        for t in _todas(db, Tema).filter(Tema.id_agencia == AGENCIA_POR_DEFECTO).order_by(Tema.id_tema).all()
    ]
    rol_admin = _todas(db, Rol).filter(Rol.nombre_rol == "admin", Rol.id_agencia.is_(None)).first()
    if rol_admin is None:
        rol_admin = Rol(nombre_rol="admin")
        rol_admin._sin_agencia = True  # rol del sistema: compartido
        db.add(rol_admin)
        db.flush()

    with usar_agencia(agencia.id_agencia):
        db.add(
            SitioConfig(
                nombre_comercial=datos.nombre[:80],
                email_contacto=str(datos.email_contacto) if datos.email_contacto else None,
                telefono=datos.telefono_contacto,
            )
        )
        inicio = Pagina(slug="inicio", titulo="Inicio", estado="publicada", en_menu=False, orden_menu=0, es_inicio=True)
        db.add(inicio)
        db.flush()
        for orden, tipo in enumerate(BLOQUES_INICIO):
            db.add(Seccion(id_pagina=inicio.id, tipo=tipo, orden=orden, visible=True, datos={}, estilo={}))
        db.flush()
        db.refresh(inicio)
        # Lo público sale de la versión publicada (constructor avanzado).
        version = PaginaVersion(
            id_pagina=inicio.id, numero=1, contenido=foto_pagina(inicio), nota="Versión inicial", creado_en=ahora()
        )
        db.add(version)
        db.flush()
        inicio.id_version_publicada = version.id
        inicio.publicada_en = version.creado_en
        for id_rol, id_permiso in permisos_plantilla:
            db.add(RolPermiso(id_rol=id_rol, id_permiso=id_permiso))
        for tema in temas_plantilla:
            db.add(Tema(**tema))

        admin = Usuario(
            username=datos.admin.username or _username_desde_correo(str(datos.admin.correo_electronico)),
            correo_electronico=str(datos.admin.correo_electronico),
            password_hash=hash_password(datos.admin.password),
            activo=True,
            verificado=admin_verificado,
        )
        db.add(admin)
        db.flush()
        db.add(UsuarioRol(id_usuario=admin.id_usuario, id_rol=rol_admin.id_rol))
    suscripciones.crear_suscripcion(db, agencia, datos.plan, estado_suscripcion)
    if not commit:
        db.flush()
        return agencia, admin
    db.commit()
    db.refresh(agencia)
    return agencia, admin


def cambiar_estado(db: Session, agencia: Agencia, estado: str, motivo: str | None = None) -> Agencia:
    """Solo para agencias sin suscripción (anteriores al SaaS). Las demás
    pasan por app/services/suscripciones.py (suspender / reactivar)."""
    agencia.estado = estado
    agencia.motivo_suspension = motivo if estado == "suspendida" else None
    db.commit()
    db.refresh(agencia)
    return agencia


def crear_superadmin(db: Session, correo: str, password: str, username: str | None = None) -> Usuario:
    """Cuenta de plataforma (sin agencia) con el rol superadmin. La usa
    scripts/crear_superadmin.py: no hay endpoint para crear la primera."""
    with usar_agencia(None):
        existente = (
            _todas(db, Usuario).filter(Usuario.correo_electronico == correo, Usuario.id_agencia.is_(None)).first()
        )
        if existente is not None:
            raise ConflictoAgencia(f"Ya existe una cuenta de plataforma con el correo {correo}.")
        rol = _todas(db, Rol).filter(Rol.nombre_rol == ROL_PLATAFORMA, Rol.id_agencia.is_(None)).first()
        if rol is None:
            rol = Rol(nombre_rol=ROL_PLATAFORMA)
            db.add(rol)
            db.flush()
        usuario = Usuario(
            username=username or _username_desde_correo(correo),
            correo_electronico=correo,
            password_hash=hash_password(password),
            activo=True,
            verificado=True,
        )
        usuario._sin_agencia = True
        db.add(usuario)
        db.flush()
        db.add(UsuarioRol(id_usuario=usuario.id_usuario, id_rol=rol.id_rol))
        db.commit()
        db.refresh(usuario)
        return usuario
