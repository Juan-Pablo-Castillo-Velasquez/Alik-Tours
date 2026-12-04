"""Aislamiento multi-agencia (multi-tenant) en un solo lugar.

Cómo funciona (ver docs/MULTI-AGENCIA.md):

1. Cada petición resuelve su agencia con la dependencia global
   `agencia_actual` (cabecera X-Agencia, dominio propio, subdominio o la
   agencia 1 por defecto) y la guarda en un ContextVar.
2. Un evento de SQLAlchemy (`do_orm_execute`) agrega a TODA consulta ORM
   (select, update y delete masivos) el criterio `id_agencia = <agencia>` en
   cada tabla que use los mixins `DeAgencia`/`DeAgenciaOCompartido`, incluidos
   los joins y alias. Las rutas y servicios no tienen que acordarse de filtrar.
3. Otro evento (`before_flush`) pone la agencia actual a toda fila nueva que
   no la traiga, y rechaza filas nuevas de OTRA agencia.
4. Sin agencia en el contexto (pruebas unitarias, scripts, tareas en segundo
   plano que aún no fijaron agencia) no se filtra nada y lo nuevo queda en la
   agencia por defecto. Los procesos en segundo plano deben usar
   `usar_agencia(id)` por cada agencia que procesan.

Las consultas de texto (`text("SELECT ...")`) NO pasan por el filtro: deben
usar `id_agencia_sql()` a mano (ver reserva_detail_repository.py).
"""

from __future__ import annotations

import logging
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar

from fastapi import Depends, Header, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from sqlalchemy import event, or_
from sqlalchemy.orm import Session, with_loader_criteria

from app.core.config import settings
from app.core.database import get_db
from app.core.errores_negocio import ErrorNegocio
from app.models.agencia_model import AGENCIA_POR_DEFECTO, Agencia, DeAgencia, DeAgenciaOCompartido

logger = logging.getLogger(__name__)

_agencia_ctx: ContextVar[int | None] = ContextVar("id_agencia_actual", default=None)

# Opción de ejecución para saltarse el filtro en UNA consulta concreta
# (plataforma, webhooks que aún no saben de qué agencia es el pago, login de
# superadmin): query.execution_options(**TODAS_LAS_AGENCIAS).
TODAS_LAS_AGENCIAS = {"todas_las_agencias": True}

# Rutas que funcionan aunque la agencia resuelta esté suspendida o cancelada
# (docs/API-SAAS.md §2.1): la agencia puede entrar, ver su suscripción y
# pagar, y los pagos de viajeros ya iniciados nunca se pierden.
_RUTAS_SIN_BLOQUEO = (
    "/health",
    "/api/plataforma",
    "/api/mi-suscripcion",
    "/api/planes",
    "/api/agencia/funciones",
    "/api/pagos/webhook/",
    "/auth/verify-email",
)
_RUTAS_EXACTAS_SIN_BLOQUEO = frozenset({"/auth/login", "/api/usuarios/me"})
MENSAJE_CANCELADA = (
    "La suscripción de esta agencia está cancelada. Su administrador puede reactivarla desde Mi suscripción."
)

MENSAJE_SUSPENDIDA = "Esta agencia está suspendida. Contacta al soporte de la plataforma para reactivarla."
MENSAJE_OTRA_AGENCIA = "Tu sesión pertenece a otra agencia. Inicia sesión en esta agencia."


# ─── Contexto ─────────────────────────────────────────────────────────────


def id_agencia_actual() -> int | None:
    """Agencia de la petición o proceso en curso (None: sin contexto)."""
    return _agencia_ctx.get()


def id_agencia_sql() -> int:
    """Agencia para parámetros de consultas de texto: la actual o, sin
    contexto, la agencia por defecto."""
    actual = _agencia_ctx.get()
    return AGENCIA_POR_DEFECTO if actual is None else actual


def fijar_agencia(id_agencia: int | None):
    """Fija la agencia del contexto actual y devuelve el token para
    restaurarla (ContextVar.reset)."""
    return _agencia_ctx.set(id_agencia)


