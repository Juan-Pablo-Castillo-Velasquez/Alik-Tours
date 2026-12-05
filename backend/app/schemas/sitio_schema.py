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

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    StringConstraints,
    ValidationInfo,
    field_validator,
    model_validator,
)

# ─── Tipos base ────────────────────────────────────────────────────────────

_ETIQUETA_HTML = re.compile(r"<\s*[a-zA-Z!/?]")
_URL_ABSOLUTA = re.compile(r"^https?://[^\s<>\"'`\\]+$", re.IGNORECASE)
_URL_RELATIVA = re.compile(r"^/(?![/\\])[^\s<>\"'`\\]*$")
_SLUG = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
_TELEFONO = re.compile(r"^\+?[\d\s\-().]{7,20}$")
_NIT = re.compile(r"^[\d.\-\s]{5,20}$")
_RNT = re.compile(r"^\d{3,10}$")
_HEX = re.compile(r"^#[0-9a-fA-F]{6}$")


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
ColorHex = Annotated[
    str, StringConstraints(strip_whitespace=True, max_length=7), _patron(_HEX, "Color inválido: usa el formato #RRGGBB")
]


# ─── Texto enriquecido (Markdown mínimo, nunca HTML) ───────────────────────
# Sintaxis admitida, la misma que pinta components/sitio/textoRico.tsx:
#   **negrita**, *cursiva*, [texto](https://… o /ruta), listas "- " y "1. ",
#   subtítulos "## " y párrafos separados por una línea en blanco.
# El texto se guarda tal cual y el frontend lo convierte en elementos React
# (sin innerHTML). Aquí se rechaza HTML, imágenes y enlaces peligrosos.
_ENLACE_MD = re.compile(r"\[([^\]\n]*)\]\(([^)\n]*)\)")
_IMAGEN_MD = re.compile(r"!\[[^\]\n]*\]\(")


def _texto_rico_seguro(v: str) -> str:
    _sin_html(v)
    if _IMAGEN_MD.search(v):
        raise ValueError("Las imágenes van en su propio bloque, no dentro del texto")
    for texto, url in _ENLACE_MD.findall(v):
        if not texto.strip() or not url.strip():
            raise ValueError("Cada enlace necesita texto y dirección: [texto](https://…)")
        if not (_URL_ABSOLUTA.match(url.strip()) or _URL_RELATIVA.match(url.strip())):
            raise ValueError("Enlace inválido: usa https://… o una ruta del sitio que empiece por /")
    return v


def TextoRico(max_len: int):  # noqa: N802 -- se usa como tipo
    return Annotated[
        str,
        StringConstraints(strip_whitespace=True, max_length=max_len),
        AfterValidator(_texto_rico_seguro),
    ]


# ─── Inserciones externas: solo proveedores conocidos ─────────────────────
_MAPA_GOOGLE = re.compile(r"^https://www\.google\.com/maps/embed\?pb=[A-Za-z0-9!.%_\-:,+*]{10,2000}$")
_MAPA_GOOGLE_Q = re.compile(
    r"^https://(www\.|maps\.)?google\.com/maps\?(?:[A-Za-z0-9=&.,%_\-+]*&)?output=embed(?:&[A-Za-z0-9=&.,%_\-+]*)?$"
)
_MAPA_OSM = re.compile(r"^https://www\.openstreetmap\.org/export/embed\.html\?[A-Za-z0-9=&.,%_\-]{5,500}$")
_YOUTUBE = re.compile(
    r"^https://(?:www\.|m\.)?(?:youtube\.com/(?:watch\?v=|embed/|shorts/)|youtu\.be/)([A-Za-z0-9_-]{11})(?:[?&][A-Za-z0-9=&_%.-]*)?$"
)
_VIMEO = re.compile(r"^https://(?:www\.|player\.)?vimeo\.com/(?:video/)?(\d{5,12})(?:[?/][A-Za-z0-9=&_%.-]*)?$")


def _mapa_seguro(v: str) -> str:
    if v and not (_MAPA_GOOGLE.match(v) or _MAPA_GOOGLE_Q.match(v) or _MAPA_OSM.match(v)):
        raise ValueError(
            "Pega el enlace para insertar de Google Maps (https://www.google.com/maps/embed?pb=…) "
            "u OpenStreetMap (https://www.openstreetmap.org/export/embed.html?…)"
        )
    return v


