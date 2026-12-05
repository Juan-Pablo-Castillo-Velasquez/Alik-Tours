import asyncio
import contextlib
import logging
import os
import threading  # noqa: F401 - las pruebas sustituyen threading.Thread (ver marca.en_hilo)
import uuid
from datetime import date
from types import SimpleNamespace

from fastapi import APIRouter, Depends, File, Header, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse, Response
from sqlalchemy import text
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core import image_storage
from app.core.agencia import id_agencia_sql
from app.core.cache import delete_pattern, get_cached, set_cached
from app.core.database import get_db
from app.core.deps import exigir_propietario_o_admin, get_current_usuario, get_usuario_verificado, usuario_es_staff
from app.core.exceptions import (
    BaseAPIException,
    CapacidadInsuficienteError,
    HabitacionNoDisponibleError,
    HabitacionNoEncontradaError,
    NotFoundError,
    PaqueteDependencyError,
    PaqueteNoEncontradoError,
    ReservaDependencyError,
)
from app.core.file_validation import validar_y_leer_archivo
from app.core.image_storage import borrar_imagen, guardar_imagen
from app.core.mail import send_reservation_confirmation
from app.core.security import require_admin, require_empleado
from app.models.hotel_model import Hotel, HotelCaracteristica
from app.models.metodo_pago_guardado_model import MetodoPagoGuardado
from app.models.reserva_model import (
    HistorialReserva,
    MetodoPago,
    Pago,
    Paquete,
    PaqueteHotel,
    PaqueteServicio,
    Reserva,
    ReservaConcepto,
)
from app.models.servicio_model import Servicio
from app.models.user_model import Usuario
from app.models.vuelo_model import PaqueteVuelo
from app.repositories.reserva_repository import (
    MetodoPagoRepository,
    PagoRepository,
    PaqueteRepository,
    ReservaRepository,
)
from app.schemas.hotel_schema import ImagenGaleriaResponse
from app.schemas.reserva_detail import (
    ActividadRecienteItem,
    NotaInternaCreate,
    ReservaHabitacionDetail,
    ReservaHistorialDetail,
    ReservaServicioDetail,
)
from app.schemas.reserva_schema import (
    CotizacionResponse,
    CotizacionVueloInput,
    MetodoPagoCreate,
    MetodoPagoResponse,
    NotasInternasUpdate,
    PagarRequest,
    PagarResponse,
    PagoCreate,
    PagoResponse,
    PagoUpdate,
    PaqueteCreate,
    PaqueteDetalleResponse,
    PaqueteHotelDetalle,
    PaqueteResponse,
    PaqueteServicioDetalle,
    PaqueteUpdate,
    ReservaCreate,
    ReservaDetailAdminResponse,
    ReservaPanelResponse,
    ReservaResponse,
    ReservasPaginaResponse,
    ReservaUpdate,
    SalidaResponse,
    SeleccionProducto,
)
from app.schemas.vuelo_schema import OfertaVueloResponse
from app.services import ciclo_pago, limites
from app.services import marca as marca_svc
from app.services.ciclo_pago import ErrorCobro
from app.services.cotizacion_service import cotizar, cupos_usados_salida, sillas_usadas
from app.services.marca import obtener_marca
from app.services.notificacion_service import crear_notificacion
from app.services.pago_estado_service import TransicionPagoInvalida, cambiar_estado_pago
from app.services.pasarelas import SimuladaPasarela, pagos_simulados_instantaneos
from app.services.reserva_detail_service import ReservaDetailService

router = APIRouter(prefix="/api", tags=["Reservas, Paquetes y Pagos"])

logger = logging.getLogger(__name__)

PAQUETES_CACHE_PATTERN = "paquetes:*"  # listados y fichas (paquetes:detalle:*)

# Imágenes de paquete (portada + galería) -- mismo patrón que hotel_route.py,
# con carpetas propias para no mezclarlas con las de hoteles en Cloudinary/disco.
PAQUETE_IMAGEN_TIPOS_PERMITIDOS = {"image/jpeg", "image/jpg", "image/png", "image/webp"}
PAQUETE_IMAGEN_TAMANO_MAXIMO_BYTES = 5 * 1024 * 1024  # 5MB
PAQUETE_IMAGEN_PUBLIC_PREFIX = "/uploads/paquetes"
PAQUETE_GALERIA_PUBLIC_PREFIX = "/uploads/paquetes-galeria"
RESERVAS_CACHE_PATTERN = "reservas:list:*"
PAGOS_CACHE_PATTERN = "pagos:list:*"


def _invalidar_reservas() -> None:
    """Una reserva nueva o un cambio de estado cambia la tabla de reservas
    y los cupos que muestran las fichas de paquetes y las ofertas aéreas."""
    delete_pattern(RESERVAS_CACHE_PATTERN)
    delete_pattern("paquetes:detalle:*")
    delete_pattern("vuelos:*")


# Los métodos de pago casi nunca cambian (se crean una vez al configurar el
# sistema), así que van con TTL largo y una sola clave fija en vez de
# parametrizada — no hay skip/limit en este endpoint.
METODOS_PAGO_CACHE_KEY = "metodos_pago:list"

# Comprobantes externos de pago (voucher de transferencia/efectivo que el
# cliente envía por fuera de la plataforma) — mismo patrón que la foto de
# perfil en usuario_route.py, pero admitiendo también PDF.
COMPROBANTES_UPLOAD_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "static", "uploads", "comprobantes")
COMPROBANTES_PUBLIC_PREFIX = "/uploads/comprobantes"
COMPROBANTES_TIPOS_PERMITIDOS = {"image/jpeg", "image/jpg", "image/png", "image/webp", "application/pdf"}
COMPROBANTES_TAMANO_MAXIMO_BYTES = 5 * 1024 * 1024  # 5MB


def _borrar_comprobante_si_existe(comprobante_url: str | None) -> None:
    if not comprobante_url:
        return
    if image_storage.es_privado_cloudinary(comprobante_url):
        image_storage.borrar_archivo_privado(comprobante_url)
        return
    filename = os.path.basename(comprobante_url)
    ruta = os.path.join(COMPROBANTES_UPLOAD_DIR, filename)
    if os.path.isfile(ruta):
        with contextlib.suppress(OSError):
            os.remove(ruta)


def _enviar_confirmacion_reserva_en_hilo(
    email: str | None,
    reserva_id: int,
    hotel_name: str | None,
    check_in: str,
    check_out: str,
    total_price: float,
    guest_name: str,
    marca_reserva: marca_svc.Marca | None = None,
) -> None:
    """
    Envia el correo de confirmacion de reserva (Fase 2 del plan de mejora:
    la "confirmacion por correo" que Checkout.tsx ya promete al cliente
    -linea 561-563- no tenia ninguna infraestructura de envio real detras;
    send_reservation_confirmation ya existia en app/core/mail.py pero solo
    se usaba en app/core/examples.py, que no es una ruta activa.

    Se extraen los valores planos ANTES de llamar a esta funcion (nunca se
    pasa el objeto Reserva ni la sesion de BD a otro hilo: la sesion puede
    cerrarse en cuanto este endpoint responda, y un lazy-load de
    reserva.cliente desde otro hilo en ese momento fallaria). Corre en un
    hilo aparte, best-effort: si el envio falla, solo queda en el log —
    nunca debe romper la respuesta de un pago que ya se aplico y confirmo
    en la base de datos.
    """
    if not email:
        return

    def _run() -> None:
        try:
            asyncio.run(
                send_reservation_confirmation(
                    email=email,
                    reservation_id=reserva_id,
                    hotel_name=hotel_name or obtener_marca().nombre,
                    check_in=check_in,
                    check_out=check_out,
                    total_price=total_price,
                    guest_name=guest_name,
                )
            )
        except Exception as e:
            logger.error(f"No se pudo enviar el correo de confirmacion de la reserva #{reserva_id}: {e}")

    # Con la marca y la agencia de la reserva (también desde el webhook de
    # pagos, que no es una petición de esa agencia).
    marca_svc.en_hilo(_run, marca=marca_reserva)


def _notificar_confirmacion(reserva) -> None:
    """Correo de confirmación de la reserva (en hilo aparte, best-effort)."""
    cliente = reserva.cliente
    _enviar_confirmacion_reserva_en_hilo(
        email=cliente.correo if cliente else None,
        reserva_id=reserva.id_reserva,
        hotel_name=reserva.hotel_nombre,
        check_in=str(reserva.fecha_inicio) if reserva.fecha_inicio else "",
        check_out=str(reserva.fecha_fin) if reserva.fecha_fin else "",
        total_price=reserva.precio_total,
        guest_name=f"{cliente.nombre} {cliente.apellido}".strip() if cliente else "Cliente",
        marca_reserva=marca_svc.marca_de_objeto(reserva),
    )


# ===================== PAQUETES CRUD =====================


@router.get("/paquetes", response_model=list[PaqueteResponse])
def get_paquetes(
    skip: int = Query(0, ge=0),
    limit: int = Query(10, ge=1, le=300),
    incluir_inactivos: bool = Query(False, description="Solo para el panel de admin: incluye paquetes desactivados"),
    db: Session = Depends(get_db),
):
    """Obtiene lista de paquetes activos (o todos, si incluir_inactivos=true).
    Cacheada 2 min — invalidada en cualquier alta/edición/baja de paquete."""
    cache_key = f"paquetes:list:{skip}:{limit}:{incluir_inactivos}"
    cached = get_cached(cache_key)
    if cached is not None:
        return cached

    paquetes = PaqueteRepository.get_all(db, skip, limit, incluir_inactivos)
    data = [PaqueteResponse.model_validate(p).model_dump(mode="json") for p in paquetes]
    set_cached(cache_key, data, ttl_seconds=120)
    return data


