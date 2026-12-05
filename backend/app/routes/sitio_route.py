"""Constructor de sitio: identidad, páginas, secciones, publicación y menús.

Público (sin sesión, con caché):
- GET /api/sitio                         identidad de la agencia
- GET /api/sitio/menus                   menú «Más» y pie configurados (null = el de siempre)
- GET /api/paginas/menu                  páginas publicadas marcadas "en el menú" (compatibilidad)
- GET /api/paginas/sitemap.xml           páginas publicadas e indexables
- GET /api/paginas/vista-previa/{token}  borrador de una página (enlace privado del admin)
- GET /api/paginas/{slug}                versión PUBLICADA de una página (o por un slug viejo)

Administración (require_admin), bajo /api/admin/...: ver cada ruta.
Las secciones son siempre el borrador: lo público cambia solo al publicar.
Cada escritura que afecta lo público invalida la caché al instante.
"""

import os
from datetime import UTC, datetime, timedelta
from xml.sax.saxutils import escape

import jwt
from fastapi import APIRouter, Depends, File, HTTPException, Query, Response, UploadFile
from fastapi.exceptions import RequestValidationError
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.core.agencia import id_agencia_sql
from app.core.cache import delete_pattern, get_cached, set_cached
from app.core.config import settings
from app.core.database import get_db
from app.core.exceptions import NotFoundError
from app.core.file_validation import validar_y_leer_archivo
from app.core.image_storage import borrar_imagen, guardar_imagen
from app.core.security import require_admin
from app.models.agencia_model import Agencia
from app.models.sitio_model import Pagina
from app.repositories.sitio_repository import (
    SITIO_POR_DEFECTO,
    MenuRepository,
    OrdenInvalidoError,
    PaginaRepository,
    ReglaPaginaError,
    SitioRepository,
    SlugEnUsoError,
    foto_pagina,
)
from app.schemas.sitio_schema import (
    AccionesPaginas,
    DireccionWeb,
    EnlaceMenu,
    MenusPublicos,
    MenusUpdate,
    OrdenSecciones,
    PaginaCreate,
    PaginaDetalle,
    PaginaEstado,
    PaginaPublica,
    PaginaResumen,
    PaginaUpdate,
    Programar,
    Publicar,
    ResultadoAcciones,
    SeccionCreate,
    SeccionResponse,
    SeccionUpdate,
    SeccionVisible,
    SitioResponse,
    SitioUpdate,
    TokenVistaPrevia,
    VersionResumen,
    validar_datos,
    validar_estilo,
)
from app.services import limites, marca, urls_agencia

router = APIRouter(prefix="/api", tags=["Sitio web"])

SITIO_CACHE_KEY = "sitio:config"
MENUS_CACHE_KEY = "paginas:menus"
PAGINAS_MENU_CACHE_KEY = "paginas:menu"
PAGINA_CACHE_PREFIX = "paginas:slug:"
SITIO_CACHE_TTL = 300  # 5 min; igual se invalida al instante en cada escritura
VISTA_PREVIA_MINUTOS = 120


def _invalidar_paginas() -> None:
    delete_pattern("paginas:*")


def _aplicar_programadas(db: Session) -> None:
    if PaginaRepository.aplicar_programadas(db):
        _invalidar_paginas()


def _no_encontrada(e: NotFoundError) -> HTTPException:
    return HTTPException(status_code=404, detail=e.detail)


def _error_422(e: Exception, campo: str) -> RequestValidationError:
    if isinstance(e, ValidationError):
        errores = e.errors(include_url=False, include_context=False, include_input=False)
        for err in errores:
            err["loc"] = ("body", campo, *err["loc"])
        return RequestValidationError(errores)
    return RequestValidationError([{"type": "value_error", "loc": ("body", campo), "msg": str(e)}])


def _validar_datos_o_422(tipo: str, datos: dict | None) -> dict:
    try:
        return validar_datos(tipo, datos)
    except ValidationError as e:
        raise _error_422(e, "datos") from e


