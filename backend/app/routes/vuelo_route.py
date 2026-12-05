"""Ofertas aéreas gestionadas por la agencia.

No hay integración con aerolíneas ni GDS: todo lo que aparece aquí lo
registró el admin con lo que le confirmó el proveedor. La vista pública lo
presenta como "oferta gestionada por la agencia", nunca como
disponibilidad aérea en tiempo real.
"""

import logging
from datetime import date
from datetime import time as _time

from fastapi import APIRouter, Depends, File, Header, HTTPException, Query, UploadFile
from fastapi.encoders import jsonable_encoder
from pydantic import ValidationError as PydanticValidationError
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.core.busqueda import coincide, normalizar_texto
from app.core.cache import delete_pattern, get_cached, set_cached
from app.core.database import get_db
from app.core.deps import usuario_es_staff
from app.core.file_validation import validar_y_leer_archivo
from app.core.image_storage import borrar_imagen, guardar_imagen
from app.core.security import require_admin, require_empleado
from app.models.reserva_model import Reserva
from app.models.vuelo_model import OfertaVuelo, PaqueteVuelo
from app.schemas.vuelo_schema import (
    BusquedaVuelosPublica,
    EstadoOfertaUpdate,
    LugaresVuelo,
    OfertasVueloPagina,
    OfertaVueloAdmin,
    OfertaVueloCreate,
    OfertaVueloResponse,
    OfertaVueloUpdate,
    PasajeroOferta,
    ReservaDeOferta,
)
from app.services import limites
from app.services.cotizacion_service import ESTADOS_ACTIVOS, sillas_usadas

logger = logging.getLogger(__name__)

# Módulo del plan (docs/API-SAAS.md §2.2): sin "modulo_vuelos" toda la API
# responde 403 modulo_no_incluido.
router = APIRouter(
    prefix="/api/vuelos", tags=["Vuelos"], dependencies=[Depends(limites.requiere_modulo("modulo_vuelos"))]
)

IMAGEN_TIPOS = {"image/jpeg", "image/jpg", "image/png", "image/webp"}
IMAGEN_MAX_BYTES = 5 * 1024 * 1024
IMAGEN_PREFIX = "/uploads/vuelos"


def _enriquecer(db: Session, oferta: OfertaVuelo, *, admin: bool = False) -> dict:
    datos = OfertaVueloResponse.model_validate(oferta).model_dump()
    usadas = sillas_usadas(db, oferta.id_oferta)
    datos["cupos_usados"] = usadas
    datos["cupos_disponibles"] = None if oferta.cupos is None else max(oferta.cupos - usadas, 0)
    if admin:
        datos["reservas_activas"] = (
            db.query(func.count(Reserva.id_reserva))
            .filter(Reserva.id_oferta_vuelo == oferta.id_oferta, Reserva.estado.in_(ESTADOS_ACTIVOS))
            .scalar()
            or 0
        )
        datos["paquetes"] = [
            {"id_paquete": pv.id_paquete, "nombre_paquete": pv.paquete.nombre_paquete}
            for pv in oferta.paquete_vuelos
            if pv.paquete
        ]
    return datos


# Búsqueda sin tildes ni mayúsculas: "bogota" encuentra "Bogotá" y "SAN
# ANDRES" encuentra "San Andrés". translate() existe en PostgreSQL; las
# pruebas con SQLite registran una equivalente (tests/conftest.py).


def _filtrar(q, *, origen, destino, fecha_desde, fecha_hasta, aerolinea, texto=None):
    if origen:
        q = q.filter(
            coincide(
                origen,
                OfertaVuelo.origen_ciudad,
                OfertaVuelo.origen_iata,
                OfertaVuelo.origen_pais,
                OfertaVuelo.origen_aeropuerto,
            )
        )
    if destino:
        q = q.filter(
            coincide(
                destino,
                OfertaVuelo.destino_ciudad,
                OfertaVuelo.destino_iata,
                OfertaVuelo.destino_pais,
                OfertaVuelo.destino_aeropuerto,
            )
        )
    if fecha_desde:
        q = q.filter(OfertaVuelo.fecha_salida >= fecha_desde)
    if fecha_hasta:
        q = q.filter(OfertaVuelo.fecha_salida <= fecha_hasta)
    if aerolinea:
        q = q.filter(coincide(aerolinea, OfertaVuelo.aerolinea))
    if texto:
        like = f"%{texto.strip()}%"
        q = q.filter(
            or_(
                OfertaVuelo.titulo.ilike(like),
                OfertaVuelo.codigo_referencia.ilike(like),
                OfertaVuelo.numero_vuelo.ilike(like),
            )
        )
    return q


