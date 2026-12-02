"""Esquemas del centro de facturación electrónica."""

import re
from datetime import date

from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator

from app.schemas.validadores import FechaValida
from app.services.facturacion.nit import calcular_dv, limpiar_nit

CONCEPTOS_IVA = ("hotel", "paquete", "vuelo", "servicio", "comision")
_RESPONSABILIDAD = re.compile(r"^[A-Z]-\d{1,2}(-[A-Z]{2})?$")
_PREFIJO = re.compile(r"^[A-Za-z0-9]{0,4}$")


def _sumar_anios(d: date, anios: int) -> date:
    try:
        return d.replace(year=d.year + anios)
    except ValueError:  # 29 de febrero
        return d.replace(year=d.year + anios, day=28)


class ConfigFacturacionIn(BaseModel):
    razon_social: str | None = Field(None, max_length=200)
    nombre_comercial: str | None = Field(None, max_length=200)
    nit: str | None = Field(None, max_length=15)
    dv: str | None = Field(None, max_length=1)
    tipo_persona: str | None = Field(None, pattern="^(natural|juridica)$")
    regimen_iva: str | None = Field(None, pattern="^(responsable_iva|no_responsable_iva)$")
    responsabilidades_fiscales: list[str] = Field(default_factory=list, max_length=15)
    ciiu: str | None = Field(None, pattern=r"^\d{4}$")
    direccion: str | None = Field(None, max_length=200)
    municipio: str | None = Field(None, max_length=100)
    departamento: str | None = Field(None, max_length=100)
    codigo_municipio: str | None = Field(None, pattern=r"^\d{5}$")
    telefono: str | None = Field(None, max_length=30)
    correo_facturacion: EmailStr | None = None

    resolucion_numero: str | None = Field(None, pattern=r"^\d{1,30}$")
    resolucion_fecha: FechaValida | None = None
    prefijo: str | None = Field(None, max_length=4)
    rango_desde: int | None = Field(None, ge=1, le=2_000_000_000)
    rango_hasta: int | None = Field(None, ge=1, le=2_000_000_000)
    vigencia_desde: FechaValida | None = None
    vigencia_hasta: FechaValida | None = None
    siguiente_consecutivo: int | None = Field(None, ge=1)
    prefijo_nota_credito: str = Field("NC", pattern=r"^[A-Za-z0-9]{1,6}$")
    prefijo_nota_debito: str = Field("ND", pattern=r"^[A-Za-z0-9]{1,6}$")

    ambiente: str = Field("pruebas", pattern="^(pruebas|produccion)$")
    proveedor: str = Field("simulado", max_length=30)
    iva_default: float = Field(19, ge=0, le=100)
    iva_por_concepto: dict[str, float] = Field(default_factory=dict)
    modelo_ingreso: str = Field("venta_directa", pattern="^(venta_directa|intermediacion)$")
    porcentaje_comision: float = Field(10, ge=0, le=100)

    @field_validator(
        "razon_social",
        "nombre_comercial",
        "direccion",
        "municipio",
        "departamento",
        "telefono",
        "resolucion_numero",
        "ciiu",
        "codigo_municipio",
        mode="before",
    )
    @classmethod
    def _vacio_a_none(cls, v):
        if isinstance(v, str):
            v = v.strip()
            return v or None
        return v

    @field_validator("correo_facturacion", mode="before")
    @classmethod
    def _correo_vacio(cls, v):
        return None if isinstance(v, str) and not v.strip() else v

    @field_validator("nit", mode="before")
    @classmethod
    def _nit(cls, v):
        if v is None or (isinstance(v, str) and not v.strip()):
            return None
        limpio = limpiar_nit(str(v))
        if not 5 <= len(limpio) <= 15:
            raise ValueError("El NIT debe tener entre 5 y 15 dígitos, sin el dígito de verificación")
        return limpio

    @field_validator("prefijo", mode="before")
    @classmethod
    def _prefijo(cls, v):
        if v is None:
            return None
        v = str(v).strip().upper()
        if not _PREFIJO.match(v):
            raise ValueError("El prefijo tiene hasta 4 caracteres alfanuméricos")
        return v

    @field_validator("responsabilidades_fiscales")
    @classmethod
    def _responsabilidades(cls, v: list[str]):
        limpias = []
        for r in v:
            r = r.strip().upper()
            if not _RESPONSABILIDAD.match(r):
                raise ValueError(f"Código de responsabilidad fiscal no válido: {r} (ej. O-13, O-47, R-99-PN)")
            if r not in limpias:
                limpias.append(r)
        return limpias

    @field_validator("iva_por_concepto")
    @classmethod
    def _iva_conceptos(cls, v: dict[str, float]):
        for clave, tarifa in v.items():
            if clave not in CONCEPTOS_IVA:
                raise ValueError(f"Concepto de IVA desconocido: {clave}")
            if not 0 <= tarifa <= 100:
                raise ValueError("La tarifa de IVA debe estar entre 0 y 100")
        return v

    @model_validator(mode="after")
    def _coherencia(self):
        if self.nit and self.dv not in (None, "") and (not self.dv.isdigit() or calcular_dv(self.nit) != int(self.dv)):
            raise ValueError(f"El dígito de verificación no corresponde al NIT (debería ser {calcular_dv(self.nit)})")
        if self.rango_desde and self.rango_hasta and self.rango_hasta < self.rango_desde:
            raise ValueError("El rango «hasta» debe ser mayor o igual que el rango «desde»")
        if self.vigencia_desde and self.vigencia_hasta:
            if self.vigencia_hasta <= self.vigencia_desde:
                raise ValueError("La vigencia «hasta» debe ser posterior a la vigencia «desde»")
            if self.vigencia_hasta > _sumar_anios(self.vigencia_desde, 2):
                raise ValueError("La vigencia de una autorización de numeración es de máximo dos años")
        if self.resolucion_fecha and self.vigencia_hasta and self.resolucion_fecha > self.vigencia_hasta:
            raise ValueError("La fecha de la resolución no puede ser posterior al fin de su vigencia")
        if (
            self.siguiente_consecutivo is not None
            and self.rango_desde
            and self.rango_hasta
            and not self.rango_desde <= self.siguiente_consecutivo <= self.rango_hasta + 1
        ):
            raise ValueError("El próximo consecutivo debe estar dentro del rango autorizado")
        if self.proveedor == "simulado" and self.ambiente == "produccion":
            raise ValueError("El proveedor simulado solo funciona en ambiente de pruebas")
        return self