@router.get("/paquetes/populares")
def get_paquetes_populares(limit: int = 6, db: Session = Depends(get_db)):
    # Vista SQL: no pasa por el filtro central de agencia, se filtra a mano.
    result = db.execute(
        text("SELECT * FROM vista_paquetes_populares WHERE id_agencia = :ag LIMIT :limit"),
        {"limit": limit, "ag": id_agencia_sql()},
    ).fetchall()
    return [dict(r._mapping) for r in result]


@router.get("/paquetes/{paquete_id}", response_model=PaqueteResponse)
def get_paquete(paquete_id: int, db: Session = Depends(get_db)):
    """Obtiene detalles de un paquete"""
    paquete = PaqueteRepository.get_by_id(db, paquete_id)
    if not paquete:
        raise HTTPException(status_code=404, detail="Paquete no encontrado")
    return paquete


@router.get("/paquetes/{paquete_id}/detalle", response_model=PaqueteDetalleResponse)
def get_paquete_detalle(paquete_id: int, db: Session = Depends(get_db)):
    """
    Igual que GET /paquetes/{id} pero enriquecido con los destinos, hoteles
    (con sus características reales) y servicios incluidos del paquete —
    usado por la página de detalle del frontend, que antes mostraba datos
    de ejemplo hardcodeados (vuelos, horarios y hoteles inventados) desde
    data/packages.ts en vez de la información real de la base de datos.
    """
    # Cacheado 60 s (los cupos que muestra son informativos: al reservar
    # se vuelven a validar contra la base de datos). Se invalida con
    # PAQUETES_CACHE_PATTERN cuando el admin cambia el paquete.
    cache_key = f"paquetes:detalle:{paquete_id}"
    cached = get_cached(cache_key)
    if cached is not None:
        return cached

    paquete = (
        db.query(Paquete)
        .options(
            joinedload(Paquete.paquete_servicios).joinedload(PaqueteServicio.servicio).joinedload(Servicio.categoria),
            joinedload(Paquete.paquete_servicios).joinedload(PaqueteServicio.servicio).joinedload(Servicio.destino),
            joinedload(Paquete.paquete_hotel)
            .joinedload(PaqueteHotel.hotel)
            .joinedload(Hotel.hotel_caracteristicas)
            .joinedload(HotelCaracteristica.caracteristica),
            # Colecciones de la ficha en consultas aparte (selectinload) en
            # vez de una consulta perezosa por cada una.
            selectinload(Paquete.imagenes),
            selectinload(Paquete.itinerario),
            selectinload(Paquete.inclusiones),
            selectinload(Paquete.salidas),
            selectinload(Paquete.paquete_vuelos).joinedload(PaqueteVuelo.oferta),
        )
        .filter(Paquete.id_paquete == paquete_id)
        .first()
    )
    if not paquete:
        raise HTTPException(status_code=404, detail="Paquete no encontrado")

    destinos = sorted(
        {ps.servicio.destino.nombre_destino for ps in paquete.paquete_servicios if ps.servicio and ps.servicio.destino}
    )

    hoteles = [
        PaqueteHotelDetalle(
            id_hotel=ph.hotel.id_hotel,
            nombre_hotel=ph.hotel.nombre_hotel,
            ciudad=ph.hotel.ciudad,
            pais=ph.hotel.pais,
            calificacion=ph.hotel.calificacion,
            noches_incluidas=ph.noches_incluidas,
            imagen_url=ph.hotel.imagen_url,
            caracteristicas=sorted(
                {
                    hc.caracteristica.nombre_caracteristica
                    for hc in ph.hotel.hotel_caracteristicas
                    if hc.disponible and hc.caracteristica
                }
            ),
        )
        for ph in paquete.paquete_hotel
        if ph.hotel
    ]

    servicios = [
        PaqueteServicioDetalle(
            id_servicio=ps.id_servicio,
            nombre_servicio=ps.servicio.nombre_servicio,
            categoria=ps.servicio.categoria.nombre_categoria if ps.servicio.categoria else None,
            descripcion=ps.servicio.descripcion,
            dia_actividad=ps.dia_actividad,
            incluido=ps.incluido if ps.incluido is not None else True,
            capacidad_maxima=ps.servicio.capacidad_maxima,
            precio_por_persona=float(ps.servicio.precio_base) if ps.incluido is False else None,
        )
        for ps in paquete.paquete_servicios
        if ps.servicio
    ]

    imagenes = [
        ImagenGaleriaResponse(id_imagen=img.id_imagen, url=img.url, orden=img.orden) for img in paquete.imagenes
    ]

    hoy = date.today()
    salidas = []
    for s in paquete.salidas:
        usados = cupos_usados_salida(db, s.id_salida)
        salida = SalidaResponse.model_validate(s)
        salida.cupos_usados = usados
        salida.cupos_disponibles = None if s.cupos is None else max(s.cupos - usados, 0)
        salidas.append(salida)
    vuelos = []
    for pv in paquete.paquete_vuelos:
        o = pv.oferta
        if not o or o.estado in ("borrador", "finalizada") or o.fecha_salida < hoy:
            continue
        datos = OfertaVueloResponse.model_validate(o)
        usadas = sillas_usadas(db, o.id_oferta)
        datos.cupos_usados = usadas
        datos.cupos_disponibles = None if o.cupos is None else max(o.cupos - usadas, 0)
        vuelos.append(datos)

    base = PaqueteResponse.model_validate(paquete).model_dump()
    data = PaqueteDetalleResponse(
        **base,
        destinos=destinos,
        hoteles=hoteles,
        servicios=servicios,
        imagenes=imagenes,
        itinerario=paquete.itinerario,
        inclusiones=paquete.inclusiones,
        salidas=salidas,
        vuelos=vuelos,
    ).model_dump(mode="json")
    set_cached(cache_key, data, ttl_seconds=60)
    return data


@router.post("/paquetes", response_model=PaqueteResponse, status_code=201)
def create_paquete(paquete: PaqueteCreate, db: Session = Depends(get_db), admin_id: int = Depends(require_admin)):
    """Crea un nuevo paquete turístico, opcionalmente vinculado a hotel(es)
    reales (paquete_hotel — ver PaqueteRepository._sync_hoteles)."""
    limites.exigir_limite(db, "max_productos")
    try:
        nuevo = PaqueteRepository.create(db, paquete.model_dump())
    except BaseAPIException as e:
        db.rollback()
        raise HTTPException(status_code=e.status_code, detail=e.detail) from e
    delete_pattern(PAQUETES_CACHE_PATTERN)
    return nuevo


@router.put("/paquetes/{paquete_id}", response_model=PaqueteResponse)
def update_paquete(
    paquete_id: int, paquete: PaqueteUpdate, db: Session = Depends(get_db), admin_id: int = Depends(require_admin)
):
    """Actualiza un paquete existente"""
    db_paquete = PaqueteRepository.get_by_id(db, paquete_id)
    if not db_paquete:
        raise HTTPException(status_code=404, detail="Paquete no encontrado")
    try:
        actualizado = PaqueteRepository.update(db, paquete_id, paquete.model_dump(exclude_unset=True))
    except BaseAPIException as e:
        db.rollback()
        raise HTTPException(status_code=e.status_code, detail=e.detail) from e
    delete_pattern(PAQUETES_CACHE_PATTERN)
    return actualizado


@router.delete("/paquetes/{paquete_id}")
def delete_paquete(paquete_id: int, db: Session = Depends(get_db), admin_id: int = Depends(require_admin)):
    """Desactiva un paquete"""
    try:
        PaqueteRepository.delete(db, paquete_id)
        delete_pattern(PAQUETES_CACHE_PATTERN)
        return {"message": "Paquete desactivado exitosamente"}
    except NotFoundError as e:
        raise HTTPException(status_code=404, detail=e.detail) from e
    except PaqueteDependencyError as e:
        raise HTTPException(status_code=409, detail=e.detail) from e
    except Exception as e:
        logger.error(f"Error inesperado: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Error interno del servidor") from e


@router.get("/paquetes/{paquete_id}/similares", response_model=list[PaqueteResponse])
def get_paquetes_similares(
    paquete_id: int,
    limit: int = Query(6, ge=1, le=12),
    db: Session = Depends(get_db),
):
    """Paquetes con destino real parecido (mismo ciudad de algún hotel
    vinculado) para la sección "también te puede interesar" -- ver
    PaqueteRepository.get_similares. Vacío (nunca 404) si el paquete no
    tiene ningún hotel vinculado todavía."""
    return PaqueteRepository.get_similares(db, paquete_id, limit)


@router.post("/paquetes/{paquete_id}/imagen", response_model=PaqueteResponse)
async def subir_imagen_paquete(
    paquete_id: int,
    imagen: UploadFile = File(...),
    db: Session = Depends(get_db),
    admin_id: int = Depends(require_admin),
):
    """Sube/reemplaza la portada del paquete (Paquete.imagen_url) -- antes
    Paquete no tenía ningún campo de imagen propio, ver reserva_model.py.
    Mismo almacenamiento (Cloudinary si está configurado, disco local si
    no) y misma validación que subir_imagen_hotel en hotel_route.py."""
    paquete = PaqueteRepository.get_by_id(db, paquete_id)
    if not paquete:
        raise HTTPException(status_code=404, detail="Paquete no encontrado")

    contenido, extension = await validar_y_leer_archivo(
        imagen,
        tipos_permitidos=PAQUETE_IMAGEN_TIPOS_PERMITIDOS,
        mensaje_tipo="Formato de imagen no soportado. Usa JPG, PNG o WEBP.",
        tamano_maximo_bytes=PAQUETE_IMAGEN_TAMANO_MAXIMO_BYTES,
    )
    nueva_url = guardar_imagen(
        contenido, extension, carpeta="paquetes", public_path_prefix=PAQUETE_IMAGEN_PUBLIC_PREFIX
    )
    # Primero se guarda la foto nueva, y solo si eso funciona se borra la
    # anterior -- mismo orden que subir_imagen_hotel.
    borrar_imagen(paquete.imagen_url, carpeta="paquetes", public_path_prefix=PAQUETE_IMAGEN_PUBLIC_PREFIX)
    actualizado = PaqueteRepository.set_imagen_portada(db, paquete_id, nueva_url)
    delete_pattern(PAQUETES_CACHE_PATTERN)
    return actualizado