def _video_seguro(v: str) -> str:
    if v and not (_YOUTUBE.match(v) or _VIMEO.match(v)):
        raise ValueError("Usa un enlace de YouTube (youtube.com/watch?v=…, youtu.be/…) o de Vimeo (vimeo.com/…)")
    return v


UrlMapa = Annotated[str, StringConstraints(strip_whitespace=True, max_length=2100), AfterValidator(_mapa_seguro)]
UrlVideo = Annotated[str, StringConstraints(strip_whitespace=True, max_length=300), AfterValidator(_video_seguro)]


# ─── Identidad del sitio ───────────────────────────────────────────────────

# Opciones cerradas del módulo "Mi agencia" (mismo catálogo en el frontend:
# alecktourfrondend/src/app/utils/marcaAgencia.ts).
TIPOGRAFIAS = ("jakarta", "inter", "lora", "sistema")
ESQUINAS = ("redondeadas", "suaves", "rectas")

# Cada red solo acepta enlaces https de su propio dominio.
_REDES: dict[str, tuple[str, str]] = {
    "instagram_url": (r"(?:www\.)?instagram\.com", "Instagram (https://instagram.com/tu_cuenta)"),
    "facebook_url": (r"(?:www\.|m\.|web\.)?(?:facebook\.com|fb\.com)", "Facebook (https://facebook.com/tu_pagina)"),
    "tiktok_url": (r"(?:www\.)?tiktok\.com", "TikTok (https://tiktok.com/@tu_cuenta)"),
    "youtube_url": (r"(?:www\.|m\.)?(?:youtube\.com|youtu\.be)", "YouTube (https://youtube.com/@tu_canal)"),
}
_RED_PATRON = {
    k: re.compile(rf"^https://{dominio}(?:/[^\s<>\"'`\\]*)?$", re.IGNORECASE) for k, (dominio, _) in _REDES.items()
}