# ----------------------------- Público -----------------------------


@router.get("", response_model=list[OfertaVueloResponse])
def listar_ofertas_publicas(
    origen: str | None = Query(None, max_length=100),
    destino: str | None = Query(None, max_length=100),
    fecha_desde: date | None = None,
    fecha_hasta: date | None = None,
    aerolinea: str | None = Query(None, max_length=100),
    solo_independientes: bool = False,
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    """Ofertas publicadas y vigentes (salida desde hoy). Cacheado 60 s
    (cada oferta calcula sus sillas usadas: sin caché eran 1 + N consultas
    por visita a /vuelos). Se invalida al crear/editar/borrar ofertas."""
    cache_key = (
        f"vuelos:publicas:{(origen or '').lower()}:{(destino or '').lower()}:{fecha_desde}:{fecha_hasta}:"
        f"{(aerolinea or '').lower()}:{int(solo_independientes)}:{skip}:{limit}"
    )
    cached = get_cached(cache_key)
    if cached is not None:
        return cached
    hoy = date.today()
    q = db.query(OfertaVuelo).filter(
        OfertaVuelo.estado == "publicada",
        OfertaVuelo.fecha_salida >= hoy,
        or_(OfertaVuelo.vigencia_hasta.is_(None), OfertaVuelo.vigencia_hasta >= hoy),
    )
    if solo_independientes:
        q = q.filter(OfertaVuelo.venta_independiente.is_(True))
    q = _filtrar(
        q, origen=origen, destino=destino, fecha_desde=fecha_desde, fecha_hasta=fecha_hasta, aerolinea=aerolinea
    )
    ofertas = q.order_by(OfertaVuelo.fecha_salida, OfertaVuelo.id_oferta).offset(skip).limit(limit).all()
    data = jsonable_encoder([_enriquecer(db, o) for o in ofertas])
    set_cached(cache_key, data, ttl_seconds=60)
    return data


ORDENES_VUELOS = {
    "fecha": (OfertaVuelo.fecha_salida.asc(), OfertaVuelo.hora_salida.asc()),
    "precio": (OfertaVuelo.precio_adulto.asc(), OfertaVuelo.fecha_salida.asc()),
    "precio_desc": (OfertaVuelo.precio_adulto.desc(), OfertaVuelo.fecha_salida.asc()),
}


def _ofertas_vigentes(db: Session):
    hoy = date.today()
    return db.query(OfertaVuelo).filter(
        OfertaVuelo.estado == "publicada",
        OfertaVuelo.venta_independiente.is_(True),
        OfertaVuelo.fecha_salida >= hoy,
        or_(OfertaVuelo.vigencia_hasta.is_(None), OfertaVuelo.vigencia_hasta >= hoy),
    )


@router.get("/lugares", response_model=LugaresVuelo)
def lugares_de_vuelos(db: Session = Depends(get_db)):
    """Ciudades, aeropuertos y aerolíneas de las ofertas vigentes: el buscador
    los usa para sugerir mientras se escribe (sin tildes, por código IATA,
    país o aeropuerto) y para mostrar solo destinos que sí tienen vuelos.
    Cacheado 5 minutos."""
    cached = get_cached("vuelos:lugares")
    if cached is not None:
        return cached
    lugares: dict[str, dict] = {}

    def sumar(ciudad, pais, iata, aeropuerto, campo):
        if not ciudad:
            return
        clave = (iata or ciudad).strip().upper()
        lugar = lugares.setdefault(
            clave,
            {
                "ciudad": ciudad.strip(),
                "pais": pais,
                "iata": (iata or None),
                "aeropuerto": aeropuerto,
                "salidas": 0,
                "llegadas": 0,
            },
        )
        lugar["pais"] = lugar["pais"] or pais
        lugar["aeropuerto"] = lugar["aeropuerto"] or aeropuerto
        lugar[campo] += 1

    rutas: set[tuple[str, str]] = set()
    aerolineas: dict[str, int] = {}
    for o in _ofertas_vigentes(db).all():
        sumar(o.origen_ciudad, o.origen_pais, o.origen_iata, o.origen_aeropuerto, "salidas")
        sumar(o.destino_ciudad, o.destino_pais, o.destino_iata, o.destino_aeropuerto, "llegadas")
        rutas.add((o.origen_ciudad.strip(), o.destino_ciudad.strip()))
        if o.aerolinea and o.aerolinea.strip():
            aerolineas[o.aerolinea.strip()] = aerolineas.get(o.aerolinea.strip(), 0) + 1

    data = jsonable_encoder(
        {
            "lugares": sorted(lugares.values(), key=lambda x: (-(x["salidas"] + x["llegadas"]), x["ciudad"])),
            "aerolineas": [
                {"nombre": n, "total": c} for n, c in sorted(aerolineas.items(), key=lambda x: (-x[1], x[0]))
            ],
            "rutas": sorted([list(r) for r in rutas]),
        }
    )
    set_cached("vuelos:lugares", data, ttl_seconds=300)
    return data


FRANJAS = {
    "madrugada": ("Madrugada", 0, 6),
    "manana": ("Mañana", 6, 12),
    "tarde": ("Tarde", 12, 18),
    "noche": ("Noche", 18, 24),
}
ETIQUETAS_CLASE = {
    "economica": "Económica",
    "premium_economy": "Premium economy",
    "ejecutiva": "Ejecutiva",
    "primera": "Primera clase",
}


def _lista(valor: str | None) -> list[str]:
    return [x.strip() for x in (valor or "").split(",") if x.strip()]


def _franja_de(hora) -> str | None:
    if hora is None:
        return None
    for clave, (_, desde, hasta) in FRANJAS.items():
        if desde <= hora.hour < hasta:
            return clave
    return None


def _tiene_equipaje(texto: str | None) -> bool:
    t = (texto or "").strip().lower()
    return bool(t) and not t.startswith("no ") and t not in {"no", "sin equipaje", "no incluido", "no incluida"}


def _facetas_ruta(ofertas: list[OfertaVuelo]) -> dict:
    """Conteos y precios mínimos de cada opción de filtro sobre la ruta."""
    precios = [float(o.precio_adulto) for o in ofertas]

    def agrupar(clave_fn, etiqueta_fn, orden=None):
        grupos: dict[str, list[float]] = {}
        for o in ofertas:
            clave = clave_fn(o)
            if clave is None:
                continue
            grupos.setdefault(clave, []).append(float(o.precio_adulto))
        claves = orden if orden else sorted(grupos, key=lambda k: (min(grupos[k]), k))
        return [
            {"clave": k, "nombre": etiqueta_fn(k), "total": len(grupos[k]), "precio_min": min(grupos[k])}
            for k in claves
            if k in grupos
        ]

    histograma = []
    if precios:
        bajo, alto = min(precios), max(precios)
        if alto > bajo:
            n = 12
            ancho = (alto - bajo) / n
            cuentas = [0] * n
            for p in precios:
                cuentas[min(int((p - bajo) / ancho), n - 1)] += 1
            histograma = [
                {"desde": round(bajo + i * ancho), "hasta": round(bajo + (i + 1) * ancho), "total": c}
                for i, c in enumerate(cuentas)
            ]
    directos = [float(o.precio_adulto) for o in ofertas if o.escalas == 0]
    return {
        "aerolineas": agrupar(lambda o: (o.aerolinea or "").strip() or None, lambda k: k),
        "escalas": agrupar(
            lambda o: None if o.escalas is None else str(min(o.escalas, 2)),
            lambda k: {"0": "Directo", "1": "1 escala", "2": "2 o más escalas"}[k],
            orden=["0", "1", "2"],
        ),
        "franjas": agrupar(lambda o: _franja_de(o.hora_salida), lambda k: FRANJAS[k][0], orden=list(FRANJAS)),
        "clases": agrupar(lambda o: o.clase, lambda k: ETIQUETAS_CLASE.get(k, k), orden=list(ETIQUETAS_CLASE)),
        "trayectos": agrupar(
            lambda o: o.tipo_trayecto if o.tipo_trayecto in ("solo_ida", "ida_regreso") else None,
            lambda k: {"solo_ida": "Solo ida", "ida_regreso": "Ida y vuelta"}[k],
            orden=["ida_regreso", "solo_ida"],
        ),
        "con_equipaje": sum(1 for o in ofertas if _tiene_equipaje(o.equipaje_bodega)),
        "precio_min": min(precios) if precios else None,
        "precio_max": max(precios) if precios else None,
        "histograma": histograma,
        "mas_barato": min(precios) if precios else None,
        "mas_barato_directo": min(directos) if directos else None,
    }


@router.get("/buscar", response_model=BusquedaVuelosPublica)
def buscar_ofertas_publicas(
    q: str | None = Query(None, max_length=100, description="Ciudad, código IATA, país, aerolínea o nombre"),
    origen: str | None = Query(None, max_length=100),
    destino: str | None = Query(None, max_length=100),
    fecha_desde: date | None = None,
    fecha_hasta: date | None = None,
    aerolinea: str | None = Query(None, max_length=300, description="Una o varias, separadas por coma"),
    trayecto: str | None = Query(None, pattern="^(solo_ida|ida_regreso)$"),
    solo_directos: bool = False,
    escalas: str | None = Query(None, max_length=20, description="0, 1 y/o 2 (2 = dos o más), separadas por coma"),
    franja: str | None = Query(None, max_length=60, description="madrugada, manana, tarde y/o noche"),
    clase: str | None = Query(None, max_length=80),
    con_equipaje: bool = False,
    precio_min: float | None = Query(None, ge=0),
    precio_max: float | None = Query(None, gt=0),
    orden: str = Query("fecha", pattern="^(fecha|precio|precio_desc)$"),
    pagina: int = Query(1, ge=1, le=1000),
    por_pagina: int = Query(10, ge=1, le=50),
    db: Session = Depends(get_db),
):
    """Buscador público de /vuelos: filtra sin tildes ni mayúsculas y devuelve
    el total, las opciones de filtro con su conteo y precio mínimo, el
    histograma de precios y el calendario de precios por día de la ruta.
    Cacheado 60 s."""
    if fecha_desde and fecha_hasta and fecha_hasta < fecha_desde:
        raise HTTPException(status_code=422, detail="La fecha final debe ser igual o posterior a la inicial")
    franjas = [f for f in _lista(franja) if f in FRANJAS]
    escalas_sel = [e for e in _lista(escalas) if e in ("0", "1", "2")]
    clases = [c for c in _lista(clase) if c in ETIQUETAS_CLASE]
    aerolineas_sel = _lista(aerolinea)
    cache_key = "vuelos:buscar:" + ":".join(
        str(x or "").lower()
        for x in (
            q, origen, destino, fecha_desde, fecha_hasta, ",".join(aerolineas_sel), trayecto, solo_directos,
            ",".join(escalas_sel), ",".join(franjas), ",".join(clases), con_equipaje, precio_min, precio_max,
            orden, pagina, por_pagina,
        )
    )  # fmt: skip
    cached = get_cached(cache_key)
    if cached is not None:
        return cached

    base = _ofertas_vigentes(db)
    # La "ruta": lo que el cliente escribió (origen, destino, texto) — sobre
    # esto se calculan el calendario de precios y las opciones de filtro.
    ruta = _filtrar(base, origen=origen, destino=destino, fecha_desde=None, fecha_hasta=None, aerolinea=None)
    if q and q.strip():
        ruta = ruta.filter(
            coincide(
                q,
                OfertaVuelo.titulo,
                OfertaVuelo.aerolinea,
                OfertaVuelo.origen_ciudad,
                OfertaVuelo.origen_iata,
                OfertaVuelo.destino_ciudad,
                OfertaVuelo.destino_iata,
                OfertaVuelo.destino_pais,
            )
        )
    ofertas_ruta = ruta.all()

    calendario: dict[str, list[float]] = {}
    for o in ofertas_ruta:
        calendario.setdefault(str(o.fecha_salida), []).append(float(o.precio_adulto))
    calendario_lista = [{"fecha": f, "precio_min": min(p), "total": len(p)} for f, p in sorted(calendario.items())[:60]]

    en_fechas = [
        o
        for o in ofertas_ruta
        if (not fecha_desde or o.fecha_salida >= fecha_desde) and (not fecha_hasta or o.fecha_salida <= fecha_hasta)
    ]

    def pasa(o: OfertaVuelo) -> bool:
        if aerolineas_sel:
            # sin tildes ni mayúsculas, y "avianca" encuentra "Avianca Holdings"
            nombre = normalizar_texto(o.aerolinea or "")
            if not any(normalizar_texto(a) in nombre for a in aerolineas_sel):
                return False
        if trayecto and o.tipo_trayecto != trayecto:
            return False
        if solo_directos and o.escalas != 0:
            return False
        if escalas_sel and (o.escalas is None or str(min(o.escalas, 2)) not in escalas_sel):
            return False
        if franjas and _franja_de(o.hora_salida) not in franjas:
            return False
        if clases and o.clase not in clases:
            return False
        if con_equipaje and not _tiene_equipaje(o.equipaje_bodega):
            return False
        if precio_min is not None and float(o.precio_adulto) < precio_min:
            return False
        return precio_max is None or float(o.precio_adulto) <= precio_max

    filtradas = [o for o in en_fechas if pasa(o)]
    if orden == "precio":
        filtradas.sort(key=lambda o: (float(o.precio_adulto), o.fecha_salida, o.id_oferta))
    elif orden == "precio_desc":
        filtradas.sort(key=lambda o: (-float(o.precio_adulto), o.fecha_salida, o.id_oferta))
    else:
        filtradas.sort(key=lambda o: (o.fecha_salida, o.hora_salida or _time.min, o.id_oferta))
    total = len(filtradas)
    pagina_items = filtradas[(pagina - 1) * por_pagina : pagina * por_pagina]

    destinos = (
        base.with_entities(OfertaVuelo.destino_ciudad, func.count(OfertaVuelo.id_oferta))
        .group_by(OfertaVuelo.destino_ciudad)
        .order_by(func.count(OfertaVuelo.id_oferta).desc(), OfertaVuelo.destino_ciudad)
        .limit(8)
        .all()
    )
    facetas = _facetas_ruta(en_fechas)
    facetas["destinos"] = [{"nombre": n, "total": c} for n, c in destinos]
    facetas["calendario"] = calendario_lista

    data = jsonable_encoder(
        {
            "items": [_enriquecer(db, o) for o in pagina_items],
            "total": total,
            "pagina": pagina,
            "por_pagina": por_pagina,
            "facetas": facetas,
        }
    )
    set_cached(cache_key, data, ttl_seconds=60)
    return data


def _invalidar_cache() -> None:
    """Las ofertas salen en /vuelos y dentro de la ficha de cada paquete."""
    delete_pattern("vuelos:*")
    delete_pattern("paquetes:*")


# ----------------------------- Admin -----------------------------


@router.get("/admin", response_model=OfertasVueloPagina)
def listar_ofertas_admin(
    estado: str | None = Query(None, pattern="^(borrador|publicada|pausada|agotada|finalizada)$"),
    q: str | None = Query(None, max_length=100),
    origen: str | None = Query(None, max_length=100),
    destino: str | None = Query(None, max_length=100),
    fecha_desde: date | None = None,
    fecha_hasta: date | None = None,
    aerolinea: str | None = Query(None, max_length=100),
    pagina: int = Query(1, ge=1),
    por_pagina: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
    staff_id: int = Depends(require_empleado),
):
    consulta = db.query(OfertaVuelo)
    if estado:
        consulta = consulta.filter(OfertaVuelo.estado == estado)
    consulta = _filtrar(
        consulta,
        origen=origen,
        destino=destino,
        fecha_desde=fecha_desde,
        fecha_hasta=fecha_hasta,
        aerolinea=aerolinea,
        texto=q,
    )
    total = consulta.count()
    ofertas = (
        consulta.order_by(OfertaVuelo.fecha_salida.desc(), OfertaVuelo.id_oferta.desc())
        .offset((pagina - 1) * por_pagina)
        .limit(por_pagina)
        .all()
    )
    return {
        "items": [_enriquecer(db, o, admin=True) for o in ofertas],
        "total": total,
        "pagina": pagina,
        "por_pagina": por_pagina,
    }


@router.get("/{id_oferta}", response_model=OfertaVueloAdmin)
def obtener_oferta(id_oferta: int, db: Session = Depends(get_db), authorization: str | None = Header(None)):
    oferta = db.query(OfertaVuelo).filter(OfertaVuelo.id_oferta == id_oferta).first()
    staff = usuario_es_staff(authorization)
    if not oferta or (oferta.estado != "publicada" and not staff):
        raise HTTPException(status_code=404, detail="Oferta aérea no encontrada")
    return _enriquecer(db, oferta, admin=staff)


def _validar_completa(oferta: OfertaVuelo) -> None:
    """Revalida la oferta ya combinada (al editar llegan solo algunos campos)."""
    datos = {c.name: getattr(oferta, c.name) for c in OfertaVuelo.__table__.columns}
    for campo in ("precio_adulto", "precio_nino", "precio_infante", "cargos_adicionales"):
        if datos.get(campo) is not None:
            datos[campo] = float(datos[campo])
    try:
        OfertaVueloCreate.model_validate({k: v for k, v in datos.items() if k in OfertaVueloCreate.model_fields})
    except PydanticValidationError as e:
        mensaje = "; ".join(err["msg"].removeprefix("Value error, ") for err in e.errors())
        raise HTTPException(status_code=422, detail=mensaje) from e


@router.post("", response_model=OfertaVueloAdmin, status_code=201)
def crear_oferta(datos: OfertaVueloCreate, db: Session = Depends(get_db), admin_id: int = Depends(require_admin)):
    limites.exigir_limite(db, "max_productos")
    oferta = OfertaVuelo(**datos.model_dump())
    db.add(oferta)
    db.commit()
    _invalidar_cache()
    db.refresh(oferta)
    return _enriquecer(db, oferta, admin=True)


@router.put("/{id_oferta}", response_model=OfertaVueloAdmin)
def editar_oferta(
    id_oferta: int, datos: OfertaVueloUpdate, db: Session = Depends(get_db), admin_id: int = Depends(require_admin)
):
    oferta = db.query(OfertaVuelo).filter(OfertaVuelo.id_oferta == id_oferta).with_for_update().first()
    if not oferta:
        raise HTTPException(status_code=404, detail="Oferta aérea no encontrada")
    cambios = datos.model_dump(exclude_unset=True)
    obligatorios = {"titulo", "origen_ciudad", "destino_ciudad", "fecha_salida", "precio_adulto", "estado"}
    for campo, valor in cambios.items():
        if valor is None and campo in obligatorios:
            continue
        setattr(oferta, campo, valor)
    if oferta.cupos is not None and "cupos" in cambios:
        usadas = sillas_usadas(db, oferta.id_oferta)
        if oferta.cupos < usadas:
            db.rollback()
            raise HTTPException(
                status_code=409, detail=f"Ya hay {usadas} silla(s) vendidas: los cupos no pueden ser menos que eso"
            )
    _validar_completa(oferta)
    db.commit()
    _invalidar_cache()
    db.refresh(oferta)
    return _enriquecer(db, oferta, admin=True)


@router.patch("/{id_oferta}/estado", response_model=OfertaVueloAdmin)
def cambiar_estado_oferta(
    id_oferta: int, datos: EstadoOfertaUpdate, db: Session = Depends(get_db), admin_id: int = Depends(require_admin)
):
    oferta = db.query(OfertaVuelo).filter(OfertaVuelo.id_oferta == id_oferta).first()
    if not oferta:
        raise HTTPException(status_code=404, detail="Oferta aérea no encontrada")
    if oferta.estado == "finalizada" and datos.estado != "finalizada":
        raise HTTPException(status_code=409, detail="Una oferta finalizada no se puede reabrir: crea una nueva")
    oferta.estado = datos.estado
    db.commit()
    _invalidar_cache()
    db.refresh(oferta)
    return _enriquecer(db, oferta, admin=True)


@router.delete("/{id_oferta}")
def eliminar_oferta(id_oferta: int, db: Session = Depends(get_db), admin_id: int = Depends(require_admin)):
    oferta = db.query(OfertaVuelo).filter(OfertaVuelo.id_oferta == id_oferta).first()
    if not oferta:
        raise HTTPException(status_code=404, detail="Oferta aérea no encontrada")
    reservas = db.query(func.count(Reserva.id_reserva)).filter(Reserva.id_oferta_vuelo == id_oferta).scalar() or 0
    if reservas:
        raise HTTPException(
            status_code=409,
            detail=f"Esta oferta tiene {reservas} reserva(s): no se puede borrar. Márcala como finalizada.",
        )
    paquetes = db.query(func.count(PaqueteVuelo.id_paquete)).filter(PaqueteVuelo.id_oferta == id_oferta).scalar() or 0
    if paquetes:
        raise HTTPException(
            status_code=409,
            detail=f"Esta oferta está asociada a {paquetes} paquete(s): quítala de ellos antes de borrarla.",
        )
    borrar_imagen(oferta.imagen_url, carpeta="vuelos", public_path_prefix=IMAGEN_PREFIX)
    db.delete(oferta)
    db.commit()
    _invalidar_cache()
    return {"message": "Oferta aérea eliminada"}


@router.post("/{id_oferta}/imagen", response_model=OfertaVueloAdmin)
async def subir_imagen_oferta(
    id_oferta: int,
    imagen: UploadFile = File(...),
    db: Session = Depends(get_db),
    admin_id: int = Depends(require_admin),
):
    oferta = db.query(OfertaVuelo).filter(OfertaVuelo.id_oferta == id_oferta).first()
    if not oferta:
        raise HTTPException(status_code=404, detail="Oferta aérea no encontrada")
    contenido, extension = await validar_y_leer_archivo(
        imagen,
        tipos_permitidos=IMAGEN_TIPOS,
        mensaje_tipo="Formato de imagen no soportado. Usa JPG, PNG o WEBP.",
        tamano_maximo_bytes=IMAGEN_MAX_BYTES,
    )
    nueva = guardar_imagen(contenido, extension, carpeta="vuelos", public_path_prefix=IMAGEN_PREFIX)
    borrar_imagen(oferta.imagen_url, carpeta="vuelos", public_path_prefix=IMAGEN_PREFIX)
    oferta.imagen_url = nueva
    db.commit()
    _invalidar_cache()
    db.refresh(oferta)
    return _enriquecer(db, oferta, admin=True)


def _nombre_cliente(reserva: Reserva) -> str:
    c = reserva.cliente
    return f"{c.nombre} {c.apellido}" if c else f"Cliente #{reserva.id_cliente}"


@router.get("/{id_oferta}/reservas", response_model=list[ReservaDeOferta])
def reservas_de_oferta(id_oferta: int, db: Session = Depends(get_db), staff_id: int = Depends(require_empleado)):
    reservas = (
        db.query(Reserva).filter(Reserva.id_oferta_vuelo == id_oferta).order_by(Reserva.fecha_reserva.desc()).all()
    )
    return [
        ReservaDeOferta(
            id_reserva=r.id_reserva,
            estado=r.estado,
            cliente=_nombre_cliente(r),
            tipo_producto=r.tipo_producto,
            adultos=r.adultos,
            ninos=r.ninos,
            infantes=r.infantes,
            estado_vuelo=r.estado_vuelo,
            fecha_reserva=r.fecha_reserva,
        )
        for r in reservas
    ]


@router.get("/{id_oferta}/pasajeros", response_model=list[PasajeroOferta])
def pasajeros_de_oferta(id_oferta: int, db: Session = Depends(get_db), staff_id: int = Depends(require_empleado)):
    """Manifiesto de pasajeros de las reservas activas de esta oferta (solo
    staff: contiene documentos de identidad)."""
    reservas = (
        db.query(Reserva)
        .filter(Reserva.id_oferta_vuelo == id_oferta, Reserva.estado.in_(ESTADOS_ACTIVOS))
        .order_by(Reserva.id_reserva)
        .all()
    )
    return [
        PasajeroOferta(
            id_reserva=r.id_reserva,
            estado_reserva=r.estado,
            cliente=_nombre_cliente(r),
            tipo=v.tipo,
            nombres=v.nombres,
            apellidos=v.apellidos,
            fecha_nacimiento=v.fecha_nacimiento,
            nacionalidad=v.nacionalidad,
            tipo_documento=v.tipo_documento,
            numero_documento=v.numero_documento,
        )
        for r in reservas
        for v in r.viajeros
    ]