def _validar_estilo_o_422(tipo: str, estilo: dict | None) -> dict:
    try:
        return validar_estilo(tipo, estilo)
    except (ValidationError, ValueError) as e:
        raise _error_422(e, "estilo") from e


def _resumen(db: Session, pagina: Pagina, total: int | None = None) -> dict:
    datos = PaginaResumen.model_validate(pagina).model_dump(mode="json")
    datos.update(PaginaRepository.info_publicacion(db, pagina))
    if total is not None:
        datos["total_secciones"] = total
    return datos


def _detalle(db: Session, pagina: Pagina) -> dict:
    datos = _resumen(db, pagina)
    secciones = [SeccionResponse.model_validate(s).model_dump(mode="json") for s in pagina.secciones]
    datos.update(total_secciones=len(secciones), secciones=secciones)
    return datos


def _publica(pagina: Pagina, contenido: dict, *, vista_previa: bool = False) -> dict:
    secciones = [
        SeccionResponse.model_validate(s).model_dump(mode="json")
        for s in sorted(contenido.get("secciones", []), key=lambda x: x.get("orden", 0))
        if s.get("visible", True)
    ]
    return {
        "slug": pagina.slug,
        "titulo": contenido.get("titulo") or pagina.titulo,
        "descripcion_seo": contenido.get("descripcion_seo"),
        "seo_titulo": contenido.get("seo_titulo"),
        "seo_imagen_url": contenido.get("seo_imagen_url"),
        # Una página oculta abierta por enlace nunca se indexa.
        "noindex": bool(contenido.get("noindex")) or pagina.estado != "publicada" or vista_previa,
        "es_inicio": pagina.es_inicio,
        "vista_previa": vista_previa,
        "secciones": secciones,
    }


def _errores_pagina(e: Exception) -> HTTPException:
    if isinstance(e, NotFoundError):
        return _no_encontrada(e)
    return HTTPException(status_code=409, detail=str(e))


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


@router.get("/sitio/menus", response_model=MenusPublicos)
def get_menus(db: Session = Depends(get_db)):
    _aplicar_programadas(db)
    cached = get_cached(MENUS_CACHE_KEY)
    if cached is not None:
        return cached
    data = MenuRepository.publicos(db)
    set_cached(MENUS_CACHE_KEY, data, ttl_seconds=SITIO_CACHE_TTL)
    return data


@router.get("/paginas/menu", response_model=list[EnlaceMenu])
def get_menu(db: Session = Depends(get_db)):
    _aplicar_programadas(db)
    cached = get_cached(PAGINAS_MENU_CACHE_KEY)
    if cached is not None:
        return cached
    data = [{"slug": p.slug, "titulo": p.titulo} for p in PaginaRepository.menu(db)]
    set_cached(PAGINAS_MENU_CACHE_KEY, data, ttl_seconds=SITIO_CACHE_TTL)
    return data


@router.get("/paginas/sitemap.xml", include_in_schema=False)
def get_sitemap(db: Session = Depends(get_db)):
    """Páginas del constructor para el sitemap (publicadas, no ocultas, sin
    noindex). El sitemap estático del frontend puede enlazar a este."""
    _aplicar_programadas(db)
    base = os.getenv("FRONTEND_URL", "http://localhost:5173").rstrip("/")
    urls = []
    for p in PaginaRepository.para_sitemap(db):
        fecha = (p.publicada_en or p.fecha_actualizacion or datetime.now(UTC)).date().isoformat()
        urls.append(f"<url><loc>{escape(f'{base}/p/{p.slug}')}</loc><lastmod>{fecha}</lastmod></url>")
    xml = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + "".join(urls) + "</urlset>"
    )
    return Response(content=xml, media_type="application/xml")


