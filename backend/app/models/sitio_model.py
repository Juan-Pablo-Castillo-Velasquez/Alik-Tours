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
    fecha_creacion = Column(TIMESTAMP, server_default=func.now())
    fecha_actualizacion = Column(TIMESTAMP, server_default=func.now(), onupdate=func.now())

    pagina = relationship("Pagina", back_populates="secciones")
