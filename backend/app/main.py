import contextlib
import logging
import os
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core import cache
from app.core.agencia import agencia_actual
from app.core.config import settings
from app.core.cors import VERCEL_PREVIEW_REGEX, get_cors_origins
from app.core.database import get_db
from app.core.error_handlers import global_exception_handler
from app.core.errores_negocio import ErrorNegocio, manejar_error_negocio
from app.middlewares.logging_middleware import log_requests
from app.middlewares.security_middleware import seguridad_middleware

# NOTA: este archivo ya no importa los modelos uno por uno a mano -- ese
# import (Usuario, Cliente, Hotel, Reserva, etc.) era en realidad
# redundante: la linea de arriba (from app.core.database import get_db)
# ya ejecuta app/core/database.py, que a su vez hace
# "from app.models import *" (con su propio noqa documentado ahi) y eso
# ya registra TODAS las tablas/relaciones en SQLAlchemy antes de que este
# modulo siga ejecutandose. Verificado con configure_mappers() tras la
# limpieza de Ruff: los 27 endpoints siguen registrandose sin error.
# Routers
from app.routes.auth_route import router as auth_router
from app.routes.banner_route import router as banner_router
from app.routes.cliente_route import router as cliente_router
from app.routes.comunidad_route import router as comunidad_router
from app.routes.configuracion_route import router as configuracion_router
from app.routes.contacto_route import router as contacto_router
from app.routes.dashboard_route import router as dashboard_router
from app.routes.destino_route import router as destino_router
from app.routes.empresa_route import router as empresa_router
from app.routes.facturacion_route import router as facturacion_router
from app.routes.favorito_route import router as favorito_router
from app.routes.hotel_route import router as hotel_router
from app.routes.iot_route import router as iot_router
from app.routes.medios_route import router as medios_router
from app.routes.mensaje_chat_route import router as mensaje_chat_router
from app.routes.metodo_pago_guardado_route import router as metodo_pago_guardado_router
from app.routes.notificacion_route import router as notificacion_router
from app.routes.pago_pasarela_route import router as pago_pasarela_router
from app.routes.plataforma_route import router as plataforma_router
from app.routes.plataforma_saas_route import router as plataforma_saas_router
from app.routes.pqr_route import router as pqr_router
from app.routes.preferencias_route import router as preferencias_router
from app.routes.promociones_route import router as promociones_router
from app.routes.resena_route import router as resena_route
from app.routes.reserva_route import router as reserva_router
from app.routes.servicio_route import router as servicio_router
from app.routes.sitio_route import router as sitio_router
from app.routes.solicitud_cancelacion_route import router as solicitud_cancelacion_router
from app.routes.suscripcion_route import router as suscripcion_router
from app.routes.tema_route import router as tema_router
from app.routes.usuario_route import permisos_router, roles_router
from app.routes.usuario_route import router as usuario_router
from app.routes.vuelo_route import router as vuelo_router

# ============================================================================
# CONFIGURACIÓN LOGGING
# ============================================================================

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# ============================================================================
# CREACIÓN AUTOMÁTICA DE TABLAS
# ============================================================================

# ELIMINADO (2026-08-26): Base.metadata.create_all(bind=engine) creaba
# directamente en Postgres cualquier tabla que SQLAlchemy detectara como
# "faltante", en paralelo a Alembic. En dev, con uvicorn --reload y el
# volumen bind-mount de ./backend, cualquier edición de un modelo (por
# ejemplo al agregar Favorito) dispara un reload que reimporta este módulo
# ANTES de que la migración de Alembic correspondiente llegue a correr,
# así que create_all() crea la tabla primero por su cuenta. Cuando el
# contenedor se reinicia y entrypoint.sh corre `alembic upgrade head`,
# Alembic todavía cree que esa migración está pendiente e intenta el mismo
# CREATE TABLE, y Postgres responde con "relation ya existe" — justo el
# crash-loop que viste en los logs con la tabla `favoritos`.
# Alembic (backend/alembic/versions/) ya es la única fuente de verdad del
# esquema en este proyecto; create_all() no debería seguir compitiendo con
# él. Si alguna vez hace falta recrear el esquema desde cero en un entorno
# nuevo, usa `alembic upgrade head`, no create_all().

# ============================================================================
# APP
# ============================================================================

# ============================================================================
# TAREAS EN SEGUNDO PLANO: vencimiento de reservas pendientes
# ============================================================================
# Cada 10 minutos cancela las reservas pendientes sin pago que ya vencieron
# (ver app/services/ciclo_pago.py). Además se vencen "perezosamente" antes
# de cotizar, consultar disponibilidad y listar reservas, así que si este
# ciclo no corre (varias réplicas, reinicios) nada queda bloqueado. Se
# apaga con VENCER_RESERVAS_EN_SEGUNDO_PLANO=false (las pruebas lo hacen).
INTERVALO_VENCIMIENTO_SEGUNDOS = 600