@router.get("/paginas/vista-previa/{token}", response_model=PaginaPublica)
def get_vista_previa(token: str, response: Response, db: Session = Depends(get_db)):
    """Borrador de una página para el enlace privado de vista previa. El
    token lo firma el backend (solo un admin lo pide) y vence pronto."""
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
    except jwt.PyJWTError:
        payload = None
    if not payload or payload.get("type") != "vista_previa":
        raise HTTPException(status_code=404, detail="Enlace de vista previa inválido o vencido")
    pagina = db.query(Pagina).filter(Pagina.id == payload.get("pagina")).first()
    if pagina is None or pagina.eliminado_en is not None:
        raise HTTPException(status_code=404, detail="Enlace de vista previa inválido o vencido")
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Robots-Tag"] = "noindex, nofollow"
    return _publica(pagina, foto_pagina(pagina), vista_previa=True)


@router.get("/paginas/{slug}", response_model=PaginaPublica)
def get_pagina_publica(slug: str, db: Session = Depends(get_db)):
    """Solo la versión publicada y solo sus secciones visibles. Un borrador,
    una página oculta (sin acceso por enlace) o en la papelera responden 404
    igual que una que no existe. Un slug viejo devuelve la página con su
    slug actual (el frontend corrige la dirección)."""
    _aplicar_programadas(db)
    clave = f"{PAGINA_CACHE_PREFIX}{slug[:80]}"
    cached = get_cached(clave)
    if cached is not None:
        return cached
    encontrada = PaginaRepository.get_publica(db, slug[:80])
    if encontrada is None:
        raise HTTPException(status_code=404, detail="Página no encontrada")
    data = _publica(*encontrada)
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
IMAGENES_SITIO = {"logo": "logo_url", "logo_oscuro": "logo_oscuro_url", "favicon": "favicon_url"}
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
        raise HTTPException(
            status_code=404, detail="Solo se pueden subir el logo, el logo para fondo oscuro o el favicon"
        )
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


# ===================== ADMIN: dirección web (Mi agencia) =====================
def _direccion(db: Session) -> dict:
    agencia = db.get(Agencia, id_agencia_sql())
    if agencia is None:
        raise HTTPException(status_code=404, detail="Agencia no encontrada")
    estado = limites.estado_plan(db, agencia.id_agencia)
    lim = estado.limites or {}
    base = (settings.DOMINIO_BASE or "").strip().lower().lstrip(".")
    return {
        "slug": agencia.slug,
        "url_sitio": urls_agencia.url(agencia),
        "subdominio": f"{agencia.slug}.{base}" if base else None,
        "dominio_personalizado": agencia.dominio_personalizado,
        "permite_subdominio": estado.sin_limites or bool(lim.get("subdominio")),
        "permite_dominio_propio": estado.sin_limites or bool(lim.get("dominio_propio")),
        "plan": estado.clave_plan or agencia.plan,
    }


@router.get("/admin/sitio/direccion", response_model=DireccionWeb)
def get_direccion(db: Session = Depends(get_db), admin_id: int = Depends(require_admin)):
    return _direccion(db)


# ===================== ADMIN: menús =====================
@router.get("/admin/sitio/menus", response_model=MenusUpdate)
def get_menus_admin(db: Session = Depends(get_db), admin_id: int = Depends(require_admin)):
    return MenuRepository.config(db)


@router.put("/admin/sitio/menus", response_model=MenusUpdate)
def guardar_menus(datos: MenusUpdate, db: Session = Depends(get_db), admin_id: int = Depends(require_admin)):
    try:
        config = MenuRepository.guardar(db, datos.model_dump(mode="json"))
    except ReglaPaginaError as e:
        raise HTTPException(status_code=422, detail=str(e)) from e
    _invalidar_paginas()
    return config


# ===================== ADMIN: páginas =====================
@router.get("/admin/paginas", response_model=list[PaginaResumen])
def listar_paginas(
    papelera: bool = Query(False, description="true = solo las páginas de la papelera"),
    db: Session = Depends(get_db),
    admin_id: int = Depends(require_admin),
):
    _aplicar_programadas(db)
    return [_resumen(db, pagina, total) for pagina, total in PaginaRepository.listar(db, papelera=papelera)]