@router.post("/paquetes/{paquete_id}/galeria", response_model=ImagenGaleriaResponse, status_code=201)
async def subir_foto_galeria_paquete(
    paquete_id: int,
    imagen: UploadFile = File(...),
    db: Session = Depends(get_db),
    admin_id: int = Depends(require_admin),
):
    """Agrega una foto a la galería del paquete (distinta de la portada, ver
    subir_imagen_paquete arriba) -- ver ImagenPaquete en reserva_model.py."""
    paquete = PaqueteRepository.get_by_id(db, paquete_id)
    if not paquete:
        raise HTTPException(status_code=404, detail="Paquete no encontrado")

    contenido, extension = await validar_y_leer_archivo(
        imagen,
        tipos_permitidos=PAQUETE_IMAGEN_TIPOS_PERMITIDOS,
        mensaje_tipo="Formato de imagen no soportado. Usa JPG, PNG o WEBP.",
        tamano_maximo_bytes=PAQUETE_IMAGEN_TAMANO_MAXIMO_BYTES,
    )
    url = guardar_imagen(
        contenido, extension, carpeta="paquetes-galeria", public_path_prefix=PAQUETE_GALERIA_PUBLIC_PREFIX
    )
    nueva = PaqueteRepository.add_imagen_galeria(db, paquete_id, url)
    delete_pattern(PAQUETES_CACHE_PATTERN)
    return nueva


@router.delete("/paquetes/{paquete_id}/galeria/{id_imagen}")
def borrar_foto_galeria_paquete(
    paquete_id: int,
    id_imagen: int,
    db: Session = Depends(get_db),
    admin_id: int = Depends(require_admin),
):
    """Elimina una foto de la galería del paquete (y su archivo real)."""
    imagen = PaqueteRepository.get_imagen_galeria(db, paquete_id, id_imagen)
    if not imagen:
        raise HTTPException(status_code=404, detail="Imagen no encontrada")
    borrar_imagen(imagen.url, carpeta="paquetes-galeria", public_path_prefix=PAQUETE_GALERIA_PUBLIC_PREFIX)
    PaqueteRepository.delete_imagen_galeria(db, imagen)
    delete_pattern(PAQUETES_CACHE_PATTERN)
    return {"message": "Imagen eliminada de la galería"}


# ===================== RESERVAS CRUD =====================


@router.get("/reservas/reglas")
def reglas_reserva(db: Session = Depends(get_db)):
    """Reglas públicas para armar los calendarios del sitio: hasta qué
    fecha se puede empezar un viaje reservado en línea."""
    from app.services.reglas_reserva import anticipacion_max_dias, describir_plazo, fecha_maxima_inicio

    dias = anticipacion_max_dias(db)
    return {
        "anticipacion_max_dias": dias,
        "plazo": describir_plazo(dias),
        "fecha_maxima_inicio": fecha_maxima_inicio(db).isoformat(),
    }


@router.get("/reservas", response_model=list[ReservaResponse])
def get_reservas(
    skip: int = Query(0, ge=0),
    limit: int = Query(10, ge=1, le=100),
    db: Session = Depends(get_db),
    admin_id: int = Depends(require_empleado),
):
    """Obtiene lista de reservas. Cacheada solo 60s (más corto que
    hoteles/paquetes/clientes) porque una reserva cambia por muchos caminos
    distintos — crear/editar/eliminar, pagar, confirmar un pago, y aprobar
    una solicitud de cancelación (ver los `delete_pattern` en cada uno más
    abajo y en solicitud_cancelacion_route.py) — un TTL corto acota el
    impacto de cualquier camino de escritura que se nos escape."""
    ciclo_pago.vencer_reservas_seguro(db)
    cache_key = f"reservas:list:{skip}:{limit}"
    cached = get_cached(cache_key)
    if cached is not None:
        return cached

    reservas = ReservaRepository.get_all(db, skip, limit)
    data = [ReservaResponse.model_validate(r).model_dump(mode="json") for r in reservas]
    set_cached(cache_key, data, ttl_seconds=60)
    return data


@router.get("/reservas/buscar", response_model=ReservasPaginaResponse)
def buscar_reservas(
    q: str | None = Query(
        None, max_length=100, description="Código, cliente, documento, correo, paquete, hotel o destino"
    ),
    estado: str | None = Query(None, pattern="^(pendiente|confirmada|cancelada|finalizada)$"),
    estado_pago: str | None = Query(None, pattern="^(pendiente|procesando|pagado|rechazado|cancelado)$"),
    canal: str | None = Query(None, pattern="^(web|empleado|telefono)$"),
    tipo_producto: str | None = Query(None, pattern="^(hotel|paquete|vuelo)$"),
    id_empleado: int | None = Query(None, ge=1),
    sin_asesor: bool = False,
    id_cliente: int | None = Query(None, ge=1),
    fecha_desde: date | None = None,
    fecha_hasta: date | None = None,
    orden: str = Query("id", pattern="^(id|fechas|creada)$"),
    direccion: str = Query("desc", pattern="^(asc|desc)$"),
    pagina: int = Query(1, ge=1, le=10000),
    por_pagina: int = Query(20, ge=1, le=100),
    con_totales: bool = False,
    db: Session = Depends(get_db),
    staff_id: int = Depends(require_empleado),
):
    """Listado del panel paginado y filtrado en la base de datos. Lo ven
    admin y asesores: TODAS las reservas (no solo las asignadas); lo que
    cada rol puede modificar lo controlan los endpoints de escritura."""
    if fecha_desde and fecha_hasta and fecha_hasta < fecha_desde:
        raise HTTPException(status_code=422, detail="fecha_hasta debe ser igual o posterior a fecha_desde")
    ciclo_pago.vencer_reservas_seguro(db)
    filtros = {
        "q": q,
        "estado": estado,
        "estado_pago": estado_pago,
        "canal": canal,
        "tipo_producto": tipo_producto,
        "id_empleado": id_empleado,
        "sin_asesor": sin_asesor,
        "id_cliente": id_cliente,
        "fecha_desde": fecha_desde,
        "fecha_hasta": fecha_hasta,
    }
    items, total = ReservaRepository.buscar(
        db,
        **filtros,
        orden=orden,
        direccion=direccion,
        pagina=pagina,
        por_pagina=por_pagina,
    )
    filas = []
    for r in items:
        fila = ReservaPanelResponse.model_validate(r)
        if r.cliente:
            fila.cliente_nombre = f"{r.cliente.nombre} {r.cliente.apellido}".strip()
            fila.cliente_documento = r.cliente.cedula
            fila.cliente_correo = r.cliente.correo
        filas.append(fila)
    return ReservasPaginaResponse(
        items=filas,
        total=total,
        pagina=pagina,
        por_pagina=por_pagina,
        conteos=ReservaRepository.conteos_por_estado(db),
        totales=ReservaRepository.totales_busqueda(db, **filtros) if con_totales else None,
    )


