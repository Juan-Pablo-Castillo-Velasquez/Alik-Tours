import logging
from datetime import date

from fastapi import APIRouter, Depends, File, Header, HTTPException, Query, UploadFile
from sqlalchemy.orm import Session

from app.core.cache import delete_pattern, get_cached, set_cached
from app.core.database import get_db
from app.core.deps import usuario_es_staff
from app.core.exceptions import HotelDependencyError, NotFoundError
from app.core.file_validation import validar_y_leer_archivo
from app.core.image_storage import borrar_imagen, guardar_imagen
from app.core.security import require_admin
from app.models.hotel_model import Habitacion, Hotel, TipoHabitacion
from app.models.reserva_model import ReservaHabitacion
from app.repositories.hotel_repository import (
    CaracteristicaRepository,
    HabitacionRepository,
    HotelCaracteristicaRepository,
    HotelRepository,
    TipoHabitacionRepository,
)
from app.schemas.hotel_schema import (
    CaracteristicaCreate,
    CaracteristicaResponse,
    DestinoRealResponse,
    HabitacionCreate,
    HabitacionFechasOcupadas,
    HabitacionResponse,
    HabitacionUpdate,
    HotelCreate,
    HotelDetailResponse,
    HotelResponse,
    HotelUpdate,
    ImagenGaleriaResponse,
    ImagenHabitacionResponse,
    ImagenHabitacionUpdate,
    TipoHabitacionCreate,
    TipoHabitacionResponse,
)
from app.services import limites
from app.services.ciclo_pago import vencer_reservas_seguro

router = APIRouter(prefix="/api/hoteles", tags=["Hoteles"])

logger = logging.getLogger(__name__)

HOTELES_CACHE_PATTERN = "hoteles:*"  # listados y fichas (hoteles:detalle:*)

HOTEL_IMAGEN_TIPOS_PERMITIDOS = {"image/jpeg", "image/jpg", "image/png", "image/webp"}
HOTEL_IMAGEN_TAMANO_MAXIMO_BYTES = 5 * 1024 * 1024  # 5MB
HOTEL_IMAGEN_PUBLIC_PREFIX = "/uploads/hoteles"
# Galería de fotos (distinta de la portada) -- misma validación, carpeta
# propia para no mezclar portadas con fotos de galería en Cloudinary/disco.
HOTEL_GALERIA_PUBLIC_PREFIX = "/uploads/hoteles-galeria"
HABITACION_GALERIA_PUBLIC_PREFIX = "/uploads/habitaciones-galeria"
# Tope por habitación: una galería de habitación no necesita más.
MAX_FOTOS_HABITACION = 12


# ===================== HOTELES CRUD =====================


@router.get("/", response_model=list[HotelDetailResponse])
def get_hotels(
    skip: int = Query(0, ge=0),
    limit: int = Query(10, ge=1, le=300),
    fecha_checkin: date | None = Query(
        None, description="Filtra a hoteles con disponibilidad real desde esta fecha (requiere fecha_checkout)"
    ),
    fecha_checkout: date | None = Query(
        None, description="Filtra a hoteles con disponibilidad real hasta esta fecha (requiere fecha_checkin)"
    ),
    q: str | None = Query(None, max_length=100, description="Busca por nombre del hotel, ciudad o país"),
    todos: bool = Query(False, description="Incluye hoteles ocultos (solo staff)"),
    db: Session = Depends(get_db),
    authorization: str | None = Header(None),
):
    """Obtiene lista de hoteles. Cacheada 2 min (30s si se filtra por fechas,
    ya que esa disponibilidad cambia con cada reserva nueva) — es el endpoint
    más pesado del sitio público (home, listados) y del panel de admin
    (?limit=100), invalidado en cualquier escritura que cambie lo que
    devuelve (hotel, habitaciones, características o una reseña nueva — ver
    resena_route.py).

    fecha_checkin/fecha_checkout son opcionales y deben ir juntas: antes el
    buscador público las capturaba pero nunca las mandaba al backend, así
    que un hotel sin ninguna habitación libre para esas fechas aparecía
    igual en los resultados (bug real corregido en FASE G)."""
    if (fecha_checkin is None) != (fecha_checkout is None):
        raise HTTPException(status_code=400, detail="fecha_checkin y fecha_checkout deben enviarse juntas")
    if fecha_checkin and fecha_checkout and fecha_checkout <= fecha_checkin:
        raise HTTPException(status_code=400, detail="fecha_checkout debe ser posterior a fecha_checkin")

    q = (q or "").strip() or None
    todos = todos and usuario_es_staff(authorization)
    cache_key = f"hoteles:list:{skip}:{limit}:{fecha_checkin}:{fecha_checkout}:{(q or '').lower()}:{int(todos)}"
    cached = get_cached(cache_key)
    if cached is not None:
        return cached

    hoteles = HotelRepository.get_all(db, skip, limit, fecha_checkin, fecha_checkout, q=q, todos=todos)
    data = [_vista_publica(HotelDetailResponse.model_validate(h), todos).model_dump(mode="json") for h in hoteles]
    set_cached(cache_key, data, ttl_seconds=30 if fecha_checkin else 120)
    return data