@router.post("/admin/paginas", response_model=PaginaDetalle, status_code=201)
def crear_pagina(datos: PaginaCreate, db: Session = Depends(get_db), admin_id: int = Depends(require_admin)):
    limites.exigir_limite(db, "max_paginas")
    try:
        pagina = PaginaRepository.crear(db, datos.model_dump(), id_usuario=admin_id)
    except SlugEnUsoError as e:
        raise HTTPException(status_code=409, detail=str(e)) from e
    _invalidar_paginas()
    return _detalle(db, pagina)


# Va antes de /admin/paginas/{id_pagina} para que "acciones" no se lea como id.
@router.post("/admin/paginas/acciones", response_model=ResultadoAcciones)
def acciones_masivas(datos: AccionesPaginas, db: Session = Depends(get_db), admin_id: int = Depends(require_admin)):
    resultado = PaginaRepository.acciones_masivas(db, datos.ids, datos.accion, admin_id)
    _invalidar_paginas()
    return resultado


@router.get("/admin/paginas/{id_pagina}", response_model=PaginaDetalle)
def get_pagina_admin(id_pagina: int, db: Session = Depends(get_db), admin_id: int = Depends(require_admin)):
    try:
        return _detalle(db, PaginaRepository.get(db, id_pagina))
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
    # Campos que no admiten NULL: un null enviado se ignora.
    for obligatorio in ("titulo", "slug", "estado", "en_menu", "orden_menu", "noindex", "acceso_por_enlace"):
        if obligatorio in cambios and cambios[obligatorio] is None:
            cambios.pop(obligatorio)
    for opcional in ("seo_titulo", "seo_imagen_url", "descripcion_seo"):
        if cambios.get(opcional) == "":
            cambios[opcional] = None
    try:
        pagina = PaginaRepository.actualizar(db, id_pagina, cambios, id_usuario=admin_id)
    except (NotFoundError, ReglaPaginaError, SlugEnUsoError) as e:
        raise _errores_pagina(e) from e
    _invalidar_paginas()
    return _detalle(db, pagina)


@router.put("/admin/paginas/{id_pagina}/estado", response_model=PaginaDetalle)
def cambiar_estado_pagina(
    id_pagina: int,
    datos: PaginaEstado,
    db: Session = Depends(get_db),
    admin_id: int = Depends(require_admin),
):
    """Mostrar (publicada), ocultar o despublicar (borrador)."""
    try:
        pagina = PaginaRepository.cambiar_estado(db, id_pagina, datos.estado, admin_id)
    except (NotFoundError, ReglaPaginaError) as e:
        raise _errores_pagina(e) from e
    _invalidar_paginas()
    return _detalle(db, pagina)


@router.post("/admin/paginas/{id_pagina}/publicar", response_model=PaginaDetalle)
def publicar_pagina(
    id_pagina: int,
    datos: Publicar | None = None,
    db: Session = Depends(get_db),
    admin_id: int = Depends(require_admin),
):
    """Congela el borrador como nueva versión y la hace pública."""
    datos = datos or Publicar()
    try:
        pagina = PaginaRepository.publicar(db, id_pagina, nota=datos.nota, estado=datos.estado, id_usuario=admin_id)
    except (NotFoundError, ReglaPaginaError) as e:
        raise _errores_pagina(e) from e
    _invalidar_paginas()
    return _detalle(db, pagina)


@router.post("/admin/paginas/{id_pagina}/programar", response_model=PaginaDetalle)
def programar_pagina(
    id_pagina: int,
    datos: Programar,
    db: Session = Depends(get_db),
    admin_id: int = Depends(require_admin),
):
    try:
        pagina = PaginaRepository.programar(db, id_pagina, datos.publicar_en, datos.nota, admin_id)
    except NotFoundError as e:
        raise _no_encontrada(e) from e
    except ReglaPaginaError as e:
        raise HTTPException(status_code=422, detail=str(e)) from e
    return _detalle(db, pagina)