class SitioBase(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    nombre_comercial: Texto(80, 2)
    razon_social: Texto(150) | None = None
    nit: Nit | None = None
    eslogan: Texto(120) | None = None
    descripcion: Texto(300) | None = None
    logo_url: Url | None = None
    logo_oscuro_url: Url | None = None
    favicon_url: Url | None = None
    color_primario: ColorHex | None = None
    color_secundario: ColorHex | None = None
    tipografia: Literal[TIPOGRAFIAS] | None = None  # type: ignore[valid-type]
    esquinas: Literal[ESQUINAS] | None = None  # type: ignore[valid-type]
    email_contacto: Annotated[EmailStr | None, Field(max_length=150)] = None
    telefono: Telefono | None = None
    whatsapp: Telefono | None = None
    direccion: Texto(200) | None = None
    ciudad: Texto(80) | None = None
    horario: Texto(200) | None = None
    mapa_url: UrlMapa | None = None
    rnt: Rnt | None = None
    representante_legal: Texto(120) | None = None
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

    @field_validator("nit")
    @classmethod
    def _dv_del_nit(cls, v: str | None) -> str | None:
        # "900.123.456-8": si trae dígito de verificación, debe ser el correcto.
        if v and "-" in v:
            numero, dv = v.rsplit("-", 1)
            dv = dv.strip()
            if not re.fullmatch(r"\d", dv):
                raise ValueError("NIT inválido: después del guion va un solo dígito de verificación")
            from app.services.facturacion.nit import calcular_dv, limpiar_nit

            if not limpiar_nit(numero) or len(limpiar_nit(numero)) > 15:
                raise ValueError("NIT inválido: escribe entre 1 y 15 dígitos antes del guion")
            esperado = calcular_dv(numero)
            if esperado != int(dv):
                raise ValueError(f"El dígito de verificación no corresponde a este NIT (debería ser {esperado})")
        return v

    @field_validator(*_REDES)
    @classmethod
    def _red_de_su_dominio(cls, v: str | None, info: ValidationInfo) -> str | None:
        if v and not _RED_PATRON[info.field_name].match(v):
            raise ValueError(f"Usa un enlace https de {_REDES[info.field_name][1]}")
        return v


class SitioUpdate(SitioBase):
    pass


class SitioResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    nombre_comercial: str
    razon_social: str | None = None
    nit: str | None = None
    eslogan: str | None = None
    descripcion: str | None = None
    logo_url: str | None = None
    logo_oscuro_url: str | None = None
    favicon_url: str | None = None
    color_primario: str | None = None
    color_secundario: str | None = None
    tipografia: str | None = None
    esquinas: str | None = None
    email_contacto: str | None = None
    telefono: str | None = None
    whatsapp: str | None = None
    direccion: str | None = None
    ciudad: str | None = None
    horario: str | None = None
    mapa_url: str | None = None
    rnt: str | None = None
    representante_legal: str | None = None
    instagram_url: str | None = None
    facebook_url: str | None = None
    tiktok_url: str | None = None
    youtube_url: str | None = None
    fecha_actualizacion: datetime | None = None


class DireccionWeb(BaseModel):
    """Dirección pública de la agencia y lo que su plan le deja cambiar."""

    slug: str
    url_sitio: str
    subdominio: str | None = None
    dominio_personalizado: str | None = None
    permite_subdominio: bool
    permite_dominio_propio: bool
    plan: str | None = None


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


ICONOS = (
    "",
    "avion",
    "hotel",
    "mapa",
    "maleta",
    "sol",
    "montana",
    "playa",
    "camara",
    "estrella",
    "escudo",
    "corazon",
    "reloj",
    "telefono",
    "tarjeta",
    "usuarios",
    "brujula",
    "barco",
    "bus",
    "check",
)
Icono = Literal[ICONOS]


class Tarjeta(_Datos):
    titulo: Texto(120, 1)
    texto: Texto(500) = ""
    imagen_url: Url = ""
    url: Url = ""
    icono: Icono = ""


class DatosTarjetas(_Datos):
    titulo: Texto(120) = ""
    items: list[Tarjeta] = Field(default_factory=list, max_length=12)


class ImagenGaleria(_Datos):
    url: Url = Field(min_length=1)
    alt: Texto(160) = ""


class DatosGaleria(_Datos):
    titulo: Texto(120) = ""
    imagenes: list[ImagenGaleria] = Field(default_factory=list, max_length=24)


class DatosHero(_Datos):
    titulo: Texto(120) = ""
    subtitulo: Texto(300) = ""
    imagen_url: Url = ""
    alt: Texto(160) = ""
    boton_texto: Texto(40) = ""
    boton_url: Url = ""
    boton2_texto: Texto(40) = ""
    boton2_url: Url = ""


class DatosTextoEnriquecido(_Datos):
    titulo: Texto(120) = ""
    contenido: TextoRico(10000) = ""


class Testimonio(_Datos):
    nombre: Texto(80, 1)
    texto: Texto(600, 1)
    detalle: Texto(80) = ""
    foto_url: Url = ""


class DatosTestimonios(_Datos):
    """Solo testimonios reales y con permiso: el bloque no se publica hasta
    que el admin lo confirma con `permiso_confirmado`."""

    titulo: Texto(120) = ""
    items: list[Testimonio] = Field(default_factory=list, max_length=12)
    permiso_confirmado: bool = False


class DatosDestacados(_Datos):
    titulo: Texto(120) = ""
    fuente: Literal["paquetes", "hoteles", "vuelos"] = "paquetes"
    modo: Literal["recientes", "filtro", "seleccion"] = "recientes"
    destino: Texto(80) = ""
    ids: list[Annotated[int, Field(ge=1)]] = Field(default_factory=list, max_length=12)
    limite: int = Field(default=6, ge=1, le=12)
    boton_texto: Texto(40) = ""
    boton_url: Url = ""


class DatosContacto(_Datos):
    titulo: Texto(120) = ""
    texto: Texto(500) = ""
    asunto: Texto(150) = ""
    boton_texto: Texto(40) = ""


class DatosMapa(_Datos):
    titulo: Texto(120) = ""
    url: UrlMapa = ""
    descripcion: Texto(160) = ""
    alto: Literal["normal", "alto"] = "normal"


class DatosVideo(_Datos):
    titulo: Texto(120) = ""
    url: UrlVideo = ""
    descripcion: Texto(300) = ""


class DatosSeparador(_Datos):
    forma: Literal["linea", "espacio"] = "linea"
    tamano: Literal["pequeno", "mediano", "grande"] = "mediano"


class Columna(_Datos):
    titulo: Texto(120) = ""
    contenido: TextoRico(3000) = ""


class DatosColumnas(_Datos):
    titulo: Texto(120) = ""
    columnas: list[Columna] = Field(default_factory=list, max_length=3)


# ─── Componentes del constructor simple (rama saas/mi-agencia) ─────────────


class Diapositiva(_Datos):
    imagen_url: Url = ""
    alt: Texto(160) = ""
    titulo: Texto(120) = ""
    texto: Texto(300) = ""
    boton_texto: Texto(40) = ""
    boton_url: Url = ""


class DatosCarrusel(_Datos):
    titulo: Texto(120) = ""
    diapositivas: list[Diapositiva] = Field(default_factory=list, max_length=10)
    autoplay: bool = False
    intervalo: int = Field(default=6, ge=3, le=15)
    alto: Literal["normal", "alto"] = "normal"


class DatosImagenConFotos(_Datos):
    titulo: Texto(120) = ""
    texto: Texto(1000) = ""
    imagen_url: Url = ""
    alt: Texto(160) = ""
    fotos: list[ImagenGaleria] = Field(default_factory=list, max_length=6)
    lado: Literal["izquierda", "derecha"] = "izquierda"
    boton_texto: Texto(40) = ""
    boton_url: Url = ""


class DatosBannerImagen(_Datos):
    titulo: Texto(120) = ""
    texto: Texto(300) = ""
    imagen_url: Url = ""
    alt: Texto(160) = ""
    boton_texto: Texto(40) = ""
    boton_url: Url = ""
    velo: Literal["suave", "medio", "fuerte"] = "medio"
    alineacion: Literal["izquierda", "centro"] = "centro"
    alto: Literal["normal", "alto"] = "normal"


class Cifra(_Datos):
    valor: Texto(20, 1)
    etiqueta: Texto(80, 1)
    detalle: Texto(160) = ""


class DatosCifras(_Datos):
    titulo: Texto(120) = ""
    items: list[Cifra] = Field(default_factory=list, max_length=4)


class DiaItinerario(_Datos):
    titulo: Texto(120, 1)
    descripcion: Texto(1000) = ""
    imagen_url: Url = ""
    alt: Texto(160) = ""


class DatosItinerario(_Datos):
    titulo: Texto(120) = ""
    introduccion: Texto(500) = ""
    dias: list[DiaItinerario] = Field(default_factory=list, max_length=30)


class LogoAliado(_Datos):
    imagen_url: Url = Field(min_length=1)
    nombre: Texto(80, 1)
    enlace: Url = ""


class DatosLogos(_Datos):
    """Solo marcas con permiso de uso: no se publica sin `permiso_confirmado`."""

    titulo: Texto(120) = ""
    items: list[LogoAliado] = Field(default_factory=list, max_length=24)
    permiso_confirmado: bool = False


class Persona(_Datos):
    nombre: Texto(80, 1)
    cargo: Texto(80) = ""
    foto_url: Url = ""
    texto: Texto(300) = ""


class DatosEquipo(_Datos):
    titulo: Texto(120) = ""
    items: list[Persona] = Field(default_factory=list, max_length=24)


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
    "hero": DatosHero,
    "texto_enriquecido": DatosTextoEnriquecido,
    "testimonios": DatosTestimonios,
    "destacados": DatosDestacados,
    "contacto": DatosContacto,
    "mapa": DatosMapa,
    "video": DatosVideo,
    "separador": DatosSeparador,
    "columnas": DatosColumnas,
    "carrusel": DatosCarrusel,
    "imagen_con_fotos": DatosImagenConFotos,
    "banner_imagen": DatosBannerImagen,
    "cifras": DatosCifras,
    "itinerario": DatosItinerario,
    "logos": DatosLogos,
    "equipo": DatosEquipo,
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
    "hero",
    "texto_enriquecido",
    "testimonios",
    "destacados",
    "contacto",
    "mapa",
    "video",
    "separador",
    "columnas",
    "carrusel",
    "imagen_con_fotos",
    "banner_imagen",
    "cifras",
    "itinerario",
    "logos",
    "equipo",
]


