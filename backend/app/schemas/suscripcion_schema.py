"""Esquemas del negocio SaaS (contrato en docs/API-SAAS.md)."""

from __future__ import annotations

import re
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.schemas.agencia_schema import _sin_html
from app.schemas.user_schema import _validar_password

Ciclo = Literal["mensual", "anual"]
_TELEFONO = re.compile(r"^\+[1-9]\d{7,14}$")


def _motivo(v: str) -> str:
    v = (v or "").strip()
    if len(v) < 3:
        raise ValueError("Escribe el motivo (mínimo 3 caracteres)")
    return _sin_html(v)


# ─── Alta pública ─────────────────────────────────────────────────────────


class RegistroAgenciaIn(BaseModel):
    nombre_agencia: str = Field(..., min_length=2, max_length=80)
    slug: str | None = Field(None, max_length=30)
    nombre_admin: str = Field(..., min_length=2, max_length=120)
    correo: EmailStr
    password: str
    telefono: str = Field(..., min_length=7, max_length=20)
    pais: str = Field("Colombia", min_length=2, max_length=60)
    ciudad: str | None = Field(None, max_length=80)
    plan_interes: str | None = Field(None, max_length=30)
    acepta_terminos: bool
    acepta_tratamiento_datos: bool
    terminos_version: str = Field(..., max_length=20)
    tratamiento_datos_version: str = Field(..., max_length=20)
    # Honeypot: campo oculto que una persona deja vacío.
    sitio_web: str | None = Field(None, max_length=200)

    @field_validator("nombre_agencia", "nombre_admin", "pais", "ciudad", "plan_interes")
    @classmethod
    def _textos(cls, v: str | None) -> str | None:
        return _sin_html(v.strip()) if isinstance(v, str) else v

    @field_validator("slug")
    @classmethod
    def _slug(cls, v: str | None) -> str | None:
        v = (v or "").strip().lower()
        return v or None

    @field_validator("password")
    @classmethod
    def _password(cls, v: str) -> str:
        return _validar_password(v)

    @field_validator("telefono")
    @classmethod
    def _telefono(cls, v: str) -> str:
        limpio = re.sub(r"[\s\-().]", "", v)
        if re.fullmatch(r"\d{10}", limpio):
            limpio = "+57" + limpio
        elif limpio.startswith("00"):
            limpio = "+" + limpio[2:]
        if not _TELEFONO.match(limpio):
            raise ValueError("Escribe un celular válido, por ejemplo 3001234567 o +573001234567")
        return limpio

    @field_validator("acepta_terminos", "acepta_tratamiento_datos")
    @classmethod
    def _acepta(cls, v: bool) -> bool:
        if v is not True:
            raise ValueError("Debes aceptar los términos del servicio y el acuerdo de tratamiento de datos")
        return v


class RegistroAgenciaOut(BaseModel):
    mensaje: str
    slug: str
    correo: str
    estado: str
    url_panel: str | None = None


# ─── Agencia ──────────────────────────────────────────────────────────────


class PlanCicloIn(BaseModel):
    plan: str = Field(..., min_length=2, max_length=30)
    ciclo: Ciclo = "mensual"


class CambiarPlanIn(BaseModel):
    plan: str = Field(..., min_length=2, max_length=30)
    ciclo: Ciclo | None = None


class MotivoOpcionalIn(BaseModel):
    motivo: str | None = Field(None, max_length=300)

    @field_validator("motivo")
    @classmethod
    def _m(cls, v: str | None) -> str | None:
        return _sin_html(v.strip()) if v else None


class MotivoIn(BaseModel):
    motivo: str = Field(..., max_length=300)

    @field_validator("motivo")
    @classmethod
    def _m(cls, v: str) -> str:
        return _motivo(v)


class DominioIn(BaseModel):
    dominio: str | None = Field(None, max_length=253)


class PagoSuscripcionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int = Field(validation_alias="id_pago_suscripcion")
    id_agencia: int
    metodo: str
    plan: str
    ciclo: str
    monto_cop: int
    moneda: str
    periodo_desde: datetime | None = None
    periodo_hasta: datetime | None = None
    estado: str
    referencia: str | None = None
    fecha_pago: date | None = None
    tiene_comprobante: bool = False
    stripe_invoice_id: str | None = None
    verificado_en: datetime | None = None
    motivo_rechazo: str | None = None
    creado_en: datetime | None = None

    @classmethod
    def de(cls, pago) -> PagoSuscripcionOut:
        return cls.model_validate(
            {
                "id_pago_suscripcion": pago.id_pago_suscripcion,
                "id_agencia": pago.id_agencia,
                "metodo": pago.metodo,
                "plan": pago.plan.clave if pago.plan else "",
                "ciclo": pago.ciclo,
                "monto_cop": int(pago.monto_cop or 0),
                "moneda": pago.moneda,
                "periodo_desde": pago.periodo_desde,
                "periodo_hasta": pago.periodo_hasta,
                "estado": pago.estado,
                "referencia": pago.referencia,
                "fecha_pago": pago.fecha_pago,
                "tiene_comprobante": bool(pago.comprobante_ref),
                "stripe_invoice_id": pago.stripe_invoice_id,
                "verificado_en": pago.verificado_en,
                "motivo_rechazo": pago.motivo_rechazo,
                "creado_en": pago.creado_en,
            }
        )


# ─── Superadmin ───────────────────────────────────────────────────────────


class CambiarPlanSuperadminIn(MotivoIn):
    plan: str = Field(..., min_length=2, max_length=30)
    ciclo: Ciclo | None = None
    aplicar_ya: bool = False
    forzar: bool = False


class ExtenderPruebaIn(MotivoIn):
    dias: int = Field(..., ge=1, le=30)


class LimitesIn(MotivoIn):
    limites_personalizados: dict | None = None


class PlanUpdateIn(MotivoIn):
    nombre: str | None = Field(None, min_length=2, max_length=60)
    descripcion: str | None = Field(None, max_length=200)
    precio_mensual_cop: int | None = Field(None, ge=0)
    precio_anual_cop: int | None = Field(None, ge=0)
    precio_mensual_usd_ref: int | None = Field(None, ge=0)
    precio_anual_usd_ref: int | None = Field(None, ge=0)
    stripe_price_mensual: str | None = Field(None, max_length=100)
    stripe_price_anual: str | None = Field(None, max_length=100)
    visible: bool | None = None
    activo: bool | None = None
    orden: int | None = None
    limites: dict | None = None

    @field_validator("stripe_price_mensual", "stripe_price_anual")
    @classmethod
    def _price(cls, v: str | None) -> str | None:
        if v and not re.fullmatch(r"price_[A-Za-z0-9]+", v):
            raise ValueError("El identificador de precio de Stripe empieza por price_")
        return v


class DatosPagoManual(BaseModel):
    model_config = ConfigDict(extra="forbid")

    banco: str | None = Field(None, max_length=80)
    tipo_cuenta: str | None = Field(None, max_length=30)
    numero_cuenta: str | None = Field(None, max_length=40)
    titular: str | None = Field(None, max_length=120)
    nit_titular: str | None = Field(None, max_length=30)
    nequi: str | None = Field(None, max_length=20)


class ConfiguracionIn(MotivoIn):
    trm_referencia: int | None = Field(None, ge=1)
    datos_pago_manual: DatosPagoManual | None = None
    dias_gracia: int | None = Field(None, ge=1, le=60)
    dias_prueba: int | None = Field(None, ge=1, le=90)
    dias_suspension_a_cancelacion: int | None = Field(None, ge=1, le=365)
    dias_retencion_post_cancelacion: int | None = Field(None, ge=1, le=3650)
    dias_sin_verificar: int | None = Field(None, ge=1, le=90)