@router.get("/reservas/cliente/{cliente_id}", response_model=list[ReservaResponse])
def get_reservas_cliente(
    cliente_id: int,
    skip: int = Query(0, ge=0),
    limit: int = Query(10, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(get_current_usuario),
    authorization: str | None = Header(None),
):
    """Obtiene reservas de un cliente"""
    exigir_propietario_o_admin(current_user, cliente_id, authorization)
    ciclo_pago.vencer_reservas_seguro(db)
    return ReservaRepository.get_by_cliente(db, cliente_id, skip, limit)


@router.get("/reservas/estado/{estado}", response_model=list[ReservaResponse])
def get_reservas_estado(
    estado: str,
    skip: int = Query(0, ge=0),
    limit: int = Query(10, ge=1, le=100),
    db: Session = Depends(get_db),
    admin_id: int = Depends(require_admin),
):
    """Obtiene reservas por estado"""
    if estado not in ["pendiente", "confirmada", "cancelada", "finalizada"]:
        raise HTTPException(status_code=400, detail="Estado inválido")
    ciclo_pago.vencer_reservas_seguro(db)
    return ReservaRepository.get_by_estado(db, estado, skip, limit)


# ⚠️ IMPORTANTE: estos tres endpoints específicos van ANTES de /reservas/{reserva_id}
# para que FastAPI no los confunda con el parámetro dinámico


@router.get("/reservas/{reserva_id}/habitaciones", response_model=list[ReservaHabitacionDetail])
def get_habitaciones_reserva(
    reserva_id: int,
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(get_current_usuario),
    authorization: str | None = Header(None),
):
    """Obtiene habitaciones asociadas a una reserva"""
    reserva = ReservaRepository.get_by_id(db, reserva_id)
    if not reserva:
        raise HTTPException(status_code=404, detail="Reserva no encontrada")
    exigir_propietario_o_admin(current_user, reserva.id_cliente, authorization)
    return ReservaDetailService.get_habitaciones(db, reserva_id)


@router.get("/reservas/{reserva_id}/servicios", response_model=list[ReservaServicioDetail])
def get_servicios_reserva(
    reserva_id: int,
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(get_current_usuario),
    authorization: str | None = Header(None),
):
    """Obtiene servicios asociados a una reserva"""
    reserva = ReservaRepository.get_by_id(db, reserva_id)
    if not reserva:
        raise HTTPException(status_code=404, detail="Reserva no encontrada")
    exigir_propietario_o_admin(current_user, reserva.id_cliente, authorization)
    return ReservaDetailService.get_servicios(db, reserva_id)


@router.get("/reservas/{reserva_id}/historial", response_model=list[ReservaHistorialDetail])
def get_historial_reserva(
    reserva_id: int,
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(get_current_usuario),
    authorization: str | None = Header(None),
):
    """Obtiene historial de cambios de una reserva"""
    reserva = ReservaRepository.get_by_id(db, reserva_id)
    if not reserva:
        raise HTTPException(status_code=404, detail="Reserva no encontrada")
    exigir_propietario_o_admin(current_user, reserva.id_cliente, authorization)
    return ReservaDetailService.get_historial(db, reserva_id)


@router.post("/reservas/{reserva_id}/notas", response_model=ReservaHistorialDetail)
def agregar_nota_reserva(
    reserva_id: int,
    data: NotaInternaCreate,
    db: Session = Depends(get_db),
    # Asesores y admin: la nota es trabajo diario del asesor (antes solo admin).
    admin_id: int = Depends(require_empleado),
):
    """
    Nota interna del asesor sobre una reserva (ej. 'llamé al cliente,
    confirmó que llega el día 10') — no cambia el estado, solo deja
    trazabilidad real en el mismo historial que ya alimenta el timeline,
    para que cualquier empleado que retome el caso (ej. verificar una
    reserva pendiente) vea qué gestiones ya se hicieron.
    """
    admin = db.query(Usuario).filter(Usuario.id_usuario == admin_id).first()
    id_empleado = admin.empleado.id_empleado if admin and admin.empleado else None
    nota = ReservaDetailService.add_nota(db, reserva_id, id_empleado, data.comentario)
    if nota is None:
        raise HTTPException(status_code=404, detail="Reserva no encontrada")
    return nota


@router.get("/historial-reservas/recientes", response_model=list[ActividadRecienteItem])
def get_actividad_reciente(
    # 50 alcanza para el widget chico del Dashboard, pero el módulo completo
    # de "Actividad del sistema" del admin necesita poder pedir más — mismo
    # endpoint, límite más alto en vez de duplicar la consulta.
    limit: int = Query(15, ge=1, le=300),
    db: Session = Depends(get_db),
    # Asesores también: alimenta "Actividad del equipo" de su dashboard.
    admin_id: int = Depends(require_empleado),
):
    """
    Feed de 'Actividad reciente' para el Dashboard y el módulo de Actividad
    del admin: últimos cambios de estado registrados en TODAS las reservas
    (confirmaciones, cancelaciones, pagos aprobados/rechazados...), más
    recientes primero. Reutiliza la misma tabla historial_reservas que ya
    alimenta GET /reservas/{id}/historial — no agrega ninguna tabla ni
    columna nueva a la base de datos, solo una consulta agregada de solo
    lectura.
    """
    return ReservaDetailService.get_historial_reciente(db, limit)


def _enmascarar(documento: str | None) -> str | None:
    if not documento:
        return documento
    return "•" * max(len(documento) - 4, 0) + documento[-4:]


@router.get("/reservas/{reserva_id}", response_model=ReservaDetailAdminResponse)
def get_reserva(
    reserva_id: int,
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(get_current_usuario),
    authorization: str | None = Header(None),
):
    """Detalle completo: producto, desglose, viajeros, vuelo, pagos.
    Las notas internas solo las ve el equipo; al cliente se le devuelven
    los documentos de los viajeros enmascarados."""
    reserva = ReservaRepository.get_by_id(db, reserva_id)
    if not reserva:
        raise HTTPException(status_code=404, detail="Reserva no encontrada")
    exigir_propietario_o_admin(current_user, reserva.id_cliente, authorization)
    detalle = ReservaDetailAdminResponse.model_validate(reserva)
    if not usuario_es_staff(authorization, db):
        detalle.notas_internas = None
        for v in detalle.viajeros:
            v.numero_documento = _enmascarar(v.numero_documento)
    return detalle


@router.post("/reservas/cotizar", response_model=CotizacionResponse)
def cotizar_reserva(
    seleccion: SeleccionProducto,
    db: Session = Depends(get_db),
    authorization: str | None = Header(None),
):
    """Calcula el desglose y el total de una reserva SIN crearla (lo usan
    el checkout y el panel para mostrar el resumen). Mismo cálculo que
    POST /reservas: lo que se ve es lo que se cobra."""
    # Las reservas pendientes vencidas liberan su cupo antes de cotizar.
    ciclo_pago.vencer_reservas_seguro(db)
    try:
        cot = cotizar(db, seleccion, es_staff=usuario_es_staff(authorization, db), bloquear=False)
        return cot.como_respuesta()
    except BaseAPIException as e:
        raise HTTPException(status_code=e.status_code, detail=e.detail) from e
    finally:
        db.rollback()  # libera cualquier bloqueo de lectura


MAX_NOCHES_CLIENTE = 30
MAX_HABITACIONES_CLIENTE = 6


def _validar_reserva_antigua_de_cliente(db: Session, reserva) -> None:
    """Reglas del flujo antiguo (sin tipo_producto) para clientes: antes se
    podía reservar una habitación de un hotel oculto, 290 noches seguidas,
    con fechas en el pasado o distintas a las de la reserva, y así dejar sin
    cupo el inventario sin pagar nada."""
    from datetime import date as _date

    from app.models.hotel_model import Habitacion, Hotel

    habs = reserva.habitaciones or []
    if len(habs) > MAX_HABITACIONES_CLIENTE:
        raise HTTPException(status_code=422, detail=f"Máximo {MAX_HABITACIONES_CLIENTE} habitaciones por reserva.")
    hoy = _date.today()
    for h in habs:
        if h.fecha_checkin < hoy:
            raise HTTPException(status_code=422, detail="La fecha de entrada no puede estar en el pasado.")
        if h.fecha_checkout <= h.fecha_checkin:
            raise HTTPException(status_code=422, detail="La salida debe ser después de la entrada.")
        if (h.fecha_checkout - h.fecha_checkin).days > MAX_NOCHES_CLIENTE:
            raise HTTPException(
                status_code=422, detail=f"Para más de {MAX_NOCHES_CLIENTE} noches escríbenos y te ayuda un asesor."
            )
        if (
            reserva.fecha_inicio
            and reserva.fecha_fin
            and (h.fecha_checkin < reserva.fecha_inicio or h.fecha_checkout > reserva.fecha_fin)
        ):
            raise HTTPException(
                status_code=422, detail="Las fechas de la habitación no coinciden con las de la reserva."
            )
        fila = (
            db.query(Habitacion.publicada, Hotel.publicado)
            .join(Hotel, Hotel.id_hotel == Habitacion.id_hotel)
            .filter(Habitacion.id_habitacion == h.id_habitacion)
            .first()
        )
        if fila is not None and (fila[0] is False or fila[1] is False):
            raise HTTPException(status_code=404, detail="Esa habitación no está disponible para reservar.")


def _id_empleado_de(db: Session, current_user: Usuario) -> int | None:
    return current_user.empleado.id_empleado if getattr(current_user, "empleado", None) else None


@router.put("/reservas/{reserva_id}/notas-internas", response_model=ReservaDetailAdminResponse)
def actualizar_notas_internas(
    reserva_id: int,
    data: NotasInternasUpdate,
    db: Session = Depends(get_db),
    staff_id: int = Depends(require_empleado),
):
    reserva = ReservaRepository.get_by_id(db, reserva_id)
    if not reserva:
        raise HTTPException(status_code=404, detail="Reserva no encontrada")
    reserva.notas_internas = (data.notas_internas or "").strip() or None
    db.commit()
    db.refresh(reserva)
    return reserva


@router.post("/reservas/{reserva_id}/cotizacion-vuelo", response_model=ReservaDetailAdminResponse)
def confirmar_cotizacion_vuelo(
    reserva_id: int,
    data: CotizacionVueloInput,
    db: Session = Depends(get_db),
    admin_id: int = Depends(require_admin),
):
    """La agencia confirma el precio del vuelo que el cliente pidió cotizar.
    Se agrega como concepto nuevo (el total sube con trazabilidad en el
    historial) y se avisa al cliente. Solo una vez por reserva."""
    reserva = ReservaRepository.get_by_id_for_update(db, reserva_id)
    if not reserva:
        raise HTTPException(status_code=404, detail="Reserva no encontrada")
    if reserva.estado_vuelo != "cotizacion_pendiente":
        raise HTTPException(status_code=409, detail="Esta reserva no tiene un vuelo pendiente de cotización")
    if reserva.estado not in ("pendiente", "confirmada"):
        raise HTTPException(status_code=409, detail=f"La reserva está {reserva.estado}: no se puede cotizar")
    if data.id_oferta_vuelo:
        from app.models.vuelo_model import OfertaVuelo

        oferta = db.query(OfertaVuelo).filter(OfertaVuelo.id_oferta == data.id_oferta_vuelo).with_for_update().first()
        if not oferta:
            raise HTTPException(status_code=404, detail="Oferta aérea no encontrada")
        if oferta.cupos is not None:
            sillas = (reserva.adultos or reserva.numero_personas) + (reserva.ninos or 0)
            if sillas > oferta.cupos - sillas_usadas(db, oferta.id_oferta):
                raise HTTPException(status_code=409, detail="No quedan sillas suficientes en esa oferta aérea")
        reserva.id_oferta_vuelo = oferta.id_oferta
    orden = max((c.orden for c in reserva.conceptos), default=-1) + 1
    db.add(
        ReservaConcepto(
            id_reserva=reserva.id_reserva,
            tipo="vuelo",
            descripcion=f"Vuelo cotizado por la agencia: {data.descripcion}"[:255],
            cantidad=1,
            precio_unitario=data.precio_total,
            subtotal=data.precio_total,
            orden=orden,
            id_oferta_vuelo=data.id_oferta_vuelo,
        )
    )
    reserva.estado_vuelo = "cotizado"
    admin = db.query(Usuario).filter(Usuario.id_usuario == admin_id).first()
    db.add(
        HistorialReserva(
            id_reserva=reserva.id_reserva,
            estado_anterior=reserva.estado,
            estado_nuevo=reserva.estado,
            id_empleado_responsable=_id_empleado_de(db, admin) if admin else None,
            comentarios=f"Vuelo cotizado: {data.descripcion} por ${data.precio_total:,.0f} (se suma al total)",
        )
    )
    db.commit()
    db.refresh(reserva)
    try:
        crear_notificacion(
            db,
            tipo="reserva",
            titulo="Ya tenemos la cotización de tu vuelo",
            mensaje=(
                f"El vuelo de tu reserva #{reserva.id_reserva} cuesta ${data.precio_total:,.0f}. "
                "Revisa el nuevo total en tu reserva."
            ),
            id_referencia=reserva.id_reserva,
            id_cliente=reserva.id_cliente,
        )
    except Exception as e:  # el aviso no debe deshacer la cotización
        logger.error(f"No se pudo avisar la cotización de vuelo de la reserva {reserva.id_reserva}: {e}")
    _invalidar_reservas()
    delete_pattern("kpi:dashboard:resumen")
    return reserva


def _avisar_reserva_creada(db: Session, reserva: Reserva) -> None:
    """Un aviso al cliente y uno interno al equipo por reserva nueva (antes
    no había ninguno: el equipo se enteraba solo mirando el panel). Si el
    aviso falla, la reserva ya está guardada y no se deshace."""
    try:
        crear_notificacion(
            db,
            tipo="reserva",
            titulo="Nueva reserva por gestionar",
            mensaje=f"Reserva #{reserva.id_reserva} para {reserva.numero_personas} persona(s), del {reserva.fecha_inicio} al {reserva.fecha_fin}.",
            id_referencia=reserva.id_reserva,
            commit=False,
        )
        crear_notificacion(
            db,
            tipo="reserva",
            titulo="Recibimos tu reserva",
            mensaje=(
                f"Tu reserva #{reserva.id_reserva} quedó registrada. "
                "Un asesor te contactará para confirmar y explicarte cómo pagar."
            ),
            id_referencia=reserva.id_reserva,
            id_cliente=reserva.id_cliente,
            commit=False,
        )
        db.commit()
    except Exception as e:
        db.rollback()
        logger.error(f"No se pudo crear el aviso de la reserva {reserva.id_reserva}: {e}", exc_info=True)


# Transiciones válidas del estado de una reserva (los pagos tienen las suyas
# en pago_estado_service). Cancelada y finalizada son finales.
TRANSICIONES_RESERVA = {
    "pendiente": {"confirmada", "cancelada"},
    "confirmada": {"finalizada", "cancelada", "pendiente"},
    "cancelada": set(),
    "finalizada": set(),
}

_AVISO_ESTADO_RESERVA = {
    "confirmada": ("Tu reserva está confirmada", "La reserva #{id} quedó confirmada. ¡Prepárate para viajar!"),
    "cancelada": ("Tu reserva fue cancelada", "La reserva #{id} fue cancelada. Si tienes dudas, escríbenos."),
    "finalizada": (
        "Gracias por viajar con nosotros",
        "La reserva #{id} finalizó. Cuéntanos cómo te fue dejando una reseña.",
    ),
}


@router.post("/reservas", response_model=ReservaResponse, status_code=201)
def create_reserva(
    reserva: ReservaCreate,
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(get_usuario_verificado),
    authorization: str | None = Header(None),
):
    """
    Crea una nueva reserva.

    Si `habitaciones` viene incluido, el backend:
    - Verifica que cada habitación exista y no esté en mantenimiento
    - Verifica que no haya otra reserva activa cruzando esas fechas (409 si la hay)
    - Calcula el precio con el valor REAL de la habitación en la BD (ignora cualquier
      precio que mande el frontend, para evitar manipulación)
    """
    # Antes se aceptaba el id_cliente que mandara el frontend tal cual, sin
    # verificar que fuera el mismo cliente autenticado — cualquiera con
    # sesión podía crear reservas a nombre de otro cliente. El frontend
    # (Checkout.tsx) ya siempre manda el id_cliente del usuario logueado,
    # así que esto no cambia el comportamiento normal.
    es_staff = usuario_es_staff(authorization, db)
    if current_user.id_cliente != reserva.id_cliente and not es_staff:
        raise HTTPException(status_code=403, detail="No puedes crear una reserva a nombre de otro cliente")
    # Libera primero el cupo de las reservas pendientes que ya vencieron.
    ciclo_pago.vencer_reservas_seguro(db)
    if not reserva.tipo_producto:
        from app.services.reglas_reserva import fuera_de_plazo, mensaje_fuera_de_plazo

        inicio = reserva.fecha_inicio or min((h.fecha_checkin for h in (reserva.habitaciones or [])), default=None)
        if fuera_de_plazo(db, inicio, es_staff=es_staff):
            raise HTTPException(status_code=422, detail=mensaje_fuera_de_plazo(db))
    if reserva.tipo_producto:
        # Flujo nuevo: desglose congelado, viajeros, vuelo y cupos.
        try:
            nueva = ReservaRepository.crear_con_cotizacion(
                db, reserva, es_staff=es_staff, id_empleado_responsable=_id_empleado_de(db, current_user)
            )
        except BaseAPIException as e:
            db.rollback()
            raise HTTPException(status_code=e.status_code, detail=e.detail) from e
        except Exception as e:
            db.rollback()
            logger.error(f"Error inesperado creando reserva: {type(e).__name__}", exc_info=True)
            raise HTTPException(status_code=500, detail="Error interno del servidor") from e
        if getattr(nueva, "_recien_creada", False):
            _avisar_reserva_creada(db, nueva)
        _invalidar_reservas()
        delete_pattern("kpi:dashboard:resumen")
        return nueva
    if not es_staff:
        _validar_reserva_antigua_de_cliente(db, reserva)
    datos = reserva.model_dump(
        include={
            "id_cliente",
            "id_empleado",
            "id_paquete",
            "fecha_inicio",
            "fecha_fin",
            "numero_personas",
            "terminos_version",
            "clave_idempotencia",
            "habitaciones",
        }
    )
    if not es_staff:
        # El asesor responsable lo asigna la agencia, no el cliente.
        datos["id_empleado"] = None
    try:
        nueva = ReservaRepository.create(
            db,
            datos,
        )
        if getattr(nueva, "_recien_creada", False):
            _avisar_reserva_creada(db, nueva)
        _invalidar_reservas()
        # KPIs del dashboard dependen de reservas/pagos — invalida también su
        # caché corto (60s) para no mostrar cifras desactualizadas tras escribir.
        delete_pattern("kpi:dashboard:resumen")
        return nueva
    except (HabitacionNoDisponibleError, CapacidadInsuficienteError) as e:
        db.rollback()
        raise HTTPException(status_code=e.status_code, detail=e.detail) from e
    except HabitacionNoEncontradaError as e:
        raise HTTPException(status_code=e.status_code, detail=e.detail) from e
    except PaqueteNoEncontradoError as e:
        raise HTTPException(status_code=e.status_code, detail=e.detail) from e
    except Exception as e:
        db.rollback()
        logger.error(f"Error inesperado: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Error interno del servidor") from e


@router.post("/reservas/{reserva_id}/pagar", response_model=PagarResponse)
def pagar_reserva(
    reserva_id: int,
    data: PagarRequest,
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(get_usuario_verificado),
    authorization: str | None = Header(None),
):
    """
    Inicia el pago de una reserva (100% simulado, sin pasarela real). El
    monto SIEMPRE se calcula en el backend a partir del precio real de
    habitaciones/servicios ya guardados en la reserva — nunca se acepta un
    monto propuesto por el cliente.

    Segun el metodo (pasarela simulada, ver app/services/pasarelas/simulada.py):
    - Sin PAGOS_SIMULADOS=true (por defecto): todo pago queda 'procesando'
      hasta que el equipo verifica el dinero y lo confirma.
    - Con PAGOS_SIMULADOS=true: tarjeta / PayPal / otros resuelven al
      instante (aprobado o rechazado con los valores de prueba de
      payment_service); PSE / Nequi quedan 'procesando' hasta
      POST /api/pagos/{id}/confirmar.
    El pago con tarjeta real va por POST /reservas/{id}/pagar/pasarela (Stripe).
    """
    # get_by_id_for_update (SELECT ... FOR UPDATE) en vez de get_by_id: sin
    # el lock, dos requests concurrentes para la misma reserva (doble clic,
    # reintento del frontend tras un timeout) podían leer estado='pendiente'
    # y pasar los dos chequeos de abajo antes de que cualquiera hiciera
    # commit, creando dos Pago para una sola reserva (cobro duplicado). Con
    # el lock, la segunda request espera a que la primera confirme (commit)
    # y entonces sí ve el nuevo estado/pago y es rechazada correctamente.
    reserva = ReservaRepository.get_by_id_for_update(db, reserva_id)
    if not reserva:
        raise HTTPException(status_code=404, detail="Reserva no encontrada")
    exigir_propietario_o_admin(current_user, reserva.id_cliente, authorization)

    # Se puede pagar una reserva 'pendiente' (primer pago) o una
    # 'confirmada' que todavía tiene saldo (anticipo del 50% ya pagado), y
    # nunca una pendiente que ya venció (ver ciclo_pago.reserva_vencida).
    # Idempotencia: un pago abierto ('pendiente' o 'procesando': PSE/Nequi,
    # Stripe o uno que registró el equipo) bloquea un segundo intento.
    try:
        ciclo_pago.exigir_reserva_pagable(reserva)
        if ciclo_pago.existe_pago_abierto(reserva):
            raise ErrorCobro(
                409,
                "Ya hay un pago en proceso para esta reserva. Espera a que se confirme antes de intentar de nuevo.",
            )
    except ErrorCobro as e:
        db.rollback()
        raise HTTPException(status_code=e.status_code, detail=e.detail) from e

    metodo = db.query(MetodoPago).filter(MetodoPago.id_metodo == data.id_metodo_pago).first()
    if not metodo:
        raise HTTPException(status_code=404, detail="Método de pago no encontrado")

    # Pago con método guardado (billetera del cliente): el frontend envía
    # id_metodo_guardado y NO se confía en los datos de pago que mande el
    # navegador (ultimos4/celular/banco/documento). Se carga el método
    # guardado real del cliente, se valida que es suyo y que su tipo
    # coincide con el método de pago seleccionado, y la simulación usa los
    # datos REALES guardados. Esto corrige el bug de que se pudiera pagar
    # con un último-4 arbitrario sin corresponder al método guardado.
    datos_simulacion = data
    if data.id_metodo_guardado is not None:
        metodo_guardado = (
            db.query(MetodoPagoGuardado)
            .filter(
                MetodoPagoGuardado.id_metodo_guardado == data.id_metodo_guardado,
                MetodoPagoGuardado.id_cliente == reserva.id_cliente,
            )
            .first()
        )
        if not metodo_guardado:
            raise HTTPException(status_code=404, detail="Método de pago guardado no encontrado o no es de este cliente")
        if metodo_guardado.tipo != metodo.codigo:
            raise HTTPException(
                status_code=400,
                detail=f"El método guardado es de tipo '{metodo_guardado.tipo}' pero elegiste '{metodo.codigo}'",
            )
        # Se construye un objeto de simulación con la info REAL del método
        # guardado (últimos 4 de tarjeta, celular de Nequi, documento de
        # PSE), ignorando lo que haya enviado el navegador.
        datos_simulacion = SimpleNamespace(
            ultimos4=metodo_guardado.ultimos4,
            celular=None,
            banco=None,
            documento=None,
        )

    # Monto calculado en el backend: anticipo del 50% en pesos enteros
    # (ROUND_HALF_UP, ver ciclo_pago.anticipo_de) o el saldo completo.
    try:
        monto, concepto = ciclo_pago.monto_a_cobrar(reserva, data.tipo_pago)
    except ErrorCobro as e:
        db.rollback()
        raise HTTPException(status_code=e.status_code, detail=e.detail) from e

    pasarela = SimuladaPasarela()
    estado_inicial, rechazo_simulado = pasarela.decidir(metodo.codigo, datos_simulacion)

    pago = Pago(
        id_reserva=reserva_id,
        id_metodo_pago=data.id_metodo_pago,
        monto=monto,
        referencia=f"PAY-{uuid.uuid4().hex[:10].upper()}",
        estado="pendiente",
        simular_rechazo=rechazo_simulado,
        celular_nequi=getattr(datos_simulacion, "celular", None) if metodo.codigo == "nequi" else None,
        pasarela=pasarela.nombre,
    )
    db.add(pago)
    db.flush()

    estado_reserva_antes = reserva.estado
    if estado_inicial == "procesando":
        cambiar_estado_pago(db, pago, reserva, "procesando", "")
    elif estado_inicial == "rechazado":
        cambiar_estado_pago(db, pago, reserva, "rechazado", f"Pago {concepto} rechazado (simulado) por ${monto:,.0f}")
    else:
        cambiar_estado_pago(db, pago, reserva, "pagado", f"Pago {concepto} aprobado (simulado) por ${monto:,.0f}")

    db.commit()
    db.refresh(pago)
    db.refresh(reserva)
    _invalidar_reservas()
    delete_pattern(PAGOS_CACHE_PATTERN)
    # KPIs del dashboard dependen de reservas/pagos — invalida también su
    # caché corto (60s) para no mostrar cifras desactualizadas tras escribir.
    delete_pattern("kpi:dashboard:resumen")

    # El correo de confirmación sale solo cuando la reserva PASA a confirmada
    # (no al pagar el saldo de una que ya lo estaba).
    if estado_reserva_antes != "confirmada" and reserva.estado == "confirmada":
        _notificar_confirmacion(reserva)

    return PagarResponse(
        pago=pago,
        reserva=reserva,
        requiere_confirmacion_equipo=pago.estado == "procesando"
        and pasarela.requiere_confirmacion_del_equipo(metodo.codigo),
    )


@router.post("/pagos/{pago_id}/confirmar", response_model=PagarResponse)
def confirmar_pago(
    pago_id: int,
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(get_usuario_verificado),
    authorization: str | None = Header(None),
):
    """
    Confirma un pago simulado que quedó 'procesando': el equipo verificó el
    dinero (o, con PAGOS_SIMULADOS=true, PSE simula la respuesta del
    banco). El resultado (aprobado/rechazado) ya fue decidido al iniciar el
    pago (ver `pagar_reserva`); aquí se aplica con la reserva bloqueada:
    409 si la reserva está cancelada o venció.
    """
    # Bloqueo en el orden del módulo de pagos (reserva -> pago): sin él, dos
    # confirmaciones concurrentes del mismo pago (doble clic, reintento)
    # duplicaban historial y correo, y una cancelación simultánea podía
    # terminar con un pago aprobado en una reserva cancelada.
    pago, reserva = ciclo_pago.bloquear_pago_y_su_reserva(db, pago_id)
    if not pago:
        raise HTTPException(status_code=404, detail="Pago no encontrado")
    if not reserva:
        raise HTTPException(status_code=404, detail="Reserva no encontrada")
    es_staff = usuario_es_staff(authorization, db)
    if not es_staff:
        exigir_propietario_o_admin(current_user, reserva.id_cliente, authorization)
    if pago.estado != "procesando":
        raise HTTPException(
            status_code=409,
            detail=f"Este pago ya está en estado '{pago.estado}', no hay nada que confirmar",
        )
    if reserva.estado not in ("pendiente", "confirmada") or ciclo_pago.reserva_vencida(reserva):
        raise HTTPException(
            status_code=409,
            detail="La reserva está cancelada o venció: este pago ya no se puede confirmar",
        )
    if pago.pasarela == "stripe":
        raise HTTPException(
            status_code=409,
            detail="Este pago lo confirma la pasarela automáticamente cuando el cobro se aprueba",
        )

    # Nequi nunca se autoconfirma (un asesor revisa la transferencia y el
    # celular_nequi guardado). Sin PAGOS_SIMULADOS=true, ningún método se
    # autoconfirma: el equipo verifica que el dinero llegó.
    codigo = pago.metodo_pago.codigo if pago.metodo_pago else "otro"
    if SimuladaPasarela().requiere_confirmacion_del_equipo(codigo) and not es_staff:
        raise HTTPException(
            status_code=403,
            detail=(
                "Un asesor debe revisar el comprobante antes de confirmar un pago por Nequi."
                if codigo == "nequi"
                else "Un asesor debe verificar el pago antes de confirmarlo."
            ),
        )
    if not pago.simular_rechazo:
        # Nunca se aprueba más de lo que falta por pagar.
        try:
            ciclo_pago.validar_monto_contra_saldo(reserva, pago.monto, excluir_id_pago=pago.id_pago)
        except ErrorCobro as e:
            raise HTTPException(status_code=e.status_code, detail=e.detail) from e

    estado_reserva_antes = reserva.estado
    if pago.simular_rechazo:
        cambiar_estado_pago(
            db, pago, reserva, "rechazado", f"Pago confirmado como rechazado (simulado) por ${pago.monto:,.0f}"
        )
    else:
        cambiar_estado_pago(
            db,
            pago,
            reserva,
            "pagado",
            f"Pago confirmado y aprobado {'(simulado) ' if pagos_simulados_instantaneos() else 'por el equipo '}por ${pago.monto:,.0f}",
            id_empleado=current_user.id_empleado,
        )

    db.commit()
    db.refresh(pago)
    db.refresh(reserva)
    _invalidar_reservas()
    delete_pattern(PAGOS_CACHE_PATTERN)
    delete_pattern("kpi:dashboard:resumen")

    if estado_reserva_antes != "confirmada" and reserva.estado == "confirmada":
        _notificar_confirmacion(reserva)

    return PagarResponse(pago=pago, reserva=reserva)


@router.put("/reservas/{reserva_id}", response_model=ReservaResponse)
def update_reserva(
    reserva_id: int, reserva: ReservaUpdate, db: Session = Depends(get_db), admin_id: int = Depends(require_admin)
):
    """Actualiza una reserva existente. Cancelarla cancela también sus
    pagos abiertos y registra el reembolso de los aprobados; volver a
    'pendiente' le da un nuevo plazo de vencimiento."""
    db_reserva = ReservaRepository.get_by_id_for_update(db, reserva_id)
    if not db_reserva:
        raise HTTPException(status_code=404, detail="Reserva no encontrada")
    estado_anterior = db_reserva.estado
    cambios = reserva.model_dump(exclude_unset=True)
    nuevo_estado = cambios.get("estado")
    if (
        nuevo_estado
        and nuevo_estado != estado_anterior
        and nuevo_estado not in TRANSICIONES_RESERVA.get(estado_anterior, set())
    ):
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail=f"No se puede pasar una reserva de '{estado_anterior}' a '{nuevo_estado}'",
        )
    if db_reserva.conceptos and set(cambios) & {"id_paquete", "fecha_inicio", "fecha_fin", "numero_personas"}:
        # El desglose está congelado: cambiar producto, fechas o personas
        # cambiaría el precio sin trazabilidad. Se cancela y se crea otra.
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail=(
                "Esta reserva tiene su precio congelado: para cambiar producto, fechas o viajeros "
                "cancélala y crea una nueva."
            ),
        )
    admin = db.query(Usuario).filter(Usuario.id_usuario == admin_id).first()
    id_empleado = _id_empleado_de(db, admin) if admin else None
    historial_hecho = False
    if nuevo_estado == "cancelada" and estado_anterior != "cancelada":
        cambios.pop("estado")
        ciclo_pago.cancelar_reserva(
            db,
            db_reserva,
            f"Estado cambiado por la agencia: {estado_anterior} → cancelada",
            "cancelada por la agencia",
            id_empleado=id_empleado,
        )
        historial_hecho = True
    elif nuevo_estado == "pendiente" and estado_anterior != "pendiente":
        cambios["expira_en"] = ciclo_pago.calcular_expira_en(db)
    actualizada = ReservaRepository.update(db, reserva_id, cambios)
    if actualizada and actualizada.estado != estado_anterior and not historial_hecho:
        db.add(
            HistorialReserva(
                id_reserva=reserva_id,
                estado_anterior=estado_anterior,
                estado_nuevo=actualizada.estado,
                id_empleado_responsable=id_empleado,
                comentarios=f"Estado cambiado por la agencia: {estado_anterior} → {actualizada.estado}",
            )
        )
        db.commit()
    # Aviso al cliente solo si el estado de verdad cambió en ESTA llamada.
    if actualizada and actualizada.estado != estado_anterior and actualizada.estado in _AVISO_ESTADO_RESERVA:
        titulo, mensaje = _AVISO_ESTADO_RESERVA[actualizada.estado]
        crear_notificacion(
            db,
            tipo="reserva",
            titulo=titulo,
            mensaje=mensaje.format(id=actualizada.id_reserva),
            id_referencia=actualizada.id_reserva,
            id_cliente=actualizada.id_cliente,
        )
    _invalidar_reservas()
    # KPIs del dashboard dependen de reservas/pagos — invalida también su
    # caché corto (60s) para no mostrar cifras desactualizadas tras escribir.
    delete_pattern("kpi:dashboard:resumen")
    return actualizada


