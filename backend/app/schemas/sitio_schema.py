"""Esquemas del constructor de sitio: identidad, páginas y secciones.

Regla de seguridad (XSS): ningún campo acepta HTML. Los textos se guardan y
se devuelven como texto plano (React los escapa al pintarlos) y además se
rechaza cualquier cosa con forma de etiqueta (`<script`, `<img`, `</p>`...)
para que el dato guardado nunca sea peligroso aunque mañana lo pinte otro
cliente. Las URL solo pueden ser http(s) absolutas o rutas del propio sitio
("/p/nosotros"): `javascript:`, `data:` y `//otro-dominio` se rechazan.
"""

import re
from datetime import datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, EmailStr, Field, StringConstraints, model_validator

# ─── Tipos base ────────────────────────────────────────────────────────────

_ETIQUETA_HTML = re.compile(r"<\s*[a-zA-Z!/?]")
_URL_ABSOLUTA = re.compile(r"^https?://[^\s<>\"'`\\]+$", re.IGNORECASE)
_URL_RELATIVA = re.compile(r"^/(?![/\\])[^\s<>\"'`\\]*$")
_SLUG = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
_TELEFONO = re.compile(r"^\+?[\d\s\-().]{7,20}$")
_NIT = re.compile(r"^[\d.\-\s]{5,20}$")
_RNT = re.compile(r"^\d{3,10}$")


def _sin_html(v: str) -> str:
    if _ETIQUETA_HTML.search(v):
        raise ValueError("No se permite HTML: escribe solo texto")
    return v


def _url_segura(v: str) -> str:
    if v == "":
        return v
    if not (_URL_ABSOLUTA.match(v) or _URL_RELATIVA.match(v)):
        raise ValueError("URL inválida: usa una dirección http(s):// o una ruta del sitio que empiece por /")
    return v


def Texto(max_len: int, min_len: int = 0):  # noqa: N802 -- se usa como tipo
    return Annotated[
        str,
        StringConstraints(strip_whitespace=True, min_length=min_len, max_length=max_len),
        AfterValidator(_sin_html),
    ]


Url = Annotated[str, StringConstraints(strip_whitespace=True, max_length=500), AfterValidator(_url_segura)]


def _patron(regex: re.Pattern, mensaje: str):
    def _validar(v: str) -> str:
        if not regex.match(v):
            raise ValueError(mensaje)
        return v

    return AfterValidator(_validar)


_ESPACIOS = StringConstraints(strip_whitespace=True, max_length=30)
Telefono = Annotated[str, _ESPACIOS, _patron(_TELEFONO, "Teléfono inválido: usa solo números, espacios, + y guiones")]
Nit = Annotated[str, _ESPACIOS, _patron(_NIT, "NIT inválido: usa números, puntos y guion")]
Rnt = Annotated[str, _ESPACIOS, _patron(_RNT, "RNT inválido: solo números")]


# ─── Identidad del sitio ───────────────────────────────────────────────────