@contextmanager
def usar_agencia(id_agencia: int | None) -> Iterator[None]:
    """Ejecuta un bloque como si fuera una petición de `id_agencia`."""
    token = _agencia_ctx.set(id_agencia)
    try:
        yield
    finally:
        _agencia_ctx.reset(token)


def prefijo_cache() -> str:
    """Prefijo de las claves de caché: cada agencia tiene su propio espacio
    (sin esto, la agencia B leería el listado de hoteles cacheado de A)."""
    return f"ag{id_agencia_sql()}:"


# ─── Filtro central y asignación automática ──────────────────────────────


@event.listens_for(Session, "do_orm_execute")
def _filtrar_por_agencia(estado) -> None:
    if not (estado.is_select or estado.is_update or estado.is_delete):
        return
    # Refrescar columnas de un objeto ya cargado o cargar sus relaciones no
    # necesita filtro: el objeto ya pasó por él (y filtrar aquí rompería
    # objetos cargados a propósito sin filtro, p. ej. en la plataforma).
    if estado.is_column_load or estado.is_relationship_load:
        return
    if estado.execution_options.get("todas_las_agencias"):
        return
    agencia = _agencia_ctx.get()
    if agencia is None:
        return
    estado.statement = estado.statement.options(
        with_loader_criteria(
            DeAgencia,
            lambda cls: cls.id_agencia == agencia,
            include_aliases=True,
        ),
        with_loader_criteria(
            DeAgenciaOCompartido,
            lambda cls: or_(cls.id_agencia == agencia, cls.id_agencia.is_(None)),
            include_aliases=True,
        ),
    )


@event.listens_for(Session, "before_flush")
def _asignar_agencia(session, _flush_context, _instancias) -> None:
    agencia = _agencia_ctx.get()
    for obj in session.new:
        if not isinstance(obj, DeAgencia | DeAgenciaOCompartido):
            continue
        if getattr(obj, "_sin_agencia", False):
            # Cuentas de plataforma (superadmin): sin agencia a propósito.
            continue
        if obj.id_agencia is None:
            if agencia is not None:
                obj.id_agencia = agencia
            elif obj.__agencia_por_defecto__:
                obj.id_agencia = AGENCIA_POR_DEFECTO
        elif agencia is not None and obj.id_agencia != agencia:
            # Nadie debería crear filas de otra agencia desde una petición:
            # si pasa, es un error de programación, no un dato del usuario.
            raise PermissionError(
                f"Intento de crear {type(obj).__name__} de la agencia {obj.id_agencia} "
                f"desde una petición de la agencia {agencia}"
            )


# ─── Resolución de la agencia de cada petición ───────────────────────────


def _host_sin_puerto(host: str | None) -> str:
    if not host:
        return ""
    host = host.strip().lower()
    if host.startswith("["):  # IPv6 literal
        return host.split("]")[0] + "]"
    return host.split(":")[0].rstrip(".")


def _buscar(db: Session, **filtro) -> Agencia | None:
    return db.query(Agencia).filter_by(**filtro).first()


def resolver_agencia(db: Session, slug_cabecera: str | None, host: str | None) -> Agencia | None:
    """Agencia de una petición, en este orden:
    (a) cabecera X-Agencia con el slug;
    (b) dominio personalizado igual al Host;
    (c) subdominio <slug>.<DOMINIO_BASE> si DOMINIO_BASE está configurado;
    (d) la agencia por defecto (1).
    Lanza 404 si la cabecera o el subdominio nombran una agencia que no
    existe. Devuelve None solo si ni siquiera existe la agencia 1 (base de
    datos vacía, p. ej. pruebas unitarias)."""
    if slug_cabecera is not None and slug_cabecera.strip():
        slug = slug_cabecera.strip().lower()
        agencia = _buscar(db, slug=slug)
        if agencia is None:
            raise HTTPException(status_code=404, detail=f"La agencia '{slug}' no existe.")
        return agencia

    nombre_host = _host_sin_puerto(host)
    if nombre_host and nombre_host not in ("localhost", "127.0.0.1", "testserver"):
        agencia = _buscar(db, dominio_personalizado=nombre_host)
        if agencia is not None:
            return agencia
        dominio_base = (settings.DOMINIO_BASE or "").strip().lower().lstrip(".")
        if dominio_base and nombre_host.endswith("." + dominio_base):
            subdominio = nombre_host[: -len(dominio_base) - 1]
            if subdominio and "." not in subdominio and subdominio != "www":
                agencia = _buscar(db, slug=subdominio)
                if agencia is None:
                    raise HTTPException(status_code=404, detail=f"La agencia '{subdominio}' no existe.")
                return agencia

    return db.get(Agencia, AGENCIA_POR_DEFECTO)