@router.delete("/admin/paginas/{id_pagina}/programar", response_model=PaginaDetalle)
def cancelar_programacion(id_pagina: int, db: Session = Depends(get_db), admin_id: int = Depends(require_admin)):
    try:
        pagina = PaginaRepository.cancelar_programacion(db, id_pagina)
    except NotFoundError as e:
        raise _no_encontrada(e) from e
    return _detalle(db, pagina)


@router.post("/admin/paginas/{id_pagina}/vista-previa", response_model=TokenVistaPrevia)
def crear_vista_previa(id_pagina: int, db: Session = Depends(get_db), admin_id: int = Depends(require_admin)):
    try:
        PaginaRepository.get_activa(db, id_pagina)
    except (NotFoundError, ReglaPaginaError) as e:
        raise _errores_pagina(e) from e
    expira = datetime.now(UTC) + timedelta(minutes=VISTA_PREVIA_MINUTOS)
    token = jwt.encode(
        {"type": "vista_previa", "pagina": id_pagina, "sub": str(admin_id), "exp": expira},
        settings.SECRET_KEY,
        algorithm=settings.ALGORITHM,
    )
    return {"token": token, "expira_en_minutos": VISTA_PREVIA_MINUTOS}


@router.get("/admin/paginas/{id_pagina}/versiones", response_model=list[VersionResumen])
def listar_versiones(id_pagina: int, db: Session = Depends(get_db), admin_id: int = Depends(require_admin)):
    try:
        pagina = PaginaRepository.get(db, id_pagina)
        versiones = PaginaRepository.versiones(db, id_pagina)
    except NotFoundError as e:
        raise _no_encontrada(e) from e
    return [
        {
            "id": v.id,
            "numero": v.numero,
            "nota": v.nota,
            "creado_en": v.creado_en,
            "titulo": (v.contenido or {}).get("titulo", ""),
            "total_secciones": len((v.contenido or {}).get("secciones", [])),
            "es_publicada": v.id == pagina.id_version_publicada,
            "es_programada": v.id == pagina.id_version_programada,
        }
        for v in versiones
    ]


@router.post("/admin/paginas/{id_pagina}/versiones/{id_version}/restaurar", response_model=PaginaDetalle)
def restaurar_version(
    id_pagina: int, id_version: int, db: Session = Depends(get_db), admin_id: int = Depends(require_admin)
):
    """Copia la versión al borrador; lo publicado no cambia hasta publicar."""
    try:
        pagina = PaginaRepository.restaurar_version(db, id_pagina, id_version)
    except (NotFoundError, ReglaPaginaError) as e:
        raise _errores_pagina(e) from e
    return _detalle(db, pagina)


@router.post("/admin/paginas/{id_pagina}/duplicar", response_model=PaginaDetalle, status_code=201)
def duplicar_pagina(id_pagina: int, db: Session = Depends(get_db), admin_id: int = Depends(require_admin)):
    limites.exigir_limite(db, "max_paginas")
    try:
        copia = PaginaRepository.duplicar(db, id_pagina)
    except NotFoundError as e:
        raise _no_encontrada(e) from e
    _invalidar_paginas()
    return _detalle(db, copia)


@router.delete("/admin/paginas/{id_pagina}", status_code=204)
def eliminar_pagina(id_pagina: int, db: Session = Depends(get_db), admin_id: int = Depends(require_admin)):
    """Mueve la página a la papelera (se puede restaurar)."""
    try:
        PaginaRepository.a_papelera(db, id_pagina)
    except (NotFoundError, ReglaPaginaError) as e:
        raise _errores_pagina(e) from e
    _invalidar_paginas()
    return Response(status_code=204)