@router.delete("/reservas/{reserva_id}")
def delete_reserva(reserva_id: int, db: Session = Depends(get_db), admin_id: int = Depends(require_admin)):
    """Elimina una reserva"""
    try:
        ReservaRepository.delete(db, reserva_id)
        _invalidar_reservas()
        # KPIs del dashboard dependen de reservas/pagos — invalida también su
        # caché corto (60s) para no mostrar cifras desactualizadas tras escribir.
        delete_pattern("kpi:dashboard:resumen")
        return {"message": "Reserva eliminada exitosamente"}
    except NotFoundError as e:
        raise HTTPException(status_code=404, detail=e.detail) from e
    except ReservaDependencyError as e:
        raise HTTPException(status_code=409, detail=e.detail) from e
    except Exception as e:
        logger.error(f"Error inesperado: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Error interno del servidor") from e


# ===================== MÉTODOS DE PAGO CRUD =====================


@router.get("/metodos-pago", response_model=list[MetodoPagoResponse])
def get_metodos_pago(db: Session = Depends(get_db)):
    """Obtiene todos los métodos de pago disponibles. Cacheada 300s — lista
    casi estática, se invalida solo si se crea un método nuevo."""
    cached = get_cached(METODOS_PAGO_CACHE_KEY)
    if cached is not None:
        return cached

    metodos = MetodoPagoRepository.get_all(db)
    data = [MetodoPagoResponse.model_validate(m).model_dump(mode="json") for m in metodos]
    set_cached(METODOS_PAGO_CACHE_KEY, data, ttl_seconds=300)
    return data


