"""Biblioteca de medios del constructor de sitio (solo admin).

Imágenes para las secciones de las páginas (hero, galería, tarjetas...).
Se valida el tipo REAL del archivo (bytes de cabecera, no la extensión ni
el content-type declarado) y el tamaño máximo (2 MB) antes de guardarlo con
app/core/image_storage.py (Cloudinary si está configurado; si no, disco
local bajo /uploads/sitio).

- GET    /api/admin/medios          lista (más recientes primero)
- POST   /api/admin/medios          subir (multipart: archivo, alt opcional)
- PUT    /api/admin/medios/{id}     cambiar el texto alternativo
- DELETE /api/admin/medios/{id}     borrar (también el archivo)
"""

import re

from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.exceptions import NotFoundError
from app.core.file_validation import validar_y_leer_archivo
from app.core.image_storage import borrar_imagen, guardar_imagen
from app.core.security import require_admin
from app.repositories.sitio_repository import MedioRepository
from app.schemas.sitio_schema import MedioResponse, MedioUpdate

router = APIRouter(prefix="/api/admin/medios", tags=["Sitio web"])

TIPOS_IMAGEN = {"image/jpeg", "image/png", "image/webp"}
TAMANO_MAXIMO = 2 * 1024 * 1024
CARPETA = "sitio"
PREFIJO = "/uploads/sitio"
_ETIQUETA_HTML = re.compile(r"<\s*[a-zA-Z!/?]")
_NOMBRE_SEGURO = re.compile(r"[^\w.\- ]+", re.UNICODE)


def _limpiar_texto(valor: str, max_len: int) -> str:
    valor = (valor or "").strip()[:max_len]
    if _ETIQUETA_HTML.search(valor):
        raise HTTPException(status_code=422, detail="No se permite HTML: escribe solo texto")
    return valor


@router.get("", response_model=list[MedioResponse])
def listar_medios(db: Session = Depends(get_db), admin_id: int = Depends(require_admin)):
    return MedioRepository.listar(db)


@router.post("", response_model=MedioResponse, status_code=201)
async def subir_medio(
    archivo: UploadFile = File(...),
    alt: str = Form(""),
    db: Session = Depends(get_db),
    admin_id: int = Depends(require_admin),
):
    alt = _limpiar_texto(alt, 160)
    contenido, extension = await validar_y_leer_archivo(
        archivo,
        tipos_permitidos=TIPOS_IMAGEN,
        mensaje_tipo="Solo se permiten imágenes JPG, PNG o WebP.",
        tamano_maximo_bytes=TAMANO_MAXIMO,
    )
    url = guardar_imagen(contenido, extension, carpeta=CARPETA, public_path_prefix=PREFIJO)
    nombre = _NOMBRE_SEGURO.sub("", archivo.filename or "")[:160].strip() or f"imagen.{extension}"
    return MedioRepository.crear(
        db,
        url=url,
        nombre=nombre,
        alt=alt,
        tipo_mime=archivo.content_type,
        tamano_bytes=len(contenido),
        id_usuario=admin_id,
    )


@router.put("/{id_medio}", response_model=MedioResponse)
def actualizar_medio(
    id_medio: int, datos: MedioUpdate, db: Session = Depends(get_db), admin_id: int = Depends(require_admin)
):
    try:
        return MedioRepository.actualizar_alt(db, id_medio, datos.alt)
    except NotFoundError as e:
        raise HTTPException(status_code=404, detail=e.detail) from e


@router.delete("/{id_medio}", status_code=204)
def eliminar_medio(id_medio: int, db: Session = Depends(get_db), admin_id: int = Depends(require_admin)):
    try:
        medio = MedioRepository.eliminar(db, id_medio)
    except NotFoundError as e:
        raise HTTPException(status_code=404, detail=e.detail) from e
    borrar_imagen(medio.url, carpeta=CARPETA, public_path_prefix=PREFIJO)
    return Response(status_code=204)