@router.post("/admin/paginas/{id_pagina}/restaurar", response_model=PaginaDetalle)
def restaurar_pagina(id_pagina: int, db: Session = Depends(get_db), admin_id: int = Depends(require_admin)):
    try:
        pagina = PaginaRepository.restaurar(db, id_pagina)
    except (NotFoundError, ReglaPaginaError) as e:
        raise _errores_pagina(e) from e
    _invalidar_paginas()
    return _detalle(db, pagina)


@router.delete("/admin/paginas/{id_pagina}/definitivo", status_code=204)
def eliminar_pagina_definitivo(id_pagina: int, db: Session = Depends(get_db), admin_id: int = Depends(require_admin)):
    """Borra para siempre una página que ya está en la papelera."""
    try:
        PaginaRepository.eliminar_definitivo(db, id_pagina)
    except (NotFoundError, ReglaPaginaError) as e:
        raise _errores_pagina(e) from e
    _invalidar_paginas()
    return Response(status_code=204)


# ===================== ADMIN: secciones (borrador) =====================
@router.post("/admin/paginas/{id_pagina}/secciones", response_model=SeccionResponse, status_code=201)
def agregar_seccion(
    id_pagina: int,
    datos: SeccionCreate,
    db: Session = Depends(get_db),
    admin_id: int = Depends(require_admin),
):
    contenido = _validar_datos_o_422(datos.tipo, datos.datos)
    estilo = _validar_estilo_o_422(datos.tipo, datos.estilo)
    try:
        return PaginaRepository.agregar_seccion(
            db, id_pagina, datos.tipo, contenido, datos.visible, estilo, posicion=datos.posicion
        )
    except (NotFoundError, ReglaPaginaError) as e:
        raise _errores_pagina(e) from e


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
    except (NotFoundError, ReglaPaginaError) as e:
        raise _errores_pagina(e) from e
    except OrdenInvalidoError as e:
        raise HTTPException(status_code=422, detail=str(e)) from e
    return _detalle(db, pagina)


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
        cambios = {}
        if datos.datos is not None:
            cambios["datos"] = _validar_datos_o_422(seccion.tipo, datos.datos)
        if datos.estilo is not None:
            cambios["estilo"] = _validar_estilo_o_422(seccion.tipo, datos.estilo)
        return PaginaRepository.actualizar_seccion(db, id_pagina, id_seccion, cambios)
    except (NotFoundError, ReglaPaginaError) as e:
        raise _errores_pagina(e) from e


@router.post(
    "/admin/paginas/{id_pagina}/secciones/{id_seccion}/duplicar", response_model=SeccionResponse, status_code=201
)
def duplicar_seccion(
    id_pagina: int, id_seccion: int, db: Session = Depends(get_db), admin_id: int = Depends(require_admin)
):
    try:
        return PaginaRepository.duplicar_seccion(db, id_pagina, id_seccion)
    except (NotFoundError, ReglaPaginaError) as e:
        raise _errores_pagina(e) from e


@router.put("/admin/paginas/{id_pagina}/secciones/{id_seccion}/visible", response_model=SeccionResponse)
def cambiar_visibilidad_seccion(
    id_pagina: int,
    id_seccion: int,
    datos: SeccionVisible,
    db: Session = Depends(get_db),
    admin_id: int = Depends(require_admin),
):
    try:
        return PaginaRepository.actualizar_seccion(db, id_pagina, id_seccion, {"visible": datos.visible})
    except (NotFoundError, ReglaPaginaError) as e:
        raise _errores_pagina(e) from e


@router.delete("/admin/paginas/{id_pagina}/secciones/{id_seccion}", status_code=204)
def eliminar_seccion(
    id_pagina: int,
    id_seccion: int,
    db: Session = Depends(get_db),
    admin_id: int = Depends(require_admin),
):
    try:
        PaginaRepository.eliminar_seccion(db, id_pagina, id_seccion)
    except (NotFoundError, ReglaPaginaError) as e:
        raise _errores_pagina(e) from e
    return Response(status_code=204)