@router.post("/metodos-pago", response_model=MetodoPagoResponse, status_code=201)
def create_metodo_pago(metodo: MetodoPagoCreate, db: Session = Depends(get_db), admin_id: int = Depends(require_admin)):
    """Crea un nuevo método de pago"""
    nuevo = MetodoPagoRepository.create(db, metodo.model_dump())
    delete_pattern(METODOS_PAGO_CACHE_KEY)
    return nuevo


# ===================== PAGOS CRUD =====================


@router.get("/pagos", response_model=list[PagoResponse])
def get_pagos(
    skip: int = Query(0, ge=0),
    limit: int = Query(10, ge=1, le=300),
    db: Session = Depends(get_db),
    admin_id: int = Depends(require_empleado),
):
    """Obtiene lista de pagos. Cacheada 60s — mismo criterio de TTL corto que
    reservas, ya que un pago cambia de estado por varios caminos."""
    cache_key = f"pagos:list:{skip}:{limit}"
    cached = get_cached(cache_key)
    if cached is not None:
        return cached

    pagos = PagoRepository.get_all(db, skip, limit)
    data = [PagoResponse.model_validate(p).model_dump(mode="json") for p in pagos]
    set_cached(cache_key, data, ttl_seconds=60)
    return data


@router.get("/pagos/reserva/{reserva_id}", response_model=list[PagoResponse])
def get_pagos_reserva(
    reserva_id: int,
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(get_current_usuario),
    authorization: str | None = Header(None),
):
    """Obtiene pagos de una reserva"""
    reserva = ReservaRepository.get_by_id(db, reserva_id)
    if not reserva:
        raise HTTPException(status_code=404, detail="Reserva no encontrada")
    exigir_propietario_o_admin(current_user, reserva.id_cliente, authorization)
    return PagoRepository.get_by_reserva(db, reserva_id)


