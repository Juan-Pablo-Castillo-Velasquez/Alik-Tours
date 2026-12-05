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

Correos fuera de la petición (hilos, BackgroundTasks): un hilo NO hereda el
contexto (ContextVar) de la petición, así que antes el correo de verificación
de una agencia nueva salía con la marca de la agencia 1 ("Alik Tours") y con
enlaces sin la agencia. Quien encola un correo resuelve la marca ANTES, con
su sesión y en el contexto de la agencia (`contexto_envio` / `en_hilo`), y el
envío la usa (`usar_marca`). La marca trae `url_sitio`: la base de los
enlaces del correo (dominio propio, subdominio o FRONTEND_URL?agencia=slug).

Los correos de la PLATAFORMA a la agencia (suscripción, pagos manuales,
avisos de prueba) van con `marca_plataforma()` ("AlikTours").
"""

from __future__ import annotations

import contextvars
import dataclasses
import html
import logging
import os
import threading
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass

from app.core.cache import get_cached
from app.core.config import settings

logger = logging.getLogger(__name__)

SITIO_CACHE_KEY = "sitio:config"  # la misma de app/routes/sitio_route.py

# Nombre comercial del producto SaaS (el mismo de content/plataforma.ts).
NOMBRE_PLATAFORMA = "AlikTours"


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
    # Base absoluta de los enlaces del correo (sin barra final; puede traer
    # "?agencia=slug"). None: FRONTEND_URL.
    url_sitio: str | None = None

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


# Marca fijada para un envío (ver usar_marca): manda sobre todo lo demás
# cuando no hay sesión de base de datos.
_marca_ctx: contextvars.ContextVar[Marca | None] = contextvars.ContextVar("marca_envio", default=None)


@contextmanager
def usar_marca(m: Marca) -> Iterator[None]:
    """Todo correo armado dentro del bloque sale con la marca `m`."""
    token = _marca_ctx.set(m)
    try:
        yield
    finally:
        _marca_ctx.reset(token)


def _desde_base(db) -> Marca:
    """Identidad de la agencia del contexto leída de la base, con la URL de su
    sitio. Una agencia sin sitio_config usa su propio nombre (nunca el de la
    agencia 1)."""
    from app.models.agencia_model import AGENCIA_POR_DEFECTO, Agencia
    from app.repositories.sitio_repository import SitioRepository
    from app.services import urls_agencia

    id_agencia = _agencia()
    agencia = db.get(Agencia, id_agencia)
    sitio = SitioRepository.get(db)
    if sitio is not None:
        m = recordar(sitio)
    elif agencia is not None and id_agencia != AGENCIA_POR_DEFECTO:
        m = Marca(nombre=agencia.nombre, email_contacto=agencia.email_contacto)
    else:
        m = marca_por_defecto()
    if agencia is not None:
        m = dataclasses.replace(m, url_sitio=urls_agencia.url(agencia, ""))
    _vigentes[id_agencia] = m
    return m


def obtener_marca(db=None) -> Marca:
    """Identidad vigente. Nunca lanza: ante cualquier error, la por defecto."""
    if db is not None:
        try:
            return _desde_base(db)
        except Exception:  # noqa: BLE001 - un correo no se cae por la marca
            logger.exception("No se pudo leer la identidad del sitio")
    fijada = _marca_ctx.get()
    if fijada is not None:
        return fijada
    try:
        cached = get_cached(SITIO_CACHE_KEY)
        if isinstance(cached, dict):
            return _desde_dict(cached)
    except Exception:  # noqa: BLE001
        logger.debug("Sin caché de identidad del sitio", exc_info=True)
    return _vigentes.get(_agencia()) or marca_por_defecto()


def marca_de_agencia(db, id_agencia: int) -> Marca:
    """Marca de una agencia concreta (p. ej. la recién creada en el alta,
    cuando la petición todavía es de la agencia 1)."""
    from app.core.agencia import usar_agencia

    with usar_agencia(id_agencia):
        return obtener_marca(db)


def marca_de_objeto(obj) -> Marca | None:
    """Marca de la agencia dueña de un objeto de la base (reserva, PQR...),
    leída con su propia sesión. Sirve donde la petición no es de esa
    agencia (webhooks de pago). None si el objeto no está en una sesión."""
    from sqlalchemy.orm import object_session

    try:
        sesion = object_session(obj) if obj is not None else None
    except Exception:  # noqa: BLE001 - objeto que no es de la base
        return None
    id_agencia = getattr(obj, "id_agencia", None)
    if sesion is None:
        return None
    return marca_de_agencia(sesion, id_agencia) if id_agencia else obtener_marca(sesion)


def marca_de_usuario(db, usuario) -> Marca:
    """Marca de la agencia a la que pertenece `usuario` (las cuentas de
    plataforma, sin agencia, usan la de la petición)."""
    id_agencia = getattr(usuario, "id_agencia", None)
    return marca_de_agencia(db, id_agencia) if id_agencia else obtener_marca(db)


def marca_plataforma() -> Marca:
    """Marca del producto SaaS para los correos de la plataforma a la agencia."""
    return Marca(
        nombre=NOMBRE_PLATAFORMA,
        eslogan="Software para agencias de viajes",
        logo_url=None,
        url_sitio=os.getenv("FRONTEND_URL", "http://localhost:5173").rstrip("/"),
    )


def contexto_envio(db=None, marca: Marca | None = None) -> contextvars.Context:
    """Copia del contexto actual (agencia incluida) con la marca resuelta YA,
    para armar y enviar un correo fuera de la petición (hilo o tarea)."""
    m = marca or obtener_marca(db)
    token = _marca_ctx.set(m)
    try:
        return contextvars.copy_context()
    finally:
        _marca_ctx.reset(token)


# Pruebas: esperar a que el hilo del correo termine (para revisar el buzón).
ESPERAR_ENVIOS = False


def en_hilo(
    fn: Callable, *args, db=None, marca: Marca | None = None, esperar: bool = False, **kwargs
) -> threading.Thread:
    """Corre `fn` en un hilo con la agencia y la marca de quien llama (un
    threading.Thread solo no hereda el contexto de la petición)."""
    ctx = contexto_envio(db, marca)

    def _correr():
        ctx.run(fn, *args, **kwargs)

    hilo = threading.Thread(target=_correr, daemon=True)
    hilo.start()
    if (esperar or ESPERAR_ENVIOS) and getattr(hilo, "is_alive", lambda: False)():
        hilo.join()
    return hilo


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