async def agencia_actual(
    request: Request,
    x_agencia: str | None = Header(None, alias="X-Agencia"),
    db: Session = Depends(get_db),
) -> Agencia | None:
    """Dependencia global (registrada en app/main.py): resuelve la agencia
    de la petición y la deja en el contexto para el filtro central.

    Es `async` a propósito: un ContextVar fijado en una dependencia síncrona
    se queda en el hilo donde corrió; fijado aquí, en el hilo del event loop,
    lo heredan las dependencias y rutas síncronas que vienen después."""
    agencia = await run_in_threadpool(resolver_agencia, db, x_agencia, request.headers.get("host"))
    id_agencia = agencia.id_agencia if agencia is not None else AGENCIA_POR_DEFECTO
    _agencia_ctx.set(id_agencia)
    request.state.id_agencia = id_agencia
    ruta = request.url.path
    if (
        agencia is not None
        and agencia.estado == "suspendida"
        and not ruta.startswith(_RUTAS_SIN_BLOQUEO)
        and ruta not in _RUTAS_EXACTAS_SIN_BLOQUEO
    ):
        cancelada = await run_in_threadpool(_suscripcion_cancelada, db, agencia.id_agencia)
        if cancelada:
            raise ErrorNegocio(403, "agencia_cancelada", MENSAJE_CANCELADA)
        raise ErrorNegocio(403, "agencia_suspendida", MENSAJE_SUSPENDIDA)
    await _validar_sesion_de_soporte(request, db, id_agencia)
    return agencia


def _suscripcion_cancelada(db: Session, id_agencia: int) -> bool:
    from app.models.suscripcion_model import Suscripcion

    sus = (
        db.query(Suscripcion.estado)
        .execution_options(**TODAS_LAS_AGENCIAS)
        .filter(Suscripcion.id_agencia == id_agencia)
        .first()
    )
    return sus is not None and sus[0] == "cancelada"


async def _validar_sesion_de_soporte(request: Request, db: Session, id_agencia: int) -> None:
    """Token de "entrar como soporte" (claim `soporte`): solo en su agencia,
    vigente, y en solo lectura salvo que se haya habilitado la escritura
    (app/services/soporte.py). La consola /api/plataforma lo rechaza aparte."""
    autorizacion = request.headers.get("authorization", "")
    if not autorizacion.lower().startswith("bearer ") or request.url.path.startswith("/api/plataforma"):
        return
    from app.core.security import decode_access_token

    payload = decode_access_token(autorizacion[7:].strip())
    if not payload or not payload.get("soporte"):
        return
    from app.middlewares.security_middleware import ip_cliente
    from app.services import soporte

    await run_in_threadpool(
        soporte.validar_peticion,
        db,
        payload,
        request.method,
        request.url.path,
        id_agencia,
        ip_cliente(request),
        request.headers.get("user-agent"),
    )


def usuario_pertenece_a_agencia(id_agencia_usuario: int | None, roles) -> bool:
    """¿Puede esta cuenta actuar en la agencia de la petición? Sí si es de
    esa agencia, si es superadmin (plataforma) o si no hay agencia en el
    contexto (procesos internos)."""
    if "superadmin" in set(roles or ()):
        return True
    actual = _agencia_ctx.get()
    if actual is None:
        return True
    usuario = AGENCIA_POR_DEFECTO if id_agencia_usuario is None else id_agencia_usuario
    return usuario == actual