@router.get("/disponibilidad-ciudad")
def hoteles_disponibles_en_ciudad(
    ciudad: str = Query(..., min_length=2, max_length=100),
    fecha_checkin: date = Query(...),
    fecha_checkout: date = Query(...),
    personas: int = Query(1, ge=1, le=50),
    db: Session = Depends(get_db),
):
    """Hoteles con habitaciones libres en una ciudad para unas fechas: lo usa
    "Agregar hotel" al reservar un vuelo (vuelo + hotel opcional). Devuelve
    solo lo necesario para elegir (sin fichas completas) y ordena por
    precio. Una habitación sirve si no está en mantenimiento, está publicada
    y no se cruza con otra reserva activa."""
    if fecha_checkout <= fecha_checkin:
        raise HTTPException(status_code=400, detail="fecha_checkout debe ser posterior a fecha_checkin")
    vencer_reservas_seguro(db)  # las reservas pendientes vencidas liberan su habitación
    cache_key = f"hoteles:combo:{ciudad.lower()}:{fecha_checkin}:{fecha_checkout}:{personas}"
    cached = get_cached(cache_key)
    if cached is not None:
        return cached
    from app.core.busqueda import coincide
    from app.models.reserva_model import Reserva

    ocupadas = (
        db.query(ReservaHabitacion.id_habitacion)
        .join(Reserva, Reserva.id_reserva == ReservaHabitacion.id_reserva)
        .filter(
            Reserva.estado.in_(["pendiente", "confirmada"]),
            ReservaHabitacion.fecha_checkin < fecha_checkout,
            ReservaHabitacion.fecha_checkout > fecha_checkin,
        )
    )
    hoteles = (
        db.query(Hotel)
        .filter(Hotel.publicado.is_(True), coincide(ciudad, Hotel.ciudad))
        .order_by(Hotel.nombre_hotel)
        .limit(30)
        .all()
    )
    noches = (fecha_checkout - fecha_checkin).days
    resultado = []
    for h in hoteles:
        libres = [hab for hab in h.habitaciones if hab.publicada and hab.estado != "mantenimiento"]
        ids_ocupadas = (
            {
                i
                for (i,) in ocupadas.filter(
                    ReservaHabitacion.id_habitacion.in_([x.id_habitacion for x in libres])
                ).all()
            }
            if libres
            else set()
        )
        libres = [x for x in libres if x.id_habitacion not in ids_ocupadas]
        if not libres:
            continue
        capacidad_total = sum((x.tipo_habitacion.capacidad_personas if x.tipo_habitacion else 0) for x in libres)
        if capacidad_total < personas:
            continue
        habs = sorted(
            [
                {
                    "id_habitacion": x.id_habitacion,
                    "nombre": x.nombre or (x.tipo_habitacion.nombre_tipo if x.tipo_habitacion else "Habitación"),
                    "tipo": x.tipo_habitacion.nombre_tipo if x.tipo_habitacion else None,
                    "capacidad_personas": x.tipo_habitacion.capacidad_personas if x.tipo_habitacion else None,
                    "precio_noche": float(x.precio_noche),
                    "total_estadia": float(x.precio_noche) * noches,
                    "desayuno_incluido": x.desayuno_incluido,
                    "imagen_url": x.imagenes[0].url if x.imagenes else None,
                }
                for x in libres
            ],
            key=lambda r: r["precio_noche"],
        )
        resultado.append(
            {
                "id_hotel": h.id_hotel,
                "nombre_hotel": h.nombre_hotel,
                "ciudad": h.ciudad,
                "estrellas": h.calificacion,
                "imagen_url": h.imagen_url,
                "calificacion_promedio": h.calificacion_promedio,
                "noches": noches,
                "desde": habs[0]["precio_noche"],
                "habitaciones": habs[:6],
            }
        )
    resultado.sort(key=lambda r: r["desde"])
    set_cached(cache_key, resultado, ttl_seconds=30)
    return resultado


