"""Constructor de sitio (fase 1 del SaaS): identidad, páginas y secciones.

Público (sin sesión, con caché):
- GET /api/sitio                 identidad de la agencia
- GET /api/paginas/menu          páginas publicadas que van en el menú
- GET /api/paginas/{slug}        página publicada con sus secciones visibles

Administración (require_admin), bajo /api/admin/...: ver cada ruta.
Cada escritura invalida la caché pública al instante.
"""

from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile
from fastapi.exceptions import RequestValidationError
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.core.cache import delete_pattern, get_cached, set_cached
from app.core.database import get_db
from app.core.exceptions import NotFoundError
from app.core.file_validation import validar_y_leer_archivo
from app.core.image_storage import borrar_imagen, guardar_imagen
from app.core.security import require_admin
from app.models.sitio_model import Pagina
from app.repositories.sitio_repository import (
    SITIO_POR_DEFECTO,
    OrdenInvalidoError,
    PaginaRepository,
    ReglaPaginaError,
    SitioRepository,
    SlugEnUsoError,
)
from app.schemas.sitio_schema import (
    EnlaceMenu,
    OrdenSecciones,
    PaginaCreate,
    PaginaDetalle,
    PaginaEstado,
    PaginaPublica,
    PaginaResumen,
    PaginaUpdate,
    SeccionCreate,
    SeccionResponse,
    SeccionUpdate,
    SeccionVisible,
    SitioResponse,
    SitioUpdate,
    validar_datos,
)
from app.services import limites, marca

router = APIRouter(prefix="/api", tags=["Sitio web"])

SITIO_CACHE_KEY = "sitio:config"
PAGINAS_MENU_CACHE_KEY = "paginas:menu"
PAGINA_CACHE_PREFIX = "paginas:slug:"
SITIO_CACHE_TTL = 300  # 5 min; igual se invalida al instante en cada escritura


def _invalidar_paginas() -> None:
    delete_pattern("paginas:*")


def _no_encontrada(e: NotFoundError) -> HTTPException:
    return HTTPException(status_code=404, detail=e.detail)


def _validar_datos_o_422(tipo: str, datos: dict | None) -> dict:
    try:
        return validar_datos(tipo, datos)
    except ValidationError as e:
        errores = e.errors(include_url=False, include_context=False, include_input=False)
        for err in errores:
            err["loc"] = ("body", "datos", *err["loc"])
        raise RequestValidationError(errores) from e


def _detalle(pagina: Pagina) -> dict:
    datos = PaginaResumen.model_validate(pagina).model_dump(mode="json")
    secciones = [SeccionResponse.model_validate(s).model_dump(mode="json") for s in pagina.secciones]
    datos.update(total_secciones=len(secciones), secciones=secciones)
    return datos


# ===================== PÚBLICO =====================
@router.get("/sitio", response_model=SitioResponse)
def get_sitio(db: Session = Depends(get_db)):
    cached = get_cached(SITIO_CACHE_KEY)
    if cached is not None:
        return cached
    data = SitioResponse.model_validate(SitioRepository.get_o_defecto(db)).model_dump(mode="json")
    set_cached(SITIO_CACHE_KEY, data, ttl_seconds=SITIO_CACHE_TTL)
    marca.recordar(data)
    return data


@router.get("/paginas/menu", response_model=list[EnlaceMenu])
def get_menu(db: Session = Depends(get_db)):
    cached = get_cached(PAGINAS_MENU_CACHE_KEY)
    if cached is not None:
        return cached
    data = [{"slug": p.slug, "titulo": p.titulo} for p in PaginaRepository.menu(db)]
    set_cached(PAGINAS_MENU_CACHE_KEY, data, ttl_seconds=SITIO_CACHE_TTL)
    return data