@router.get("/pagos/estado/{estado}", response_model=list[PagoResponse])
def get_pagos_estado(
    estado: str,
    skip: int = Query(0, ge=0),
    limit: int = Query(10, ge=1, le=100),
    db: Session = Depends(get_db),
    admin_id: int = Depends(require_admin),
):
    """Obtiene pagos por estado"""
    if estado not in ["pendiente", "pagado", "rechazado"]:
        raise HTTPException(status_code=400, detail="Estado inválido")
    return PagoRepository.get_by_estado(db, estado, skip, limit)


@router.get("/pagos/{pago_id}", response_model=PagoResponse)
def get_pago(
    pago_id: int,
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(get_current_usuario),
    authorization: str | None = Header(None),
):
    """Obtiene detalles de un pago"""
    pago = PagoRepository.get_by_id(db, pago_id)
    if not pago:
        raise HTTPException(status_code=404, detail="Pago no encontrado")
    reserva = ReservaRepository.get_by_id(db, pago.id_reserva)
    if reserva:
        exigir_propietario_o_admin(current_user, reserva.id_cliente, authorization)
    elif not usuario_es_staff(authorization, db):
        raise HTTPException(status_code=403, detail="No tienes permiso para acceder a estos datos")
    return pago


@router.post("/pagos", response_model=PagoResponse, status_code=201)
def create_pago(pago: PagoCreate, db: Session = Depends(get_db), admin_id: int = Depends(require_admin)):
    """Registra un pago desde el panel (queda 'pendiente' hasta marcarlo
    pagado). Con la reserva bloqueada: debe estar activa (pendiente sin
    vencer o confirmada), sin otro pago abierto, y el monto no puede
    superar el saldo pendiente."""
    reserva = ReservaRepository.get_by_id_for_update(db, pago.id_reserva)
    if not reserva:
        raise HTTPException(status_code=404, detail="Reserva no encontrada")
    if not db.query(MetodoPago).filter(MetodoPago.id_metodo == pago.id_metodo_pago).first():
        db.rollback()
        raise HTTPException(status_code=404, detail="Método de pago no encontrado")
    try:
        ciclo_pago.exigir_reserva_pagable(reserva)
        if ciclo_pago.existe_pago_abierto(reserva):
            raise ErrorCobro(
                409, "La reserva ya tiene un pago pendiente o en proceso: resuélvelo antes de registrar otro"
            )
        ciclo_pago.validar_monto_contra_saldo(reserva, pago.monto)
    except ErrorCobro as e:
        db.rollback()
        raise HTTPException(status_code=e.status_code, detail=e.detail) from e
    datos = pago.model_dump()
    datos["monto"] = ciclo_pago.dinero(datos["monto"])
    nuevo = PagoRepository.create(db, datos)
    delete_pattern(PAGOS_CACHE_PATTERN)
    # KPIs del dashboard dependen de reservas/pagos — invalida también su
    # caché corto (60s) para no mostrar cifras desactualizadas tras escribir.
    delete_pattern("kpi:dashboard:resumen")
    return nuevo


