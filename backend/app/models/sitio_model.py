"""Constructor de sitio (fase 1 del SaaS, ver docs/PLAN-SAAS.md).

Tres tablas que permiten al administrador cambiar la cara pública del sitio
sin tocar código:

- `sitio_config`: identidad de la agencia (nombre comercial, logo, datos de
  contacto, redes). Una sola fila mientras el sitio sea de una agencia.
- `paginas`: páginas del sitio. La de inicio (`es_inicio=True`) se crea en
  la migración con los bloques actuales del home y no se puede borrar.
- `secciones`: bloques ordenados de cada página. `datos` es JSON validado
  por tipo en app/schemas/sitio_schema.py: nunca se guarda HTML.

Las tres son por agencia (`id_agencia`, ver app/models/agencia_model.py):
cada agencia tiene su identidad, sus páginas y sus secciones.

Constructor avanzado (rama saas/constructor-pro):

- `secciones` es SIEMPRE el borrador. Lo que ve el público sale de una
  `pagina_versiones` (foto JSON de la página al pulsar "Publicar"): editar
  no cambia lo publicado hasta volver a publicar.
- `pagina_versiones` guarda el historial (últimas N publicaciones) y la
  versión programada, si la hay.
- `pagina_redirecciones`: slugs viejos que siguen llevando a la página
  (únicos por agencia).
- `sitio_menus`: menú «Más» de la barra y enlaces del pie, configurables.
- `medios`: biblioteca de imágenes subidas para las secciones.
Las cuatro tablas nuevas también son por agencia (mixin DeAgencia).
"""