class SitioBase(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    nombre_comercial: Texto(80, 2)
    razon_social: Texto(150) | None = None
    nit: Nit | None = None
    eslogan: Texto(120) | None = None
    logo_url: Url | None = None
    favicon_url: Url | None = None
    email_contacto: Annotated[EmailStr | None, Field(max_length=150)] = None
    telefono: Telefono | None = None
    whatsapp: Telefono | None = None
    direccion: Texto(200) | None = None
    ciudad: Texto(80) | None = None
    rnt: Rnt | None = None
    instagram_url: Url | None = None
    facebook_url: Url | None = None
    tiktok_url: Url | None = None
    youtube_url: Url | None = None

    @model_validator(mode="before")
    @classmethod
    def _vacios_a_none(cls, valores):
        # "" en un campo opcional significa "sin dato": se guarda NULL.
        if isinstance(valores, dict):
            return {
                k: (None if k != "nombre_comercial" and isinstance(v, str) and not v.strip() else v)
                for k, v in valores.items()
            }
        return valores


class SitioUpdate(SitioBase):
    pass


class SitioResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    nombre_comercial: str
    razon_social: str | None = None
    nit: str | None = None
    eslogan: str | None = None
    logo_url: str | None = None
    favicon_url: str | None = None
    email_contacto: str | None = None
    telefono: str | None = None
    whatsapp: str | None = None
    direccion: str | None = None
    ciudad: str | None = None
    rnt: str | None = None
    instagram_url: str | None = None
    facebook_url: str | None = None
    tiktok_url: str | None = None
    youtube_url: str | None = None
    fecha_actualizacion: datetime | None = None


# ─── Datos de cada tipo de sección ─────────────────────────────────────────


class _Datos(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")


class DatosVacios(_Datos):
    """Bloques del inicio que se pintan tal cual (sin textos editables)."""


class DatosVideos(_Datos):
    titulo: Texto(120) = ""
    subtitulo: Texto(200) = ""


class DatosTexto(_Datos):
    titulo: Texto(120) = ""
    parrafos: list[Texto(2000)] = Field(default_factory=list, max_length=20)


class DatosImagenTexto(_Datos):
    imagen_url: Url = ""
    alt: Texto(160) = ""
    titulo: Texto(120) = ""
    texto: Texto(2000) = ""
    lado: Literal["izquierda", "derecha"] = "izquierda"
    boton_texto: Texto(40) = ""
    boton_url: Url = ""


class DatosLlamadoAccion(_Datos):
    titulo: Texto(120) = ""
    texto: Texto(500) = ""
    boton_texto: Texto(40) = ""
    boton_url: Url = ""


class Pregunta(_Datos):
    pregunta: Texto(200, 1)
    respuesta: Texto(2000, 1)


class DatosPreguntas(_Datos):
    titulo: Texto(120) = ""
    items: list[Pregunta] = Field(default_factory=list, max_length=30)


class Tarjeta(_Datos):
    titulo: Texto(120, 1)
    texto: Texto(500) = ""
    imagen_url: Url = ""
    url: Url = ""


class DatosTarjetas(_Datos):
    titulo: Texto(120) = ""
    items: list[Tarjeta] = Field(default_factory=list, max_length=12)


class ImagenGaleria(_Datos):
    url: Url = Field(min_length=1)
    alt: Texto(160) = ""


class DatosGaleria(_Datos):
    titulo: Texto(120) = ""
    imagenes: list[ImagenGaleria] = Field(default_factory=list, max_length=24)


# Catálogo cerrado: tipo -> esquema de `datos`. El frontend tiene el espejo
# en alecktourfrondend/src/app/components/sitio/tiposSeccion.ts.
TIPOS_SECCION: dict[str, type[_Datos]] = {
    "inicio_hero": DatosVacios,
    "inicio_confianza": DatosVacios,
    "inicio_ofertas_vuelos": DatosVacios,
    "inicio_banner_combo": DatosVacios,
    "inicio_hoteles": DatosVacios,
    "inicio_banners": DatosVacios,
    "inicio_promociones": DatosVacios,
    "inicio_ofertas_hoteles": DatosVacios,
    "inicio_videos": DatosVideos,
    "inicio_resenas": DatosVacios,
    "inicio_blog": DatosVacios,
    "texto": DatosTexto,
    "imagen_texto": DatosImagenTexto,
    "llamado_accion": DatosLlamadoAccion,
    "preguntas": DatosPreguntas,
    "tarjetas": DatosTarjetas,
    "galeria": DatosGaleria,
}

TipoSeccion = Literal[
    "inicio_hero",
    "inicio_confianza",
    "inicio_ofertas_vuelos",
    "inicio_banner_combo",
    "inicio_hoteles",
    "inicio_banners",
    "inicio_promociones",
    "inicio_ofertas_hoteles",
    "inicio_videos",
    "inicio_resenas",
    "inicio_blog",
    "texto",
    "imagen_texto",
    "llamado_accion",
    "preguntas",
    "tarjetas",
    "galeria",
]


def validar_datos(tipo: str, datos: dict | None) -> dict:
    """Valida `datos` contra el esquema de su tipo y devuelve la versión
    normalizada (con valores por defecto). Lanza pydantic.ValidationError."""
    esquema = TIPOS_SECCION[tipo]
    return esquema.model_validate(datos or {}).model_dump()


# ─── Páginas y secciones ───────────────────────────────────────────────────

Slug = Annotated[
    str,
    StringConstraints(strip_whitespace=True, to_lower=True, min_length=1, max_length=80, pattern=_SLUG.pattern),
]
EstadoPagina = Literal["borrador", "publicada", "oculta"]


class PaginaCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    titulo: Texto(120, 2)
    # Si no se envía, se genera a partir del título.
    slug: Slug | None = None
    descripcion_seo: Texto(300) | None = None
    estado: EstadoPagina = "borrador"
    en_menu: bool = False
    orden_menu: int = Field(default=0, ge=0, le=999)


class PaginaUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    titulo: Texto(120, 2) | None = None
    slug: Slug | None = None
    descripcion_seo: Texto(300) | None = None
    estado: EstadoPagina | None = None
    en_menu: bool | None = None
    orden_menu: int | None = Field(default=None, ge=0, le=999)


class PaginaEstado(BaseModel):
    model_config = ConfigDict(extra="forbid")

    estado: EstadoPagina


class SeccionCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    tipo: TipoSeccion
    datos: dict | None = None
    visible: bool = True


class SeccionUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    datos: dict


class SeccionVisible(BaseModel):
    model_config = ConfigDict(extra="forbid")

    visible: bool


class OrdenSecciones(BaseModel):
    model_config = ConfigDict(extra="forbid")

    ids: list[int] = Field(max_length=200)


class SeccionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    tipo: str
    orden: int
    visible: bool
    datos: dict


class PaginaResumen(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    slug: str
    titulo: str
    descripcion_seo: str | None = None
    estado: str
    en_menu: bool
    orden_menu: int
    es_inicio: bool
    fecha_actualizacion: datetime | None = None
    total_secciones: int = 0


class PaginaDetalle(PaginaResumen):
    secciones: list[SeccionResponse] = []


class PaginaPublica(BaseModel):
    slug: str
    titulo: str
    descripcion_seo: str | None = None
    es_inicio: bool
    secciones: list[SeccionResponse]


class EnlaceMenu(BaseModel):
    slug: str
    titulo: str