@router.put("/pagos/{pago_id}", response_model=PagoResponse)
def update_pago(
    pago_id: int,
    pago: PagoUpdate,
    db: Session = Depends(get_db),
    admin_id: int = Depends(require_admin),
    current_user: Usuario = Depends(get_current_usuario),
):
    """Actualiza un pago desde el panel. Un cambio de estado pasa por las
    mismas reglas que el flujo del cliente (pago_estado_service): marcar
    'pagado' confirma la reserva, deja historial, asigna comprobante y
    notifica; los estados finales no se reabren. El monto solo se puede
    corregir mientras el pago no esté resuelto, y nunca por encima del
    saldo pendiente (validado con la reserva bloqueada)."""
    db_pago, reserva = ciclo_pago.bloquear_pago_y_su_reserva(db, pago_id)
    if not db_pago:
        raise HTTPException(status_code=404, detail="Pago no encontrado")
    cambios = pago.model_dump(exclude_unset=True)
    nuevo_estado = cambios.get("estado")
    if nuevo_estado == db_pago.estado:
        nuevo_estado = None

    def _conflicto(detalle: str, codigo: int = 409):
        db.rollback()
        raise HTTPException(status_code=codigo, detail=detalle)

    cambia_monto = cambios.get("monto") is not None and ciclo_pago.dinero(cambios["monto"]) != ciclo_pago.dinero(
        db_pago.monto
    )
    if cambia_monto:
        if db_pago.estado not in ("pendiente", "procesando"):
            _conflicto(f"No se puede cambiar el monto de un pago en estado '{db_pago.estado}'")
        if db_pago.pasarela == "stripe":
            _conflicto("El monto de un pago con pasarela no se puede cambiar: cancélalo y crea otro")
    if (cambia_monto or nuevo_estado == "pagado") and reserva is not None:
        try:
            ciclo_pago.exigir_reserva_pagable(reserva)
            ciclo_pago.validar_monto_contra_saldo(
                reserva, cambios["monto"] if cambia_monto else db_pago.monto, excluir_id_pago=db_pago.id_pago
            )
        except ErrorCobro as e:
            _conflicto(e.detail, e.status_code)
    if nuevo_estado == "pagado" and db_pago.pasarela == "stripe":
        _conflicto("Este pago lo aprueba la pasarela cuando confirma el cobro; no se marca a mano")
    if cambia_monto:
        db_pago.monto = ciclo_pago.dinero(cambios["monto"])
    if cambios.get("referencia") is not None:
        db_pago.referencia = cambios["referencia"]

    estado_reserva_antes = None
    if nuevo_estado:
        estado_reserva_antes = reserva.estado
        try:
            cambiar_estado_pago(
                db,
                db_pago,
                reserva,
                nuevo_estado,
                f"Pago #{db_pago.id_pago} marcado como '{nuevo_estado}' desde el panel por ${db_pago.monto:,.0f}",
                id_empleado=current_user.id_empleado,
            )
        except TransicionPagoInvalida as e:
            db.rollback()
            raise HTTPException(status_code=409, detail=str(e)) from e

    db.commit()
    db.refresh(db_pago)
    delete_pattern(PAGOS_CACHE_PATTERN)
    _invalidar_reservas()  # el estado de pago se ve en la tabla de Reservas
    delete_pattern("kpi:dashboard:resumen")
    if nuevo_estado and estado_reserva_antes != "confirmada" and reserva.estado == "confirmada":
        _notificar_confirmacion(reserva)
    return db_pago


@router.delete("/pagos/{pago_id}")
def delete_pago(pago_id: int, db: Session = Depends(get_db), admin_id: int = Depends(require_admin)):
    """Elimina un pago. Un pago aprobado (o con comprobante emitido) no se
    borra: es el registro de un dinero recibido y su trazabilidad debe
    quedar. Para revertir una venta se usa la cancelación de la reserva."""
    existente = PagoRepository.get_by_id(db, pago_id)
    if existente is None:
        # Antes respondía 200 "eliminado" aunque el pago no existiera (o fuera
        # de otra agencia): ahora 404, como el resto de recursos.
        raise HTTPException(status_code=404, detail="Pago no encontrado")
    if existente.estado == "pagado" or existente.numero_factura:
        raise HTTPException(
            status_code=409,
            detail="No se puede eliminar un pago aprobado o con comprobante emitido",
        )
    try:
        PagoRepository.delete(db, pago_id)
        delete_pattern(PAGOS_CACHE_PATTERN)
        _invalidar_reservas()
        # KPIs del dashboard dependen de reservas/pagos — invalida también su
        # caché corto (60s) para no mostrar cifras desactualizadas tras escribir.
        delete_pattern("kpi:dashboard:resumen")
        return {"message": "Pago eliminado exitosamente"}
    except NotFoundError as e:
        raise HTTPException(status_code=404, detail=e.detail) from e
    except Exception as e:
        logger.error(f"Error inesperado: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Error interno del servidor") from e


@router.get("/pagos/{pago_id}/comprobante")
def descargar_comprobante_pago(
    pago_id: int,
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(get_current_usuario),
    authorization: str | None = Header(None),
):
    """Comprobante de pago SOLO para el dueño de la reserva o el equipo.
    Antes el archivo quedaba público en /uploads/comprobantes/<archivo>
    (cualquiera con el enlace podía verlo); ahora esa ruta pública está
    bloqueada (ver main.py) y el archivo se sirve aquí, con sesión."""
    pago = db.query(Pago).filter(Pago.id_pago == pago_id).first()
    if not pago or not pago.comprobante_url:
        raise HTTPException(status_code=404, detail="Comprobante no encontrado")
    reserva_del_pago = ReservaRepository.get_by_id(db, pago.id_reserva)
    exigir_propietario_o_admin(current_user, reserva_del_pago.id_cliente if reserva_del_pago else None, authorization)
    cabeceras = {"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"}
    if image_storage.es_privado_cloudinary(pago.comprobante_url):
        try:
            contenido, formato = image_storage.leer_archivo_privado(pago.comprobante_url)
        except Exception as exc:
            logger.warning("No se pudo leer el comprobante privado del pago %s: %s", pago_id, exc)
            raise HTTPException(status_code=502, detail="No se pudo obtener el comprobante. Intenta de nuevo.") from exc
        tipo = "application/pdf" if formato == "pdf" else f"image/{'jpeg' if formato in ('jpg', 'jpeg') else formato}"
        return Response(
            content=contenido,
            media_type=tipo,
            headers={**cabeceras, "Content-Disposition": f'inline; filename="comprobante-pago-{pago_id}.{formato}"'},
        )
    if not pago.comprobante_url.startswith(f"{COMPROBANTES_PUBLIC_PREFIX}/"):
        raise HTTPException(status_code=404, detail="Comprobante no encontrado")
    nombre = os.path.basename(pago.comprobante_url)
    ruta = os.path.realpath(os.path.join(COMPROBANTES_UPLOAD_DIR, nombre))
    if not ruta.startswith(os.path.realpath(COMPROBANTES_UPLOAD_DIR) + os.sep) or not os.path.isfile(ruta):
        raise HTTPException(status_code=404, detail="Comprobante no encontrado")
    return FileResponse(
        ruta,
        filename=f"comprobante-pago-{pago_id}{os.path.splitext(nombre)[1]}",
        headers=cabeceras,
    )


@router.post("/pagos/{pago_id}/comprobante", response_model=PagoResponse)
async def subir_comprobante_pago(
    pago_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(get_usuario_verificado),
    authorization: str | None = Header(None),
):
    """Adjunta un comprobante externo (imagen o PDF) a un pago — por ejemplo
    el voucher de una transferencia Nequi que el cliente envía por fuera de
    la plataforma. Reemplaza el anterior si ya existía uno.

    Antes era exclusivo de admin; ahora el propio cliente dueño de la
    reserva también puede adjuntar su comprobante desde el checkout (ver
    NequiConfirmar.tsx) -- un asesor/admin lo revisa después para verificar
    el pago (ver confirmar_pago)."""
    pago = db.query(Pago).filter(Pago.id_pago == pago_id).first()
    if not pago:
        raise HTTPException(status_code=404, detail="Pago no encontrado")
    reserva_del_pago = ReservaRepository.get_by_id(db, pago.id_reserva)
    if not reserva_del_pago:
        raise HTTPException(status_code=404, detail="Reserva no encontrada")
    exigir_propietario_o_admin(current_user, reserva_del_pago.id_cliente, authorization)

    if file.content_type not in COMPROBANTES_TIPOS_PERMITIDOS:
        raise HTTPException(
            status_code=422,
            detail="Formato no soportado. Usa JPG, PNG, WEBP o PDF.",
        )

    contenido, extension = await validar_y_leer_archivo(
        file,
        tipos_permitidos=COMPROBANTES_TIPOS_PERMITIDOS,
        mensaje_tipo="Formato no soportado. Usa JPG, PNG, WEBP o PDF.",
        tamano_maximo_bytes=COMPROBANTES_TAMANO_MAXIMO_BYTES,
    )

    # Privado y persistente: Cloudinary autenticado en producción (el disco
    # de Render se borra en cada despliegue), disco local en desarrollo.
    try:
        referencia = image_storage.guardar_archivo_privado(
            contenido, "comprobantes", extension, COMPROBANTES_UPLOAD_DIR, COMPROBANTES_PUBLIC_PREFIX
        )
    except Exception as exc:
        logger.warning("No se pudo guardar el comprobante del pago %s: %s", pago_id, exc)
        raise HTTPException(status_code=502, detail="No se pudo guardar el comprobante. Intenta de nuevo.") from exc

    _borrar_comprobante_si_existe(pago.comprobante_url)

    pago.comprobante_url = referencia
    db.commit()
    db.refresh(pago)
    delete_pattern(PAGOS_CACHE_PATTERN)
    # KPIs del dashboard dependen de reservas/pagos — invalida también su
    # caché corto (60s) para no mostrar cifras desactualizadas tras escribir.
    delete_pattern("kpi:dashboard:resumen")
    return pago


@router.delete("/pagos/{pago_id}/comprobante", response_model=PagoResponse)
def eliminar_comprobante_pago(pago_id: int, db: Session = Depends(get_db), admin_id: int = Depends(require_admin)):
    """Quita el comprobante adjunto de un pago (por ejemplo si se subió por
    error o hay que reemplazarlo)."""
    pago = db.query(Pago).filter(Pago.id_pago == pago_id).first()
    if not pago:
        raise HTTPException(status_code=404, detail="Pago no encontrado")
    _borrar_comprobante_si_existe(pago.comprobante_url)
    pago.comprobante_url = None
    db.commit()
    db.refresh(pago)
    delete_pattern(PAGOS_CACHE_PATTERN)
    # KPIs del dashboard dependen de reservas/pagos — invalida también su
    # caché corto (60s) para no mostrar cifras desactualizadas tras escribir.
    delete_pattern("kpi:dashboard:resumen")
    return pago
