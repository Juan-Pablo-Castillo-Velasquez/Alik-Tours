"""Esquemas de la plataforma multi-agencia (/api/plataforma/agencias)."""

import re
from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.schemas.user_schema import _validar_password

_SLUG = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
_DOMINIO = re.compile(r"^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$")
_ETIQUETA_HTML = re.compile(r"<\s*[a-zA-Z!/?]")

# Subdominios que la plataforma usa o podría usar: ninguna agencia los toma.
SLUGS_RESERVADOS = {
    "www",
    "api",
    "app",
    "admin",
    "plataforma",
    "panel",
    "static",
    "uploads",
    "docs",
    "mail",
    "soporte",
    "status",
}


def _sin_html(v: str | None) -> str | None:
    if v is not None and _ETIQUETA_HTML.search(v):
        raise ValueError("No se permite HTML: escribe solo texto")
    return v


class AdminAgenciaCreate(BaseModel):
    """Primer administrador de la agencia nueva."""

    correo_electronico: EmailStr
    password: str
    username: str | None = Field(None, min_length=3, max_length=50)

    @field_validator("password")
    @classmethod
    def password_segura(cls, v: str) -> str:
        return _validar_password(v)

    @field_validator("username")
    @classmethod
    def username_sin_html(cls, v: str | None) -> str | None:
        return _sin_html(v)


class AgenciaCreate(BaseModel):
    slug: str = Field(..., min_length=3, max_length=40)
    nombre: str = Field(..., min_length=2, max_length=120)
    dominio_personalizado: str | None = Field(None, max_length=253)
    plan: str = Field("fundador", min_length=2, max_length=40)
    nombre_contacto: str | None = Field(None, max_length=120)
    email_contacto: EmailStr | None = None
    telefono_contacto: str | None = Field(None, max_length=30)
    pais: str | None = Field(None, max_length=60)
    admin: AdminAgenciaCreate

    @field_validator("slug")
    @classmethod
    def slug_valido(cls, v: str) -> str:
        v = v.strip().lower()
        if not _SLUG.match(v):
            raise ValueError("Usa solo minúsculas, números y guiones (ej. viajes-caribe)")
        if v in SLUGS_RESERVADOS:
            raise ValueError("Ese identificador está reservado por la plataforma")
        return v

    @field_validator("dominio_personalizado")
    @classmethod
    def dominio_valido(cls, v: str | None) -> str | None:
        if v is None or not v.strip():
            return None
        v = v.strip().lower().rstrip(".")
        if not _DOMINIO.match(v):
            raise ValueError("Dominio inválido (ej. reservas.miagencia.com, sin https://)")
        return v

    @field_validator("nombre", "plan", "nombre_contacto", "telefono_contacto", "pais")
    @classmethod
    def textos_sin_html(cls, v: str | None) -> str | None:
        return _sin_html(v.strip() if isinstance(v, str) else v)


class AgenciaSuspender(BaseModel):
    motivo: str | None = Field(None, max_length=300)

    @field_validator("motivo")
    @classmethod
    def motivo_sin_html(cls, v: str | None) -> str | None:
        return _sin_html(v)


class AgenciaResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id_agencia: int
    slug: str
    nombre: str
    estado: str
    dominio_personalizado: str | None = None
    plan: str
    nombre_contacto: str | None = None
    email_contacto: str | None = None
    telefono_contacto: str | None = None
    pais: str | None = None
    motivo_suspension: str | None = None
    creada_en: datetime | None = None


class AgenciaCreada(AgenciaResponse):
    id_usuario_admin: int