async def _ciclo_vencimiento_reservas() -> None:
    import asyncio

    from fastapi.concurrency import run_in_threadpool

    from app.core.database import SessionLocal
    from app.services.ciclo_pago import vencer_reservas_todas_las_agencias

    def _una_pasada() -> None:
        db = SessionLocal()
        try:
            # Multi-agencia: una pasada por agencia, cada una con su contexto.
            vencer_reservas_todas_las_agencias(db)
        finally:
            db.close()

    while True:
        try:
            await run_in_threadpool(_una_pasada)
        except Exception:  # noqa: BLE001 - el ciclo nunca se detiene por un error
            logger.exception("Falló la pasada de vencimiento de reservas")
        await asyncio.sleep(INTERVALO_VENCIMIENTO_SEGUNDOS)


# Proceso periódico de suscripciones SaaS (app/services/suscripciones.py):
# vence pruebas y periodos, gracia, suspensión, avisos por correo y reintento
# de eventos de Stripe Billing. Idempotente: varias réplicas no duplican
# transiciones (cada una revisa el estado) ni correos (hitos guardados).
INTERVALO_SUSCRIPCIONES_SEGUNDOS = 3600


async def _ciclo_suscripciones() -> None:
    import asyncio

    from fastapi.concurrency import run_in_threadpool

    from app.core.database import SessionLocal
    from app.services.suscripciones import procesar_todo

    def _una_pasada() -> None:
        db = SessionLocal()
        try:
            procesar_todo(db)
        finally:
            db.close()

    while True:
        try:
            await run_in_threadpool(_una_pasada)
        except Exception:  # noqa: BLE001 - el ciclo nunca se detiene por un error
            logger.exception("Falló la pasada del proceso de suscripciones")
        await asyncio.sleep(INTERVALO_SUSCRIPCIONES_SEGUNDOS)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    import asyncio

    try:
        from fastapi.concurrency import run_in_threadpool

        from app.services.superadmin_inicial import asegurar_superadmin_inicial

        await run_in_threadpool(asegurar_superadmin_inicial)
    except Exception:  # noqa: BLE001 - el arranque no se cae por esto
        logger.exception("No se pudo crear la cuenta de plataforma inicial")

    tareas = []
    if os.getenv("VENCER_RESERVAS_EN_SEGUNDO_PLANO", "true").strip().lower() not in ("0", "false", "no"):
        tareas.append(asyncio.create_task(_ciclo_vencimiento_reservas()))
    if settings.SUSCRIPCIONES_EN_SEGUNDO_PLANO:
        tareas.append(asyncio.create_task(_ciclo_suscripciones()))
    try:
        yield
    finally:
        for tarea in tareas:
            tarea.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await tarea


app = FastAPI(
    lifespan=lifespan,
    title="API de la agencia de viajes",
    description="API para gestión de hoteles y reservas",
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_url="/openapi.json",
    # Multi-agencia: cada petición resuelve su agencia (cabecera X-Agencia,
    # dominio, subdominio o la agencia 1) antes que cualquier otra
    # dependencia. Ver app/core/agencia.py y docs/MULTI-AGENCIA.md.
    dependencies=[Depends(agencia_actual)],
)

# ============================================================================
# OBSERVABILIDAD: SENTRY (monitoreo de errores)
# ============================================================================
# Sustituye a Prometheus/Grafana como herramienta de monitoreo. Captura en
# tiempo real las excepciones no controladas (y opcionalmente trazas de
# rendimiento) y las reporta al panel de Sentry.
#
# Solo se activa si SENTRY_DSN está definido en el entorno (ver
# app/core/config.py): sin DSN la app arranca igual, sin enviar nada — así
# el desarrollo local y la CI no requieren ni la cuenta ni la clave.
# El integrador de FastAPI registra los handlers para que el global
# exception_handler de abajo siga devolviendo HTTP 500 genérico al cliente.
if settings.SENTRY_DSN:
    import sentry_sdk

    sentry_sdk.init(
        dsn=settings.SENTRY_DSN,
        traces_sample_rate=settings.SENTRY_TRACES_SAMPLE_RATE,
        # Los 4xx (no-autenticado, recurso no encontrado, etc.) no son
        # errores: solo se reportan los 5xx y excepciones no controladas.
        ignore_errors=[],
    )
    logger.info("Sentry inicializado (SENTRY_DSN definido)")
else:
    logger.info("Sentry desactivado (no hay SENTRY_DSN en el entorno)")


@app.get("/health", tags=["Salud"])
def health_check(db: Session = Depends(get_db)):
    """Liveness/readiness check real (consulta la base de datos, no un valor
    fijo) — usado por el HEALTHCHECK del Dockerfile de producción y por
    cualquier balanceador/orquestador que necesite saber si el contenedor
    está listo para recibir tráfico.

    Estados: "ok" (todo arriba), "degradado" (la caché Redis no responde:
    el backend sigue sirviendo, solo sin caché) y "error" (sin base de
    datos: 503)."""
    componentes = {"database": "up", "cache": "up"}
    try:
        db.execute(text("SELECT 1"))
    except Exception as e:
        logger.error(f"Health check falló: {e}")
        componentes["database"] = "down"
    try:
        cache.redis_client.ping()
    except Exception:
        componentes["cache"] = "down"
    if componentes["database"] == "down":
        return JSONResponse(status_code=503, content={"status": "error", **componentes})
    estado = "ok" if componentes["cache"] == "up" else "degradado"
    return {"status": estado, **componentes}


