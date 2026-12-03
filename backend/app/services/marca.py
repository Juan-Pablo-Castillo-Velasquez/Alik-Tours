"""Identidad de la agencia (sitio_config) para el código del backend que no
pinta pantallas: correos, notificaciones, mensajes del equipo.

Antes cada correo y cada aviso traía "Alik Tours" escrito a mano; con el
producto convertido en SaaS otra agencia vería el nombre ajeno. Todo lo que
el backend firma sale ahora de aquí, con el nombre que el admin guarda en
"Sitio web".

Cómo se obtiene, sin abrir conexiones nuevas a la base:
1. Si quien llama tiene una sesión (`db`), se lee la fila y se recuerda.
2. Si no (p. ej. correos en BackgroundTasks), se usa la copia en caché de
   GET /api/sitio (Redis/memoria, clave "sitio:config") o la última que
   este proceso leyó. Las rutas de sitio la refrescan al leer o guardar.
3. Sin nada de lo anterior, los valores por defecto de sitio_config.
"""

from __future__ import annotations

import html
import logging
import os
from dataclasses import dataclass

from app.core.cache import get_cached
from app.core.config import settings

logger = logging.getLogger(__name__)

SITIO_CACHE_KEY = "sitio:config"  # la misma de app/routes/sitio_route.py


@dataclass(frozen=True)
class Marca:
    nombre: str
    eslogan: str | None = None
    logo_url: str | None = None
    razon_social: str | None = None
    nit: str | None = None
    rnt: str | None = None
    email_contacto: str | None = None
    telefono: str | None = None
    whatsapp: str | None = None

    @property
    def equipo(self) -> str:
        """Firma de los mensajes del equipo: "Equipo <nombre>"."""
        return f"Equipo {self.nombre}"

    @property
    def nombre_html(self) -> str:
        return html.escape(self.nombre)

    @property
    def inicial(self) -> str:
        return (self.nombre.strip()[:1] or "A").upper()


def _desde_dict(datos: dict) -> Marca:
    from app.repositories.sitio_repository import SITIO_POR_DEFECTO

    nombre = (datos.get("nombre_comercial") or "").strip() or SITIO_POR_DEFECTO["nombre_comercial"]
    return Marca(
        nombre=nombre,
        eslogan=datos.get("eslogan"),
        logo_url=datos.get("logo_url"),
        razon_social=datos.get("razon_social"),
        nit=datos.get("nit"),
        rnt=datos.get("rnt"),
        email_contacto=datos.get("email_contacto"),
        telefono=datos.get("telefono"),
        whatsapp=datos.get("whatsapp"),
    )


def _desde_modelo(sitio) -> Marca:
    campos = (
        "nombre_comercial",
        "eslogan",
        "logo_url",
        "razon_social",
        "nit",
        "rnt",
        "email_contacto",
        "telefono",
        "whatsapp",
    )
    return _desde_dict({c: getattr(sitio, c, None) for c in campos})


def marca_por_defecto() -> Marca:
    from app.repositories.sitio_repository import SITIO_POR_DEFECTO

    return _desde_dict(SITIO_POR_DEFECTO)


# Última identidad leída, por agencia: con varias agencias en el mismo
# proceso, un correo de una agencia nunca debe salir con la marca de otra.
_vigentes: dict[int, Marca] = {}


def _agencia() -> int:
    from app.core.agencia import id_agencia_sql

    return id_agencia_sql()


def recordar(sitio) -> Marca:
    """Guarda la identidad leída por una ruta (modelo o dict de SitioResponse)."""
    marca = _desde_dict(sitio) if isinstance(sitio, dict) else _desde_modelo(sitio)
    _vigentes[_agencia()] = marca
    return marca


def obtener_marca(db=None) -> Marca:
    """Identidad vigente. Nunca lanza: ante cualquier error, la por defecto."""
    if db is not None:
        try:
            from app.repositories.sitio_repository import SitioRepository

            return recordar(SitioRepository.get_o_defecto(db))
        except Exception:  # noqa: BLE001 - un correo no se cae por la marca
            logger.exception("No se pudo leer la identidad del sitio")
    try:
        cached = get_cached(SITIO_CACHE_KEY)
        if isinstance(cached, dict):
            return _desde_dict(cached)
    except Exception:  # noqa: BLE001
        logger.debug("Sin caché de identidad del sitio", exc_info=True)
    return _vigentes.get(_agencia()) or marca_por_defecto()


def olvidar_para_tests() -> None:
    _vigentes.clear()


def url_absoluta(url: str | None) -> str | None:
    """URL pública de una imagen de la marca para usarla fuera del sitio
    (correos). Las subidas al backend (/uploads/...) necesitan
    BACKEND_PUBLIC_URL; los archivos del frontend (/logo.png), FRONTEND_URL.
    Sin forma de armarla, None (el correo muestra la inicial)."""
    if not url:
        return None
    if url.startswith(("https://", "http://")):
        return url
    if not url.startswith("/"):
        return None
    if url.startswith("/uploads/"):
        base = (settings.BACKEND_PUBLIC_URL or "").rstrip("/")
        return f"{base}{url}" if base else None
    base = os.getenv("FRONTEND_URL", "").rstrip("/")
    return f"{base}{url}" if base else None