def validar_datos(tipo: str, datos: dict | None) -> dict:
    """Valida `datos` contra el esquema de su tipo y devuelve la versión
    normalizada (con valores por defecto). Lanza pydantic.ValidationError."""
    esquema = TIPOS_SECCION[tipo]
    return esquema.model_validate(datos or {}).model_dump()


# ─── Diseño por sección (lista blanca, nunca CSS libre) ────────────────────

# Variantes de diseño por tipo ("" = la de siempre).
VARIANTES: dict[str, tuple[str, ...]] = {
    "hero": ("fondo", "dividido"),
    "tarjetas": ("2", "3", "4"),
    "destacados": ("2", "3", "4"),
    "galeria": ("cuadricula", "mosaico"),
    "testimonios": ("tarjetas", "destacado"),
}
# Los bloques del inicio traen su propio diseño: solo admiten esto.
_CLAVES_BLOQUES_INICIO = {"animacion", "ocultar_movil", "ocultar_escritorio"}


class EstiloSeccion(_Datos):
    fondo: Literal["ninguno", "claro", "marca", "oscuro", "imagen"] = "ninguno"
    fondo_imagen_url: Url = ""
    superposicion: Literal["suave", "media", "fuerte"] = "media"
    espaciado: Literal["compacto", "normal", "amplio"] = "normal"
    ancho: Literal["normal", "ancho", "completo"] = "normal"
    alineacion: Literal["izquierda", "centro"] = "izquierda"
    variante: Annotated[str, StringConstraints(max_length=20)] = ""
    animacion: Literal["ninguna", "suave"] = "ninguna"
    ocultar_movil: bool = False
    ocultar_escritorio: bool = False

    @model_validator(mode="after")
    def _coherente(self):
        if self.fondo == "imagen" and not self.fondo_imagen_url:
            raise ValueError("Elige la imagen de fondo o cambia el tipo de fondo")
        if self.ocultar_movil and self.ocultar_escritorio:
            raise ValueError("Una sección oculta en móvil y en escritorio no se vería nunca: usa «Ocultar sección»")
        return self