@router.get("/paginas/{slug}", response_model=PaginaPublica)
def get_pagina_publica(slug: str, db: Session = Depends(get_db)):
    """Solo páginas publicadas y solo sus secciones visibles; un borrador o
    una página oculta responden 404 igual que una que no existe."""
    clave = f"{PAGINA_CACHE_PREFIX}{slug[:80]}"
    cached = get_cached(clave)
    if cached is not None:
        return cached
    pagina = PaginaRepository.get_publicada(db, slug)
    if pagina is None:
        raise HTTPException(status_code=404, detail="Página no encontrada")
    data = {
        "slug": pagina.slug,
        "titulo": pagina.titulo,
        "descripcion_seo": pagina.descripcion_seo,
        "es_inicio": pagina.es_inicio,
        "secciones": [SeccionResponse.model_validate(s).model_dump(mode="json") for s in pagina.secciones if s.visible],
    }
    set_cached(clave, data, ttl_seconds=SITIO_CACHE_TTL)
    return data


# ===================== ADMIN: identidad =====================
@router.get("/admin/sitio", response_model=SitioResponse)
def get_sitio_admin(db: Session = Depends(get_db), admin_id: int = Depends(require_admin)):
    return SitioRepository.get_o_defecto(db)


@router.put("/admin/sitio", response_model=SitioResponse)
def update_sitio(datos: SitioUpdate, db: Session = Depends(get_db), admin_id: int = Depends(require_admin)):
    anterior = SitioRepository.get(db)
    imagenes_previas = {c: getattr(anterior, c, None) for c in IMAGENES_SITIO.values()} if anterior else {}
    sitio = SitioRepository.guardar(db, datos.model_dump())
    delete_pattern("sitio:*")
    marca.recordar(sitio)
    # Si el admin quitó o cambió a mano la URL de una imagen subida, el
    # archivo viejo ya no lo usa nadie: se borra (solo los de /uploads/sitio
    # o Cloudinary; nunca un archivo público del frontend).
    for campo, previa in imagenes_previas.items():
        if previa and previa != getattr(sitio, campo):
            _borrar_imagen_sitio(previa)
    return sitio


# ===================== ADMIN: logo y favicon por archivo =====================
# PNG, JPG o WebP de hasta 1 MB. SVG se rechaza: puede llevar scripts y no
# hay un saneador confiable en el proyecto. El tipo se comprueba con los
# bytes reales del archivo (file_validation.py), no con lo que diga el
# navegador. Se guarda con el mismo mecanismo que banners y hoteles
# (Cloudinary si está configurado; si no, disco en /uploads/sitio).
IMAGENES_SITIO = {"logo": "logo_url", "favicon": "favicon_url"}
IMAGEN_SITIO_TIPOS = {"image/png", "image/jpeg", "image/jpg", "image/webp"}
IMAGEN_SITIO_MAX_BYTES = 1024 * 1024
IMAGEN_SITIO_CARPETA = "sitio"
IMAGEN_SITIO_PREFIJO = "/uploads/sitio"
MENSAJE_TIPO_IMAGEN = "Sube una imagen PNG, JPG o WebP (SVG no se admite por seguridad)."


def _borrar_imagen_sitio(url: str | None) -> None:
    if url and (url.startswith(IMAGEN_SITIO_PREFIJO + "/") or url.startswith("http")):
        borrar_imagen(url, carpeta=IMAGEN_SITIO_CARPETA, public_path_prefix=IMAGEN_SITIO_PREFIJO)


def _campo_imagen(tipo: str) -> str:
    campo = IMAGENES_SITIO.get(tipo)
    if campo is None:
        raise HTTPException(status_code=404, detail="Solo se pueden subir el logo o el favicon")
    return campo


def _sitio_para_editar(db: Session):
    sitio = SitioRepository.get(db)
    if sitio is None:
        sitio = SitioRepository.guardar(db, dict(SITIO_POR_DEFECTO))
    return sitio


@router.post("/admin/sitio/imagen/{tipo}", response_model=SitioResponse)
async def subir_imagen_sitio(
    tipo: str,
    archivo: UploadFile = File(...),
    db: Session = Depends(get_db),
    admin_id: int = Depends(require_admin),
):
    """Sube el logo o el favicon, lo deja guardado en la identidad y borra
    el archivo anterior si también era una subida. Devuelve la identidad."""
    campo = _campo_imagen(tipo)
    contenido, extension = await validar_y_leer_archivo(
        archivo,
        tipos_permitidos=IMAGEN_SITIO_TIPOS,
        mensaje_tipo=MENSAJE_TIPO_IMAGEN,
        tamano_maximo_bytes=IMAGEN_SITIO_MAX_BYTES,
    )
    url = guardar_imagen(contenido, extension, carpeta=IMAGEN_SITIO_CARPETA, public_path_prefix=IMAGEN_SITIO_PREFIJO)
    sitio = _sitio_para_editar(db)
    previa = getattr(sitio, campo)
    sitio = SitioRepository.guardar(db, {campo: url})
    _borrar_imagen_sitio(previa)
    delete_pattern("sitio:*")
    marca.recordar(sitio)
    return sitio


