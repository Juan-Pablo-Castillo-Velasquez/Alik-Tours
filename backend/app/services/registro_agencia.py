"""Alta pública (self-service) de agencias (docs/SAAS-PRODUCTO.md §3.2-3.3).

Una sola transacción crea: la agencia, su sitio base, su admin SIN
verificar y su suscripción en "pendiente_verificacion" (plan prueba). Luego
se envía el correo de verificación (enlace + código de 6 dígitos) del
sistema de verificación existente. La prueba de 14 días arranca cuando el
admin verifica (suscripciones.al_verificar_correo).
"""

from __future__ import annotations

import asyncio
import logging
import re
import threading
import unicodedata

from sqlalchemy.orm import Session

from app.core import reloj
from app.core.agencia import TODAS_LAS_AGENCIAS, usar_agencia
from app.core.errores_negocio import ErrorNegocio
from app.models.agencia_model import Agencia
from app.models.auth_model import Rol, UsuarioRol
from app.models.user_model import Usuario
from app.schemas.agencia_schema import SLUGS_RESERVADOS, AdminAgenciaCreate, AgenciaCreate
from app.services import correo_suscripcion, plataforma_service, urls_agencia
from app.services.planes_catalogo import PLAN_PRUEBA

logger = logging.getLogger(__name__)

# Versiones vigentes de los documentos legales que se aceptan en el alta.
# Al publicar una versión nueva de los textos (equipo legal), se cambia aquí.
TERMINOS_VERSION = "2026-12-02"
TRATAMIENTO_DATOS_VERSION = "2026-12-02"
PRIVACIDAD_VERSION = "2026-12-02"

FORMATO_SLUG = re.compile(r"^[a-z0-9](-?[a-z0-9]){2,29}$")
RESERVADOS = SLUGS_RESERVADOS | {
    "superadmin",
    "ayuda",
    "blog",
    "registro",
    "login",
    "cdn",
    "correo",
    "smtp",
    "ftp",
    "billing",
    "pagos",
    "test",
    "demo",
}


def slugificar(texto: str) -> str:
    base = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode().lower()
    base = re.sub(r"[^a-z0-9]+", "-", base).strip("-")
    return re.sub(r"-{2,}", "-", base)[:30].strip("-")


def _en_uso(db: Session, slug: str) -> bool:
    return db.query(Agencia.id_agencia).filter(Agencia.slug == slug).first() is not None


def revisar_slug(db: Session, slug: str) -> tuple[str | None, str | None]:
    """(motivo, mensaje) si no está disponible; (None, None) si sí."""
    if not FORMATO_SLUG.match(slug or ""):
        return "formato", "Usa de 3 a 30 letras minúsculas, números y guiones (no al inicio ni al final)."
    if slug in RESERVADOS:
        return "reservado", "Este subdominio no está disponible"
    if _en_uso(db, slug):
        return "en_uso", "Este subdominio no está disponible"
    return None, None


def sugerencias(db: Session, base: str, cantidad: int = 3) -> list[str]:
    base = slugificar(base)[:26].strip("-") or "agencia"
    if len(base) < 3:
        base = f"{base}-viajes"
    salida = []
    for sufijo in ("", "-viajes", "-co", "-tours", *[f"-{n}" for n in range(2, 50)]):
        candidato = f"{base}{sufijo}"[:30].strip("-")
        if candidato not in salida and revisar_slug(db, candidato)[0] is None:
            salida.append(candidato)
        if len(salida) >= cantidad:
            break
    return salida


def disponibilidad(db: Session, slug: str) -> dict:
    slug = (slug or "").strip().lower()
    motivo, mensaje = revisar_slug(db, slug)
    return {
        "slug": slug,
        "disponible": motivo is None,
        "motivo": motivo,
        "mensaje": mensaje,
        "sugerencias": [] if motivo is None else sugerencias(db, slug or "agencia"),
    }


def _correo_es_admin(db: Session, correo: str) -> bool:
    return (
        db.query(Usuario.id_usuario)
        .execution_options(**TODAS_LAS_AGENCIAS)
        .join(UsuarioRol, UsuarioRol.id_usuario == Usuario.id_usuario)
        .join(Rol, Rol.id_rol == UsuarioRol.id_rol)
        .filter(Usuario.correo_electronico == correo, Rol.nombre_rol.in_(("admin", "superadmin")))
        .first()
        is not None
    )