_ESTILO_POR_DEFECTO = EstiloSeccion().model_dump()


def validar_estilo(tipo: str, estilo: dict | None) -> dict:
    """Valida el diseño de una sección para su tipo y lo devuelve
    normalizado. Lanza pydantic.ValidationError o ValueError."""
    normalizado = EstiloSeccion.model_validate(estilo or {}).model_dump()
    variante = normalizado["variante"]
    if variante and variante not in VARIANTES.get(tipo, ()):
        raise ValueError(f"La variante «{variante}» no existe para este tipo de sección")
    if tipo.startswith("inicio_"):
        for clave, valor in normalizado.items():
            if clave not in _CLAVES_BLOQUES_INICIO and valor != _ESTILO_POR_DEFECTO[clave]:
                raise ValueError("Los bloques del inicio solo admiten animación y visibilidad por dispositivo")
    return normalizado


# ─── Páginas y secciones ───────────────────────────────────────────────────

Slug = Annotated[
    str,
    StringConstraints(strip_whitespace=True, to_lower=True, min_length=1, max_length=80, pattern=_SLUG.pattern),
]
EstadoPagina = Literal["borrador", "publicada", "oculta"]
Plantilla = Literal["en_blanco", "sobre_nosotros", "destino", "promocion", "contacto", "preguntas"]
# Slugs que chocan con rutas del API o del frontend.
SLUGS_RESERVADOS = {"menu", "menus", "vista-previa", "sitemap", "sitemap-xml", "admin"}


def _slug_permitido(v: str | None) -> str | None:
    if v is not None and v in SLUGS_RESERVADOS:
        raise ValueError(f"La dirección «{v}» está reservada por el sitio: elige otra")
    return v


SlugLibre = Annotated[Slug, AfterValidator(_slug_permitido)]


class _CamposSeo(BaseModel):
    seo_titulo: Texto(70) | None = None
    seo_imagen_url: Url | None = None
    noindex: bool | None = None
    acceso_por_enlace: bool | None = None


class PaginaCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    titulo: Texto(120, 2)
    # Si no se envía, se genera a partir del título.
    slug: SlugLibre | None = None
    descripcion_seo: Texto(300) | None = None
    estado: EstadoPagina = "borrador"
    en_menu: bool = False
    orden_menu: int = Field(default=0, ge=0, le=999)
    plantilla: Plantilla = "en_blanco"


class PaginaUpdate(_CamposSeo):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    titulo: Texto(120, 2) | None = None
    slug: SlugLibre | None = None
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
    estilo: dict | None = None
    visible: bool = True
    # Posición donde insertarla (0 = arriba). Sin valor: al final.
    posicion: int | None = Field(default=None, ge=0, le=500)


class SeccionUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    datos: dict | None = None
    estilo: dict | None = None

    @model_validator(mode="after")
    def _algo(self):
        if self.datos is None and self.estilo is None:
            raise ValueError("Envía datos, estilo o ambos")
        return self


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
    estilo: dict = Field(default_factory=dict)

    @field_validator("estilo", mode="before")
    @classmethod
    def _estilo_nulo(cls, v):
        return v or {}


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
    acceso_por_enlace: bool = False
    seo_titulo: str | None = None
    seo_imagen_url: str | None = None
    noindex: bool = False
    publicada_en: datetime | None = None
    publicar_en: datetime | None = None
    eliminado_en: datetime | None = None
    # Calculados por el repositorio:
    tiene_publicacion: bool = False
    cambios_sin_publicar: bool = False


class PaginaDetalle(PaginaResumen):
    secciones: list[SeccionResponse] = []


class PaginaPublica(BaseModel):
    slug: str
    titulo: str
    descripcion_seo: str | None = None
    seo_titulo: str | None = None
    seo_imagen_url: str | None = None
    noindex: bool = False
    es_inicio: bool
    vista_previa: bool = False
    secciones: list[SeccionResponse]


# ─── Publicación, versiones y acciones masivas ─────────────────────────────


class Publicar(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    nota: Texto(120) | None = None
    # Sin valor: queda "publicada" (o sigue "oculta" si ya lo estaba).
    estado: Literal["publicada", "oculta"] | None = None


class Programar(BaseModel):
    model_config = ConfigDict(extra="forbid")

    publicar_en: datetime
    nota: Texto(120) | None = None


class VersionResumen(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    numero: int
    nota: str | None = None
    creado_en: datetime
    titulo: str = ""
    total_secciones: int = 0
    es_publicada: bool = False
    es_programada: bool = False


class TokenVistaPrevia(BaseModel):
    token: str
    expira_en_minutos: int


AccionMasiva = Literal["publicar", "ocultar", "borrador", "papelera", "restaurar", "eliminar_definitivo"]


class AccionesPaginas(BaseModel):
    model_config = ConfigDict(extra="forbid")

    ids: list[Annotated[int, Field(ge=1)]] = Field(min_length=1, max_length=100)
    accion: AccionMasiva


class ResultadoAcciones(BaseModel):
    aplicadas: list[int]
    omitidas: list[dict]


# ─── Menús (barra «Más» y pie de página) ───────────────────────────────────

# Enlaces fijos del sitio que se pueden poner en los menús: clave -> ruta.
# El frontend tiene sus etiquetas traducidas en components/sitio/enlacesFijos.ts.
ENLACES_FIJOS: dict[str, str] = {
    "inicio": "/",
    "paquetes": "/packages",
    "vuelos": "/vuelos",
    "buscar": "/search",
    "comunidad": "/comunidad",
    "contacto": "/contact",
    "faq": "/faq",
    "como_reservar": "/como-reservar",
    "corporativos": "/corporate",
    "beneficios": "/benefits",
    "info_viaje": "/travel-info",
    "pqr": "/pqr",
}
ClaveEnlaceFijo = Literal[tuple(ENLACES_FIJOS)]
UbicacionMenu = Literal["principal", "pie"]


class ItemMenuPagina(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    tipo: Literal["pagina"]
    id_pagina: int = Field(ge=1)
    etiqueta: Texto(40) = ""


class ItemMenuFijo(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    tipo: Literal["fijo"]
    clave: ClaveEnlaceFijo
    etiqueta: Texto(40) = ""


ItemMenu = Annotated[ItemMenuPagina | ItemMenuFijo, Field(discriminator="tipo")]


class MenusUpdate(BaseModel):
    """null en una ubicación = volver al menú de siempre (sin configurar)."""

    model_config = ConfigDict(extra="forbid")

    principal: list[ItemMenu] | None = Field(default=None, max_length=15)
    pie: list[ItemMenu] | None = Field(default=None, max_length=15)


class EnlaceMenuPublico(BaseModel):
    etiqueta: str
    url: str
    clave: str | None = None


class MenusPublicos(BaseModel):
    principal: list[EnlaceMenuPublico] | None = None
    pie: list[EnlaceMenuPublico] | None = None


# ─── Medios ────────────────────────────────────────────────────────────────


class MedioResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    url: str
    nombre: str
    alt: str
    tipo_mime: str
    tamano_bytes: int
    fecha_creacion: datetime | None = None


class MedioUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    alt: Texto(160)


class EnlaceMenu(BaseModel):
    slug: str
    titulo: str