@router.delete("/admin/sitio/imagen/{tipo}", response_model=SitioResponse)
def quitar_imagen_sitio(tipo: str, db: Session = Depends(get_db), admin_id: int = Depends(require_admin)):
    """Quita el logo o el favicon (el sitio muestra la inicial o el ícono
    por defecto) y borra el archivo si era una subida."""
    campo = _campo_imagen(tipo)
    sitio = _sitio_para_editar(db)
    previa = getattr(sitio, campo)
    sitio = SitioRepository.guardar(db, {campo: None})
    _borrar_imagen_sitio(previa)
    delete_pattern("sitio:*")
    marca.recordar(sitio)
    return sitio


# ===================== ADMIN: páginas =====================
@router.get("/admin/paginas", response_model=list[PaginaResumen])
def listar_paginas(db: Session = Depends(get_db), admin_id: int = Depends(require_admin)):
    resultado = []
    for pagina, total in PaginaRepository.listar(db):
        item = PaginaResumen.model_validate(pagina).model_dump(mode="json")
        item["total_secciones"] = total
        resultado.append(item)
    return resultado


@router.post("/admin/paginas", response_model=PaginaDetalle, status_code=201)
def crear_pagina(datos: PaginaCreate, db: Session = Depends(get_db), admin_id: int = Depends(require_admin)):
    limites.exigir_limite(db, "max_paginas")
    try:
        pagina = PaginaRepository.crear(db, datos.model_dump())
    except SlugEnUsoError as e:
        raise HTTPException(status_code=409, detail=str(e)) from e
    _invalidar_paginas()
    return _detalle(pagina)


@router.get("/admin/paginas/{id_pagina}", response_model=PaginaDetalle)
def get_pagina_admin(id_pagina: int, db: Session = Depends(get_db), admin_id: int = Depends(require_admin)):
    try:
        return _detalle(PaginaRepository.get(db, id_pagina))
    except NotFoundError as e:
        raise _no_encontrada(e) from e


@router.put("/admin/paginas/{id_pagina}", response_model=PaginaDetalle)
def actualizar_pagina(
    id_pagina: int,
    datos: PaginaUpdate,
    db: Session = Depends(get_db),
    admin_id: int = Depends(require_admin),
):
    cambios = datos.model_dump(exclude_unset=True)
    if cambios.get("titulo") is None:
        cambios.pop("titulo", None)
    if cambios.get("slug") is None:
        cambios.pop("slug", None)
    for obligatorio in ("estado", "en_menu", "orden_menu"):
        if obligatorio in cambios and cambios[obligatorio] is None:
            cambios.pop(obligatorio)
    try:
        pagina = PaginaRepository.actualizar(db, id_pagina, cambios)
    except NotFoundError as e:
        raise _no_encontrada(e) from e
    except ReglaPaginaError as e:
        raise HTTPException(status_code=409, detail=str(e)) from e
    except SlugEnUsoError as e:
        raise HTTPException(status_code=409, detail=str(e)) from e
    _invalidar_paginas()
    return _detalle(pagina)


@router.put("/admin/paginas/{id_pagina}/estado", response_model=PaginaDetalle)
def cambiar_estado_pagina(
    id_pagina: int,
    datos: PaginaEstado,
    db: Session = Depends(get_db),
    admin_id: int = Depends(require_admin),
):
    """Publicar, ocultar o devolver a borrador."""
    try:
        pagina = PaginaRepository.actualizar(db, id_pagina, {"estado": datos.estado})
    except NotFoundError as e:
        raise _no_encontrada(e) from e
    except ReglaPaginaError as e:
        raise HTTPException(status_code=409, detail=str(e)) from e
    _invalidar_paginas()
    return _detalle(pagina)