# ===================== CATÁLOGO (estático) =====================
# OJO con el orden: estas rutas fijas ("/tipos-habitacion",
# "/caracteristicas") deben declararse ANTES de "/{hotel_id}" para que
# "/hoteles/tipos-habitacion" (con o sin barra final) no caiga en el
# path param dinámico y devuelva 422. FastAPI no re-intenta la siguiente
# ruta cuando falla la conversión a int del path param, así que un
# "hotel_id" literal falla siempre.


@router.get("/tipos-habitacion", response_model=list[TipoHabitacionResponse])
def get_tipos_habitacion(db: Session = Depends(get_db)):
    """Catálogo de tipos de habitación (Individual, Doble, Suite, etc.) —
    antes no existía ningún endpoint para listarlos, así que el admin no
    tenía forma de elegir uno al dar de alta una habitación nueva."""
    return TipoHabitacionRepository.get_all(db)


@router.post("/tipos-habitacion", response_model=TipoHabitacionResponse, status_code=201)
def create_tipo_habitacion(
    tipo: TipoHabitacionCreate,
    db: Session = Depends(get_db),
    admin_id: int = Depends(require_admin),
):
    """Crea un nuevo tipo de habitación"""
    return TipoHabitacionRepository.create(db, tipo.model_dump())


@router.get("/caracteristicas", response_model=list[CaracteristicaResponse])
def get_caracteristicas(db: Session = Depends(get_db)):
    """Obtiene todas las características disponibles"""
    return CaracteristicaRepository.get_all(db)


@router.post("/caracteristicas", response_model=CaracteristicaResponse, status_code=201)
def create_caracteristica(
    caracteristica: CaracteristicaCreate,
    db: Session = Depends(get_db),
    admin_id: int = Depends(require_admin),
):
    """Crea una nueva característica"""
    return CaracteristicaRepository.create(db, caracteristica.model_dump())


@router.get("/destinos-sugeridos", response_model=list[DestinoRealResponse])
def get_destinos_sugeridos(
    q: str = Query("", description="Texto escrito por el usuario en el buscador"),
    limit: int = Query(8, ge=1, le=20),
    db: Session = Depends(get_db),
):
    """Sugerencias de destino para el buscador (SearchBar.tsx), respaldadas
    por hoteles reales -- ver HotelRepository.get_destinos_reales. Antes el
    buscador usaba GET /destinos/sugerencias (catálogo de servicios/
    actividades, sin relación con los hoteles), pudiendo sugerir una ciudad
    sin ningún hotel ni paquete real. No se cachea: es una sola consulta
    agrupada, liviana, y así un hotel nuevo aparece de inmediato en las
    sugerencias sin esperar un TTL."""
    filas = HotelRepository.get_destinos_reales(db, q, limit)
    return [{"ciudad": ciudad, "pais": pais, "total_hoteles": total} for ciudad, pais, total in filas]


# ===================== HOTELES CRUD =====================


def _vista_publica(detalle: HotelDetailResponse, staff: bool) -> HotelDetailResponse:
    """Al público no se le muestran habitaciones ocultas."""
    if not staff:
        detalle.habitaciones = [h for h in detalle.habitaciones if h.publicada]
    return detalle