class AdquirenteIn(BaseModel):
    tipo_documento: str = Field("CC", pattern="^(CC|CE|NIT|PA|TI|PEP|PPT|DIE)$")
    numero_documento: str = Field(..., min_length=3, max_length=20, pattern=r"^[A-Za-z0-9\-]+$")
    dv: str | None = Field(None, max_length=1)
    nombre: str = Field(..., min_length=2, max_length=200)
    correo: EmailStr | None = None
    direccion: str | None = Field(None, max_length=200)
    ciudad: str | None = Field(None, max_length=100)
    departamento: str | None = Field(None, max_length=100)
    pais: str | None = Field(None, max_length=60)

    @model_validator(mode="after")
    def _dv(self):
        if self.tipo_documento == "NIT" and (
            not self.dv or not self.dv.isdigit() or calcular_dv(self.numero_documento) != int(self.dv)
        ):
            raise ValueError("El dígito de verificación del NIT del adquirente no es correcto")
        return self


class EmitirIn(BaseModel):
    id_pago: int | None = Field(None, ge=1)
    id_reserva: int | None = Field(None, ge=1)
    adquirente: AdquirenteIn | None = None

    @model_validator(mode="after")
    def _uno(self):
        if not self.id_pago and not self.id_reserva:
            raise ValueError("Indica el pago o la reserva a facturar")
        return self


class NotaCreditoIn(BaseModel):
    motivo: str = Field(..., min_length=5, max_length=500)