from sqlalchemy import (
    JSON,
    TIMESTAMP,
    Boolean,
    CheckConstraint,
    Column,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.core.database import Base
from app.models.agencia_model import DeAgencia

ESTADOS_PAGINA = ("borrador", "publicada", "oculta")


class SitioConfig(DeAgencia, Base):
    __tablename__ = "sitio_config"

    id = Column(Integer, primary_key=True, index=True)
    nombre_comercial = Column(String(80), nullable=False)
    razon_social = Column(String(150), nullable=True)
    nit = Column(String(20), nullable=True)
    eslogan = Column(String(120), nullable=True)
    logo_url = Column(String(500), nullable=True)
    favicon_url = Column(String(500), nullable=True)
    email_contacto = Column(String(150), nullable=True)
    telefono = Column(String(30), nullable=True)
    whatsapp = Column(String(30), nullable=True)
    direccion = Column(String(200), nullable=True)
    ciudad = Column(String(80), nullable=True)
    rnt = Column(String(20), nullable=True)
    instagram_url = Column(String(500), nullable=True)
    facebook_url = Column(String(500), nullable=True)
    tiktok_url = Column(String(500), nullable=True)
    youtube_url = Column(String(500), nullable=True)
    # Módulo "Mi agencia" (rama saas/mi-agencia): marca, estilo y contacto.
    descripcion = Column(String(300), nullable=True)
    logo_oscuro_url = Column(String(500), nullable=True)
    color_primario = Column(String(7), nullable=True)
    color_secundario = Column(String(7), nullable=True)
    tipografia = Column(String(20), nullable=True)
    esquinas = Column(String(20), nullable=True)
    horario = Column(String(200), nullable=True)
    mapa_url = Column(String(2100), nullable=True)
    representante_legal = Column(String(120), nullable=True)
    fecha_creacion = Column(TIMESTAMP, server_default=func.now())
    fecha_actualizacion = Column(TIMESTAMP, server_default=func.now(), onupdate=func.now())


class Pagina(DeAgencia, Base):
    __tablename__ = "paginas"
    __table_args__ = (
        CheckConstraint("estado IN ('borrador', 'publicada', 'oculta')", name="ck_paginas_estado"),
        # El slug es único dentro de cada agencia (cada una tiene su /contacto).
        UniqueConstraint("id_agencia", "slug", name="uq_paginas_agencia_slug"),
    )

    id = Column(Integer, primary_key=True, index=True)
    slug = Column(String(80), nullable=False, index=True)
    titulo = Column(String(120), nullable=False)
    descripcion_seo = Column(String(300), nullable=True)
    estado = Column(String(20), nullable=False, default="borrador", server_default="borrador")
    en_menu = Column(Boolean, nullable=False, default=False, server_default="false")
    orden_menu = Column(Integer, nullable=False, default=0, server_default="0")
    es_inicio = Column(Boolean, nullable=False, default=False, server_default="false")
    # Una página "oculta" no sale en menús ni sitemap; con esto activo se
    # puede abrir por enlace directo (sin esto, responde 404 como siempre).
    acceso_por_enlace = Column(Boolean, nullable=False, default=False, server_default="false")
    seo_titulo = Column(String(70), nullable=True)
    seo_imagen_url = Column(String(500), nullable=True)
    noindex = Column(Boolean, nullable=False, default=False, server_default="false")
    # Versión que ve el público (sin FK para no crear un ciclo con
    # pagina_versiones; el repositorio la mantiene coherente).
    id_version_publicada = Column(Integer, nullable=True)
    publicada_en = Column(TIMESTAMP, nullable=True)
    # Publicación programada: la versión ya está congelada y se activa
    # cuando llega `publicar_en` (UTC sin zona).
    id_version_programada = Column(Integer, nullable=True)
    publicar_en = Column(TIMESTAMP, nullable=True, index=True)
    # Papelera: con fecha, la página no existe para el público.
    eliminado_en = Column(TIMESTAMP, nullable=True, index=True)
    fecha_creacion = Column(TIMESTAMP, server_default=func.now())
    fecha_actualizacion = Column(TIMESTAMP, server_default=func.now(), onupdate=func.now())

    secciones = relationship(
        "Seccion",
        back_populates="pagina",
        order_by="Seccion.orden",
        cascade="all, delete-orphan",
    )


class Seccion(DeAgencia, Base):
    __tablename__ = "secciones"
    __table_args__ = (Index("ix_secciones_pagina_orden", "id_pagina", "orden"),)

    id = Column(Integer, primary_key=True, index=True)
    id_pagina = Column(Integer, ForeignKey("paginas.id", ondelete="CASCADE"), nullable=False)
    tipo = Column(String(40), nullable=False)
    orden = Column(Integer, nullable=False, default=0)
    visible = Column(Boolean, nullable=False, default=True, server_default="true")
    datos = Column(JSON, nullable=False, default=dict)
    # Diseño de la sección (fondo, espaciado, ancho...): lista blanca
    # validada en app/schemas/sitio_schema.py, nunca CSS libre.
    estilo = Column(JSON, nullable=False, default=dict)
    fecha_creacion = Column(TIMESTAMP, server_default=func.now())
    fecha_actualizacion = Column(TIMESTAMP, server_default=func.now(), onupdate=func.now())

    pagina = relationship("Pagina", back_populates="secciones")


class PaginaVersion(DeAgencia, Base):
    __tablename__ = "pagina_versiones"
    __table_args__ = (Index("ix_pagina_versiones_pagina_numero", "id_pagina", "numero"),)

    id = Column(Integer, primary_key=True, index=True)
    id_pagina = Column(Integer, ForeignKey("paginas.id", ondelete="CASCADE"), nullable=False)
    numero = Column(Integer, nullable=False)
    # {titulo, descripcion_seo, seo_titulo, seo_imagen_url, noindex,
    #  secciones: [{id, tipo, orden, visible, datos, estilo}]}
    contenido = Column(JSON, nullable=False)
    nota = Column(String(120), nullable=True)
    id_usuario = Column(Integer, nullable=True)
    creado_en = Column(TIMESTAMP, nullable=False)


class PaginaRedireccion(DeAgencia, Base):
    __tablename__ = "pagina_redirecciones"
    __table_args__ = (UniqueConstraint("id_agencia", "slug_antiguo", name="uq_pagina_redirecciones_agencia_slug"),)

    id = Column(Integer, primary_key=True, index=True)
    slug_antiguo = Column(String(80), nullable=False, index=True)
    id_pagina = Column(Integer, ForeignKey("paginas.id", ondelete="CASCADE"), nullable=False, index=True)
    creado_en = Column(TIMESTAMP, server_default=func.now())


class SitioMenu(DeAgencia, Base):
    __tablename__ = "sitio_menus"
    __table_args__ = (
        CheckConstraint("ubicacion IN ('principal', 'pie')", name="ck_sitio_menus_ubicacion"),
        UniqueConstraint("id_agencia", "ubicacion", name="uq_sitio_menus_agencia_ubicacion"),
    )

    id = Column(Integer, primary_key=True, index=True)
    ubicacion = Column(String(20), nullable=False)
    # [{tipo: "pagina", id_pagina, etiqueta} | {tipo: "fijo", clave, etiqueta}]
    items = Column(JSON, nullable=False, default=list)
    fecha_actualizacion = Column(TIMESTAMP, server_default=func.now(), onupdate=func.now())


class Medio(DeAgencia, Base):
    __tablename__ = "medios"

    id = Column(Integer, primary_key=True, index=True)
    url = Column(String(500), nullable=False)
    nombre = Column(String(160), nullable=False)
    alt = Column(String(160), nullable=False, default="", server_default="")
    tipo_mime = Column(String(40), nullable=False)
    tamano_bytes = Column(Integer, nullable=False)
    id_usuario = Column(Integer, nullable=True)
    fecha_creacion = Column(TIMESTAMP, server_default=func.now())