@router.get("/{hotel_id}", response_model=HotelDetailResponse)
def get_hotel(hotel_id: int, db: Session = Depends(get_db), authorization: str | None = Header(None)):
    """Obtiene detalles completos de un hotel con sus habitaciones y características"""
    staff = usuario_es_staff(authorization)
    # Solo se cachea la vista pública (la del panel debe verse siempre al
    # día). Se invalida con HOTELES_CACHE_PATTERN en cualquier escritura.
    cache_key = f"hoteles:detalle:{hotel_id}"
    if not staff:
        cached = get_cached(cache_key)
        if cached is not None:
            return cached
    hotel = HotelRepository.get_by_id_completo(db, hotel_id)
    if not hotel or (not hotel.publicado and not staff):
        raise HTTPException(status_code=404, detail="Hotel no encontrado")
    data = _vista_publica(HotelDetailResponse.model_validate(hotel), staff).model_dump(mode="json")
    if not staff:
        set_cached(cache_key, data, ttl_seconds=300)
    return data


@router.get("/{hotel_id}/fechas-ocupadas", response_model=list[HabitacionFechasOcupadas])
def get_fechas_ocupadas(hotel_id: int, db: Session = Depends(get_db)):
    """Fechas ya reservadas (reservas activas) de cada habitación del hotel
    — para que el cliente vea disponibilidad real antes de elegir fechas.
    Nunca expone quién reservó, solo los rangos. No se cachea: la
    disponibilidad cambia con cada reserva nueva y esta consulta es liviana
    (una sola query, sin N+1)."""
    vencer_reservas_seguro(db)
    fechas_por_habitacion = HotelRepository.get_fechas_ocupadas(db, hotel_id)
    return [{"id_habitacion": id_hab, "rangos": rangos} for id_hab, rangos in fechas_por_habitacion.items()]