@router.post("/admin/paginas/{id_pagina}/duplicar", response_model=PaginaDetalle, status_code=201)
def duplicar_pagina(id_pagina: int, db: Session = Depends(get_db), admin_id: int = Depends(require_admin)):
    limites.exigir_limite(db, "max_paginas")
    try:
        copia = PaginaRepository.duplicar(db, id_pagina)
    except NotFoundError as e:
        raise _no_encontrada(e) from e
    _invalidar_paginas()
    return _detalle(copia)


@router.delete("/admin/paginas/{id_pagina}", status_code=204)
def eliminar_pagina(id_pagina: int, db: Session = Depends(get_db), admin_id: int = Depends(require_admin)):
    try:
        PaginaRepository.eliminar(db, id_pagina)
    except NotFoundError as e:
        raise _no_encontrada(e) from e
    except ReglaPaginaError as e:
        raise HTTPException(status_code=409, detail=str(e)) from e
    _invalidar_paginas()
    return Response(status_code=204)


# ===================== ADMIN: secciones =====================
@router.post("/admin/paginas/{id_pagina}/secciones", response_model=SeccionResponse, status_code=201)
def agregar_seccion(
    id_pagina: int,
    datos: SeccionCreate,
    db: Session = Depends(get_db),
    admin_id: int = Depends(require_admin),
):
    contenido = _validar_datos_o_422(datos.tipo, datos.datos)
    try:
        seccion = PaginaRepository.agregar_seccion(db, id_pagina, datos.tipo, contenido, datos.visible)
    except NotFoundError as e:
        raise _no_encontrada(e) from e
    _invalidar_paginas()
    return seccion


# Va antes de /secciones/{id_seccion} para que "orden" no se lea como id.
@router.put("/admin/paginas/{id_pagina}/secciones/orden", response_model=PaginaDetalle)
def reordenar_secciones(
    id_pagina: int,
    datos: OrdenSecciones,
    db: Session = Depends(get_db),
    admin_id: int = Depends(require_admin),
):
    try:
        pagina = PaginaRepository.reordenar(db, id_pagina, datos.ids)
    except NotFoundError as e:
        raise _no_encontrada(e) from e
    except OrdenInvalidoError as e:
        raise HTTPException(status_code=422, detail=str(e)) from e
    _invalidar_paginas()
    return _detalle(pagina)


@router.put("/admin/paginas/{id_pagina}/secciones/{id_seccion}", response_model=SeccionResponse)
def actualizar_seccion(
    id_pagina: int,
    id_seccion: int,
    datos: SeccionUpdate,
    db: Session = Depends(get_db),
    admin_id: int = Depends(require_admin),
):
    try:
        seccion = PaginaRepository.get_seccion(db, id_pagina, id_seccion)
        contenido = _validar_datos_o_422(seccion.tipo, datos.datos)
        seccion = PaginaRepository.actualizar_seccion(db, id_pagina, id_seccion, {"datos": contenido})
    except NotFoundError as e:
        raise _no_encontrada(e) from e
    _invalidar_paginas()
    return seccion


@router.put("/admin/paginas/{id_pagina}/secciones/{id_seccion}/visible", response_model=SeccionResponse)
def cambiar_visibilidad_seccion(
    id_pagina: int,
    id_seccion: int,
    datos: SeccionVisible,
    db: Session = Depends(get_db),
    admin_id: int = Depends(require_admin),
):
    try:
        seccion = PaginaRepository.actualizar_seccion(db, id_pagina, id_seccion, {"visible": datos.visible})
    except NotFoundError as e:
        raise _no_encontrada(e) from e
    _invalidar_paginas()
    return seccion


@router.delete("/admin/paginas/{id_pagina}/secciones/{id_seccion}", status_code=204)
def eliminar_seccion(
    id_pagina: int,
    id_seccion: int,
    db: Session = Depends(get_db),
    admin_id: int = Depends(require_admin),
):
    try:
        PaginaRepository.eliminar_seccion(db, id_pagina, id_seccion)
    except NotFoundError as e:
        raise _no_encontrada(e) from e
    _invalidar_paginas()
    return Response(status_code=204)