def _enviar_verificacion(correo: str, token: str, base_url: str, nombre: str, codigo: str) -> None:
    from app.core.mail import send_verification_email

    def _tarea():
        try:
            asyncio.run(send_verification_email(correo, token, base_url, nombre, codigo))
        except Exception:  # noqa: BLE001
            logger.exception("No se pudo enviar el correo de verificación del alta de agencia")

    hilo = threading.Thread(target=_tarea, daemon=True)
    hilo.start()
    if not correo_suscripcion.ENVIAR_EN_HILO:
        hilo.join()


def registrar(db: Session, datos, ip: str | None) -> dict:
    """`datos` = schemas.suscripcion_schema.RegistroAgenciaIn ya validado."""
    if datos.terminos_version != TERMINOS_VERSION or datos.tratamiento_datos_version != TRATAMIENTO_DATOS_VERSION:
        raise ErrorNegocio(
            422,
            "version_desactualizada",
            "Los términos cambiaron. Recarga la página y acéptalos de nuevo.",
            terminos_version=TERMINOS_VERSION,
            tratamiento_datos_version=TRATAMIENTO_DATOS_VERSION,
        )
    if datos.slug:
        motivo, mensaje = revisar_slug(db, datos.slug)
        if motivo is not None:
            raise ErrorNegocio(409, "slug_no_disponible", mensaje, sugerencias=sugerencias(db, datos.slug))
        slug = datos.slug
    else:
        opciones = sugerencias(db, datos.nombre_agencia, 1)
        if not opciones:
            raise ErrorNegocio(409, "slug_no_disponible", "Elige un subdominio para tu agencia.", sugerencias=[])
        slug = opciones[0]
    correo = str(datos.correo).lower()
    if _correo_es_admin(db, correo):
        raise ErrorNegocio(409, "correo_en_uso", "Ese correo ya administra una agencia. Inicia sesión o usa otro.")

    alta = AgenciaCreate(
        slug=slug,
        nombre=datos.nombre_agencia,
        plan=PLAN_PRUEBA,
        nombre_contacto=datos.nombre_admin,
        email_contacto=correo,
        telefono_contacto=datos.telefono,
        pais=datos.pais,
        admin=AdminAgenciaCreate(correo_electronico=correo, password=datos.password),
    )
    try:
        agencia, admin = plataforma_service.crear_agencia(
            db,
            alta,
            admin_verificado=False,
            estado_suscripcion="pendiente_verificacion",
            extra_agencia={
                "ciudad": datos.ciudad,
                "terminos_version": TERMINOS_VERSION,
                "tratamiento_datos_version": TRATAMIENTO_DATOS_VERSION,
                "terminos_aceptados_en": reloj.ahora(),
                "terminos_ip": (ip or None) and ip[:64],
            },
            commit=False,
        )
        admin.terminos_version = TERMINOS_VERSION
        admin.terminos_aceptados_en = reloj.ahora()
        db.commit()
    except plataforma_service.ConflictoAgencia as e:
        db.rollback()
        raise ErrorNegocio(409, "slug_no_disponible", str(e), sugerencias=sugerencias(db, slug)) from e

    from app.core.security import create_verification_token
    from app.services.auth_service import regenerar_codigo_verificacion

    with usar_agencia(agencia.id_agencia):
        token = create_verification_token(correo)
        codigo = regenerar_codigo_verificacion(db, admin)
    base = urls_agencia.url(agencia, "")
    # El enlace es base + "/verify?token=...": sin subdominio ni dominio propio
    # la agencia viaja como parámetro (el JWT no contiene "&").
    if "?agencia=" in base:
        raiz, _, consulta = base.partition("?")
        _enviar_verificacion(correo, f"{token}&{consulta}", raiz, datos.nombre_admin, codigo)
    else:
        _enviar_verificacion(correo, token, base, datos.nombre_admin, codigo)
    return {
        "mensaje": "Revisa tu correo para verificar la cuenta. Tu prueba de 14 días empieza al verificar.",
        "slug": agencia.slug,
        "correo": correo,
        "estado": "pendiente_verificacion",
        "url_panel": urls_agencia.url(agencia, "/admin"),
    }