@router.post("/", response_model=HotelResponse, status_code=201)
def create_hotel(hotel: HotelCreate, db: Session = Depends(get_db), admin_id: int = Depends(require_admin)):
    """Crea un hotel y, opcionalmente, sus habitaciones en UNA transacción:
    si cualquier habitación es inválida (tipo inexistente, número repetido)
    no se guarda nada -- nunca queda un hotel a medio crear. Antes las
    habitaciones solo se podían agregar una por una después de crear el
    hotel."""
    limites.exigir_limite(db, "max_productos")
    datos = hotel.model_dump(exclude={"habitaciones", "servicios"})
    if datos.get("publicado") is None:
        datos.pop("publicado", None)  # por defecto: publicado
    habitaciones = hotel.habitaciones or []

    tipos_validos = {t.id_tipo_habitacion for t in db.query(TipoHabitacion.id_tipo_habitacion).all()}
    invalidos = sorted({h.id_tipo_habitacion for h in habitaciones} - tipos_validos)
    if invalidos:
        raise HTTPException(status_code=422, detail=f"Tipo de habitación inexistente: {invalidos}")

    try:
        nuevo = Hotel(**datos)
        db.add(nuevo)
        db.flush()
        for h in habitaciones:
            db.add(Habitacion(id_hotel=nuevo.id_hotel, **h.model_dump()))
        if hotel.servicios:
            HotelRepository.sync_servicios(db, nuevo.id_hotel, [s.model_dump() for s in hotel.servicios])
        db.commit()
    except Exception as e:
        db.rollback()
        logger.error(f"No se pudo crear el hotel: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="No se pudo crear el hotel; no se guardó ningún dato") from e
    db.refresh(nuevo)
    delete_pattern(HOTELES_CACHE_PATTERN)
    return nuevo


@router.put("/{hotel_id}", response_model=HotelResponse)
def update_hotel(
    hotel_id: int, hotel: HotelUpdate, db: Session = Depends(get_db), admin_id: int = Depends(require_admin)
):
    """Actualiza un hotel existente"""
    db_hotel = HotelRepository.get_by_id(db, hotel_id)
    if not db_hotel:
        raise HTTPException(status_code=404, detail="Hotel no encontrado")
    actualizado = HotelRepository.update(db, hotel_id, hotel.model_dump(exclude_unset=True))
    delete_pattern(HOTELES_CACHE_PATTERN)
    return actualizado


@router.post("/{hotel_id}/imagen", response_model=HotelResponse)
async def subir_imagen_hotel(
    hotel_id: int,
    imagen: UploadFile = File(...),
    db: Session = Depends(get_db),
    admin_id: int = Depends(require_admin),
):
    """Sube/reemplaza la foto principal del hotel. Antes Hotel no tenía
    ningún campo de imagen real: el frontend mostraba la misma foto de
    stock por ciudad para todos sus hoteles (ver CITY_IMAGES en
    HotelCard.tsx/HotelDetail.tsx, que se mantiene como respaldo para los
    que todavía no tienen foto propia). Usa el mismo almacenamiento que
    fotos de perfil/banners (Cloudinary si está configurado, disco local
    si no — ver app/core/image_storage.py)."""
    hotel = HotelRepository.get_by_id(db, hotel_id)
    if not hotel:
        raise HTTPException(status_code=404, detail="Hotel no encontrado")

    contenido, extension = await validar_y_leer_archivo(
        imagen,
        tipos_permitidos=HOTEL_IMAGEN_TIPOS_PERMITIDOS,
        mensaje_tipo="Formato de imagen no soportado. Usa JPG, PNG o WEBP.",
        tamano_maximo_bytes=HOTEL_IMAGEN_TAMANO_MAXIMO_BYTES,
    )

    nueva_url = guardar_imagen(contenido, extension, carpeta="hoteles", public_path_prefix=HOTEL_IMAGEN_PUBLIC_PREFIX)
    # Igual que en usuario_route.py: primero se guarda la foto nueva, y
    # solo si eso funciona se borra la anterior.
    borrar_imagen(hotel.imagen_url, carpeta="hoteles", public_path_prefix=HOTEL_IMAGEN_PUBLIC_PREFIX)
    hotel.imagen_url = nueva_url
    db.commit()
    db.refresh(hotel)
    delete_pattern(HOTELES_CACHE_PATTERN)
    return hotel


@router.get("/{hotel_id}/similares", response_model=list[HotelDetailResponse])
def get_hoteles_similares(
    hotel_id: int,
    limit: int = Query(6, ge=1, le=12),
    db: Session = Depends(get_db),
):
    """Hoteles de la misma ciudad (excluyendo este) para la sección
    "también te puede interesar" de la ficha de hotel -- ver
    HotelRepository.get_similares. Vacío (nunca un 404) si el hotel no
    tiene ciudad o no hay otro hotel real en la misma ciudad."""
    return HotelRepository.get_similares(db, hotel_id, limit)


@router.post("/{hotel_id}/galeria", response_model=ImagenGaleriaResponse, status_code=201)
async def subir_foto_galeria_hotel(
    hotel_id: int,
    imagen: UploadFile = File(...),
    db: Session = Depends(get_db),
    admin_id: int = Depends(require_admin),
):
    """Agrega una foto a la galería del hotel (distinta de la portada, ver
    subir_imagen_hotel arriba) -- antes Hotel no tenía forma de guardar más
    de una imagen real, ver ImagenHotel en hotel_model.py."""
    hotel = HotelRepository.get_by_id(db, hotel_id)
    if not hotel:
        raise HTTPException(status_code=404, detail="Hotel no encontrado")

    contenido, extension = await validar_y_leer_archivo(
        imagen,
        tipos_permitidos=HOTEL_IMAGEN_TIPOS_PERMITIDOS,
        mensaje_tipo="Formato de imagen no soportado. Usa JPG, PNG o WEBP.",
        tamano_maximo_bytes=HOTEL_IMAGEN_TAMANO_MAXIMO_BYTES,
    )
    url = guardar_imagen(
        contenido, extension, carpeta="hoteles-galeria", public_path_prefix=HOTEL_GALERIA_PUBLIC_PREFIX
    )
    nueva = HotelRepository.add_imagen_galeria(db, hotel_id, url)
    delete_pattern(HOTELES_CACHE_PATTERN)
    return nueva


@router.delete("/{hotel_id}/galeria/{id_imagen}")
def borrar_foto_galeria_hotel(
    hotel_id: int,
    id_imagen: int,
    db: Session = Depends(get_db),
    admin_id: int = Depends(require_admin),
):
    """Elimina una foto de la galería del hotel (y su archivo real, en
    Cloudinary o disco local según corresponda)."""
    imagen = HotelRepository.get_imagen_galeria(db, hotel_id, id_imagen)
    if not imagen:
        raise HTTPException(status_code=404, detail="Imagen no encontrada")
    borrar_imagen(imagen.url, carpeta="hoteles-galeria", public_path_prefix=HOTEL_GALERIA_PUBLIC_PREFIX)
    HotelRepository.delete_imagen_galeria(db, imagen)
    delete_pattern(HOTELES_CACHE_PATTERN)
    return {"message": "Imagen eliminada de la galería"}


@router.delete("/{hotel_id}")
def delete_hotel(hotel_id: int, db: Session = Depends(get_db), admin_id: int = Depends(require_admin)):
    """Elimina un hotel"""
    try:
        resultado = HotelRepository.delete(db, hotel_id)
        delete_pattern(HOTELES_CACHE_PATTERN)
        return resultado
    except NotFoundError as e:
        raise HTTPException(status_code=404, detail=e.detail) from e
    except HotelDependencyError as e:
        raise HTTPException(status_code=409, detail=e.detail) from e
    except Exception as e:
        logger.error(f"Error inesperado: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Error interno del servidor") from e


# ===================== HABITACIONES CRUD =====================


@router.get("/{hotel_id}/habitaciones", response_model=list[HabitacionResponse])
def get_habitaciones(
    hotel_id: int, skip: int = Query(0, ge=0), limit: int = Query(10, ge=1, le=100), db: Session = Depends(get_db)
):
    """Obtiene habitaciones de un hotel.

    Se cachea 60 s en Redis (lo piden la ficha del hotel y el checkout en
    cada visita); cualquier escritura de hoteles o habitaciones lo invalida
    con HOTELES_CACHE_PATTERN."""
    cache_key = f"hoteles:habitaciones:{hotel_id}:{skip}:{limit}"
    cached = get_cached(cache_key)
    if cached is not None:
        return cached
    hotel = HotelRepository.get_by_id(db, hotel_id)
    if not hotel:
        raise HTTPException(status_code=404, detail="Hotel no encontrado")
    data = [
        HabitacionResponse.model_validate(h).model_dump(mode="json")
        for h in HabitacionRepository.get_all(db, hotel_id, skip, limit)
    ]
    set_cached(cache_key, data, ttl_seconds=60)
    return data


@router.get("/{hotel_id}/habitaciones/disponibles", response_model=list[HabitacionResponse])
def get_habitaciones_disponibles(
    hotel_id: int, skip: int = Query(0, ge=0), limit: int = Query(10, ge=1, le=100), db: Session = Depends(get_db)
):
    """Obtiene habitaciones disponibles de un hotel"""
    vencer_reservas_seguro(db)
    hotel = HotelRepository.get_by_id(db, hotel_id)
    if not hotel:
        raise HTTPException(status_code=404, detail="Hotel no encontrado")
    return HabitacionRepository.get_disponibles(db, hotel_id, skip, limit)


@router.get("/habitaciones/{habitacion_id}", response_model=HabitacionResponse)
def get_habitacion(habitacion_id: int, db: Session = Depends(get_db)):
    """Obtiene detalles de una habitación (cache de 60 s, ver get_habitaciones)."""
    cache_key = f"hoteles:habitacion:{habitacion_id}"
    cached = get_cached(cache_key)
    if cached is not None:
        return cached
    habitacion = HabitacionRepository.get_by_id(db, habitacion_id)
    if not habitacion:
        raise HTTPException(status_code=404, detail="Habitación no encontrada")
    data = HabitacionResponse.model_validate(habitacion).model_dump(mode="json")
    set_cached(cache_key, data, ttl_seconds=60)
    return data


@router.post("/{hotel_id}/habitaciones", response_model=HabitacionResponse, status_code=201)
def create_habitacion(
    hotel_id: int,
    habitacion: HabitacionCreate,
    db: Session = Depends(get_db),
    admin_id: int = Depends(require_admin),
):
    """Crea una nueva habitación en un hotel"""
    hotel = HotelRepository.get_by_id(db, hotel_id)
    if not hotel:
        raise HTTPException(status_code=404, detail="Hotel no encontrado")

    existente = HabitacionRepository.get_by_hotel_and_number(db, hotel_id, habitacion.numero_habitacion)
    if existente:
        # 409 Conflict (antes 400): el dato es válido, choca con uno guardado.
        raise HTTPException(status_code=409, detail="Ya existe habitación con ese número")

    habitacion_data = habitacion.model_dump()
    habitacion_data["id_hotel"] = hotel_id
    nueva = HabitacionRepository.create(db, habitacion_data)
    delete_pattern(HOTELES_CACHE_PATTERN)  # cambia Hotel.habitaciones en el listado
    return nueva


@router.put("/habitaciones/{habitacion_id}", response_model=HabitacionResponse)
def update_habitacion(
    habitacion_id: int,
    habitacion: HabitacionUpdate,
    db: Session = Depends(get_db),
    admin_id: int = Depends(require_admin),
):
    """Actualiza una habitación existente"""
    db_habitacion = HabitacionRepository.get_by_id(db, habitacion_id)
    if not db_habitacion:
        raise HTTPException(status_code=404, detail="Habitación no encontrada")
    # Hallazgo (bootcamp, semana 4): renombrar una habitación con el número
    # de otra del mismo hotel violaba UNIQUE (id_hotel, numero_habitacion) y
    # respondía 500. Se valida antes, igual que al crear.
    nuevo_numero = habitacion.numero_habitacion
    if (
        nuevo_numero is not None
        and nuevo_numero != db_habitacion.numero_habitacion
        and HabitacionRepository.get_by_hotel_and_number(db, db_habitacion.id_hotel, nuevo_numero)
    ):
        raise HTTPException(status_code=409, detail="Ya existe habitación con ese número")
    # El panel también permite cambiar el tipo (Doble -> Suite...).
    if (
        habitacion.id_tipo_habitacion is not None
        and not db.query(TipoHabitacion).filter_by(id_tipo_habitacion=habitacion.id_tipo_habitacion).first()
    ):
        raise HTTPException(status_code=404, detail="Tipo de habitación no encontrado")
    actualizada = HabitacionRepository.update(db, habitacion_id, habitacion.model_dump(exclude_unset=True))
    delete_pattern(HOTELES_CACHE_PATTERN)
    return actualizada


@router.post("/habitaciones/{habitacion_id}/imagenes", response_model=ImagenHabitacionResponse, status_code=201)
async def subir_foto_habitacion(
    habitacion_id: int,
    imagen: UploadFile = File(...),
    db: Session = Depends(get_db),
    admin_id: int = Depends(require_admin),
):
    """Agrega una foto propia a la habitación (se ve en "Ver detalles" de
    la ficha del hotel)."""
    habitacion = HabitacionRepository.get_by_id(db, habitacion_id)
    if not habitacion:
        raise HTTPException(status_code=404, detail="Habitación no encontrada")
    if len(habitacion.imagenes) >= MAX_FOTOS_HABITACION:
        raise HTTPException(status_code=409, detail=f"Una habitación puede tener hasta {MAX_FOTOS_HABITACION} fotos")
    contenido, extension = await validar_y_leer_archivo(
        imagen,
        tipos_permitidos=HOTEL_IMAGEN_TIPOS_PERMITIDOS,
        mensaje_tipo="Formato de imagen no soportado. Usa JPG, PNG o WEBP.",
        tamano_maximo_bytes=HOTEL_IMAGEN_TAMANO_MAXIMO_BYTES,
    )
    url = guardar_imagen(
        contenido, extension, carpeta="habitaciones-galeria", public_path_prefix=HABITACION_GALERIA_PUBLIC_PREFIX
    )
    nueva = HotelRepository.add_imagen_habitacion(db, habitacion_id, url)
    delete_pattern(HOTELES_CACHE_PATTERN)
    return nueva


@router.patch("/habitaciones/{habitacion_id}/imagenes/{id_imagen}", response_model=ImagenHabitacionResponse)
def editar_foto_habitacion(
    habitacion_id: int,
    id_imagen: int,
    cambios: ImagenHabitacionUpdate,
    db: Session = Depends(get_db),
    admin_id: int = Depends(require_admin),
):
    """Pie de foto y/o marcarla como portada de la habitación."""
    imagen = HotelRepository.get_imagen_habitacion(db, habitacion_id, id_imagen)
    if not imagen:
        raise HTTPException(status_code=404, detail="Imagen no encontrada")
    actualizada = HotelRepository.actualizar_imagen_habitacion(
        db,
        imagen,
        descripcion=cambios.descripcion,
        portada=cambios.portada,
        cambiar_descripcion="descripcion" in cambios.model_fields_set,
    )
    delete_pattern(HOTELES_CACHE_PATTERN)
    return actualizada


@router.delete("/habitaciones/{habitacion_id}/imagenes/{id_imagen}")
def borrar_foto_habitacion(
    habitacion_id: int,
    id_imagen: int,
    db: Session = Depends(get_db),
    admin_id: int = Depends(require_admin),
):
    imagen = HotelRepository.get_imagen_habitacion(db, habitacion_id, id_imagen)
    if not imagen:
        raise HTTPException(status_code=404, detail="Imagen no encontrada")
    borrar_imagen(imagen.url, carpeta="habitaciones-galeria", public_path_prefix=HABITACION_GALERIA_PUBLIC_PREFIX)
    db.delete(imagen)
    db.commit()
    delete_pattern(HOTELES_CACHE_PATTERN)
    return {"message": "Foto de la habitación eliminada"}


@router.delete("/habitaciones/{habitacion_id}")
def delete_habitacion(habitacion_id: int, db: Session = Depends(get_db), admin_id: int = Depends(require_admin)):
    """Elimina una habitación"""
    # Hallazgo (bootcamp, semana 4): una habitación con reservas se intentaba
    # borrar igual y terminaba en 500 (llave foránea de reserva_habitaciones).
    # El historial de reservas no se puede perder: se responde 409.
    reservas = db.query(ReservaHabitacion).filter(ReservaHabitacion.id_habitacion == habitacion_id).count()
    if reservas:
        raise HTTPException(
            status_code=409,
            detail=f"No se puede eliminar la habitación porque tiene {reservas} reserva(s) asociada(s).",
        )
    try:
        eliminada = HabitacionRepository.delete(db, habitacion_id)
        # Hallazgo (bootcamp, semana 4): el repositorio devuelve None si el
        # id no existe, y la ruta respondía 200 "eliminada" de todas formas.
        if eliminada is None:
            raise NotFoundError("Habitación no encontrada")
        delete_pattern(HOTELES_CACHE_PATTERN)
        return {"message": "Habitación eliminada exitosamente"}
    except NotFoundError as e:
        raise HTTPException(status_code=404, detail=e.detail) from e
    except Exception as e:
        logger.error(f"Error inesperado: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Error interno del servidor") from e


# ===================== CARACTERÍSTICAS DEL HOTEL =====================
# Los catálogos estáticos (GET/POST /tipos-habitacion y /caracteristicas)
# viven arriba, en la sección "CATÁLOGO", antes de /{hotel_id} — ver nota
# de orden de rutas al inicio del archivo.


@router.post("/{hotel_id}/caracteristicas/{caracteristica_id}")
def add_caracteristica_hotel(
    hotel_id: int,
    caracteristica_id: int,
    disponible: bool = True,
    db: Session = Depends(get_db),
    admin_id: int = Depends(require_admin),
):
    """Añade una característica a un hotel"""
    hotel = HotelRepository.get_by_id(db, hotel_id)
    if not hotel:
        raise HTTPException(status_code=404, detail="Hotel no encontrado")

    caracteristica = CaracteristicaRepository.get_by_id(db, caracteristica_id)
    if not caracteristica:
        raise HTTPException(status_code=404, detail="Característica no encontrada")

    resultado = HotelCaracteristicaRepository.add_caracteristica(db, hotel_id, caracteristica_id, disponible)
    delete_pattern(HOTELES_CACHE_PATTERN)
    return resultado


@router.delete("/{hotel_id}/caracteristicas/{caracteristica_id}")
def remove_caracteristica_hotel(
    hotel_id: int,
    caracteristica_id: int,
    db: Session = Depends(get_db),
    admin_id: int = Depends(require_admin),
):
    """Elimina una característica de un hotel"""
    HotelCaracteristicaRepository.remove_caracteristica(db, hotel_id, caracteristica_id)
    delete_pattern(HOTELES_CACHE_PATTERN)
    return {"message": "Característica eliminada del hotel"}