# ============================================================================
# MIDDLEWARES + MANEJADOR DE ERRORES GLOBAL
# ============================================================================
# La lógica de cada uno vive en su propio módulo (app/middlewares/ y
# app/core/error_handlers.py) -- acá solo se registran, en el mismo orden
# en el que se registraban cuando vivían embebidos en este archivo:
# seguridad (rate limiting + headers) -> manejador de errores -> logging.

# Comprime las respuestas JSON grandes (listado de hoteles con habitaciones,
# paquetes, vuelos): de cientos de KB a decenas, mucho más rápido en celular.
app.add_middleware(GZipMiddleware, minimum_size=1000)

app.middleware("http")(seguridad_middleware)
app.exception_handler(Exception)(global_exception_handler)
# Errores de negocio con código (limite_plan, agencia_suspendida, ...): ver
# app/core/errores_negocio.py y docs/API-SAAS.md §0.
app.exception_handler(ErrorNegocio)(manejar_error_negocio)
app.middleware("http")(log_requests)

# ============================================================================
# CORS
# ============================================================================
# Se registra DESPUÉS de los demás middlewares para que sea el más externo:
# así también las respuestas que ellos generan (el 429 del límite de envíos)
# llevan las cabeceras CORS. Antes el navegador las bloqueaba y la página
# solo veía "Failed to fetch" en vez del mensaje de "espera un minuto".

app.add_middleware(
    CORSMiddleware,
    allow_origins=get_cors_origins(),
    allow_origin_regex=VERCEL_PREVIEW_REGEX,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ============================================================================
# ROUTERS
# ============================================================================

app.include_router(auth_router)
app.include_router(hotel_router)
app.include_router(cliente_router)
# Antes que reserva_router: /api/pagos/configuracion y /api/pagos/webhook/stripe
# no deben chocar con /api/pagos/{pago_id}.
app.include_router(pago_pasarela_router)
app.include_router(reserva_router)
app.include_router(preferencias_router)
app.include_router(promociones_router)
app.include_router(contacto_router)
app.include_router(resena_route)
app.include_router(usuario_router)
app.include_router(roles_router)
app.include_router(permisos_router)
app.include_router(destino_router)
app.include_router(servicio_router)
app.include_router(solicitud_cancelacion_router)
app.include_router(favorito_router)
app.include_router(metodo_pago_guardado_router)
app.include_router(configuracion_router)
app.include_router(notificacion_router)
app.include_router(mensaje_chat_router)
app.include_router(empresa_router)
app.include_router(dashboard_router)
app.include_router(banner_router)
app.include_router(tema_router)
app.include_router(sitio_router)
app.include_router(medios_router)
app.include_router(comunidad_router)
app.include_router(vuelo_router)
app.include_router(iot_router)
app.include_router(pqr_router)
app.include_router(facturacion_router)
app.include_router(plataforma_router)
app.include_router(plataforma_saas_router)
app.include_router(suscripcion_router)

# ============================================================================
# ARCHIVOS ESTATICOS (fotos de perfil, etc.)
# ============================================================================

_UPLOADS_DIR = os.path.join(os.path.dirname(__file__), "static", "uploads")
os.makedirs(os.path.join(_UPLOADS_DIR, "perfiles"), exist_ok=True)
os.makedirs(os.path.join(_UPLOADS_DIR, "comprobantes"), exist_ok=True)
# Capturas de pantalla adjuntas al chat admin<->cliente (mensaje_chat_route.py)
# -- guardar_imagen() ya crea este directorio sola si falta, pero se
# precrea aca igual que "perfiles"/"comprobantes" arriba, mismo criterio
# defensivo.
os.makedirs(os.path.join(_UPLOADS_DIR, "chat"), exist_ok=True)


@app.middleware("http")
async def bloquear_archivos_privados(request, call_next):
    """Los comprobantes de pago son documentos privados: ya no se sirven
    desde la carpeta pública /uploads (cualquiera con el enlace podía
    abrirlos). Se descargan con sesión en GET /api/pagos/{id}/comprobante."""
    if request.url.path.startswith(("/uploads/comprobantes", "/uploads/chat-privado")):
        return JSONResponse(status_code=404, content={"detail": "No encontrado"})
    return await call_next(request)


app.mount("/uploads", StaticFiles(directory=_UPLOADS_DIR), name="uploads")

# ============================================================================
# ENDPOINTS
# ============================================================================


@app.get("/")
def root():
    return {"message": "API de la agencia funcionando"}
