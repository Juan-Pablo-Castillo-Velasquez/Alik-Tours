"""Catálogo de planes: claves de límites validadas y planes base.

- `LimitesPlan`: TODAS las claves de docs/SAAS-PRODUCTO.md §1.4, con tipo
  estricto (un "30" en texto o un true donde va un número se rechazan).
  `null` = ilimitado en las claves numéricas.
- `LimitesPersonalizados`: excepciones por agencia (solo superadmin): las
  mismas claves, todas opcionales, más `precio_especial_mensual_cop`.
- `PLANES_BASE`: los planes que siembra la migración b7d3e9f1a2c4 (copia
  literal en la migración; tests/unit/test_planes_catalogo.py verifica que
  coincidan). Las pruebas los siembran con `sembrar_planes`.
"""

from __future__ import annotations

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StrictBool, StrictInt, create_model
from sqlalchemy.orm import Session

from app.models.suscripcion_model import ConfiguracionPlataforma, Plan

Entero = Annotated[StrictInt, Field(ge=0)]
Soporte = Literal["correo_72h", "correo_chat_24h", "prioritario_4h", "dedicado"]


class LimitesPlan(BaseModel):
    model_config = ConfigDict(extra="forbid")

    max_usuarios: Entero | None
    max_productos: Entero | None
    max_paginas: Entero | None
    max_banners: Entero | None
    almacenamiento_mb: Entero | None
    modulo_vuelos: StrictBool
    modulo_comunidad: StrictBool
    modulo_empresas: StrictBool
    temas_temporada: StrictBool
    roles_personalizados: StrictBool
    modulo_iot: StrictBool
    subdominio: StrictBool
    dominio_propio: StrictBool
    dominios_adicionales: Entero | None
    quitar_marca_plataforma: StrictBool
    pasarela_manual: StrictBool
    pasarela_nequi: StrictBool
    pasarela_paypal: StrictBool
    pasarela_stripe: StrictBool
    facturacion_electronica: StrictBool
    max_documentos_dian_mes: Entero | None
    # Portabilidad de datos: nunca false (decisión de producto).
    exportar_datos: Literal[True]
    retencion_actividad_dias: Entero | None
    acceso_api: StrictBool
    soporte: Soporte


CLAVES_LIMITES = tuple(LimitesPlan.model_fields)
CLAVES_NUMERICAS = (
    "max_usuarios",
    "max_productos",
    "max_paginas",
    "max_banners",
    "almacenamiento_mb",
    "dominios_adicionales",
    "max_documentos_dian_mes",
    "retencion_actividad_dias",
)
CLAVES_FUNCIONES = tuple(
    c for c, campo in LimitesPlan.model_fields.items() if c not in CLAVES_NUMERICAS and c != "soporte"
)

# Mismas claves, todas opcionales (solo se guardan las que se envían).
_LimitesPersonalizadosBase = create_model(
    "_LimitesPersonalizadosBase",
    __config__=ConfigDict(extra="forbid"),
    **{nombre: (campo.annotation | None, None) for nombre, campo in LimitesPlan.model_fields.items()},
)


class LimitesPersonalizados(_LimitesPersonalizadosBase):
    precio_especial_mensual_cop: Entero | None = None


def validar_limites(datos: dict) -> dict:
    """Valida un juego completo de límites y lo devuelve normalizado."""
    return LimitesPlan.model_validate(datos).model_dump()


def validar_limites_personalizados(datos: dict | None) -> dict | None:
    if datos is None:
        return None
    validado = LimitesPersonalizados.model_validate(datos)
    return validado.model_dump(exclude_unset=True)


_BASE = {
    "temas_temporada": True,
    "modulo_iot": False,
    "subdominio": True,
    "pasarela_manual": True,
    "pasarela_nequi": True,
    "pasarela_paypal": True,
    "exportar_datos": True,
}

PLANES_BASE: list[dict] = [
    {
        "clave": "prueba",
        "nombre": "Prueba gratis",
        "descripcion": "14 días con las funciones de Profesional, sin tarjeta",
        "precios": (0, 0, 0, 0),
        "visible": False,
        "orden": 0,
        "limites": {
            **_BASE,
            "max_usuarios": 2,
            "max_productos": 10,
            "max_paginas": 5,
            "max_banners": 3,
            "almacenamiento_mb": 500,
            "modulo_vuelos": True,
            "modulo_comunidad": True,
            "modulo_empresas": True,
            "roles_personalizados": False,
            "dominio_propio": False,
            "dominios_adicionales": 0,
            "quitar_marca_plataforma": False,
            "pasarela_stripe": True,
            "facturacion_electronica": True,
            "max_documentos_dian_mes": 20,
            "retencion_actividad_dias": 30,
            "acceso_api": False,
            "soporte": "correo_72h",
        },
    },
    {
        "clave": "inicial",
        "nombre": "Inicial",
        "descripcion": "Agencia de 1 a 2 personas que quiere vender en línea",
        "precios": (129000, 1290000, 32, 323),
        "visible": True,
        "orden": 1,
        "limites": {
            **_BASE,
            "max_usuarios": 2,
            "max_productos": 30,
            "max_paginas": 5,
            "max_banners": 3,
            "almacenamiento_mb": 1024,
            "modulo_vuelos": False,
            "modulo_comunidad": False,
            "modulo_empresas": False,
            "roles_personalizados": False,
            "dominio_propio": False,
            "dominios_adicionales": 0,
            "quitar_marca_plataforma": False,
            "pasarela_stripe": False,
            "facturacion_electronica": False,
            "max_documentos_dian_mes": 0,
            "retencion_actividad_dias": 30,
            "acceso_api": False,
            "soporte": "correo_72h",
        },
    },
    {
        "clave": "profesional",
        "nombre": "Profesional",
        "descripcion": "Agencia establecida con asesores y dominio propio",
        "precios": (299000, 2990000, 75, 748),
        "visible": True,
        "orden": 2,
        "limites": {
            **_BASE,
            "max_usuarios": 8,
            "max_productos": 200,
            "max_paginas": 20,
            "max_banners": 15,
            "almacenamiento_mb": 5120,
            "modulo_vuelos": True,
            "modulo_comunidad": True,
            "modulo_empresas": True,
            "roles_personalizados": True,
            "dominio_propio": True,
            "dominios_adicionales": 0,
            "quitar_marca_plataforma": True,
            "pasarela_stripe": True,
            "facturacion_electronica": True,
            "max_documentos_dian_mes": 300,
            "retencion_actividad_dias": 180,
            "acceso_api": False,
            "soporte": "correo_chat_24h",
        },
    },
    {
        "clave": "empresarial",
        "nombre": "Empresarial",
        "descripcion": "Mayoristas u operadores con equipo grande y alto volumen DIAN",
        "precios": (699000, 6990000, 175, 1748),
        "visible": True,
        "orden": 3,
        "limites": {
            **_BASE,
            "max_usuarios": 30,
            "max_productos": None,
            "max_paginas": None,
            "max_banners": None,
            "almacenamiento_mb": 20480,
            "modulo_vuelos": True,
            "modulo_comunidad": True,
            "modulo_empresas": True,
            "roles_personalizados": True,
            "dominio_propio": True,
            "dominios_adicionales": 2,
            "quitar_marca_plataforma": True,
            "pasarela_stripe": True,
            "facturacion_electronica": True,
            "max_documentos_dian_mes": 3000,
            "retencion_actividad_dias": 730,
            "acceso_api": True,
            "soporte": "prioritario_4h",
        },
    },
    {
        "clave": "fundador",
        "nombre": "Fundador",
        "descripcion": "Plan interno de la agencia fundadora (Alik Tours): sin límites",
        "precios": (0, 0, 0, 0),
        "visible": False,
        "orden": 99,
        "limites": {
            **_BASE,
            "max_usuarios": None,
            "max_productos": None,
            "max_paginas": None,
            "max_banners": None,
            "almacenamiento_mb": None,
            "modulo_vuelos": True,
            "modulo_comunidad": True,
            "modulo_empresas": True,
            "roles_personalizados": True,
            "modulo_iot": True,
            "dominio_propio": True,
            "dominios_adicionales": None,
            "quitar_marca_plataforma": True,
            "pasarela_stripe": True,
            "facturacion_electronica": True,
            "max_documentos_dian_mes": None,
            "retencion_actividad_dias": None,
            "acceso_api": True,
            "soporte": "dedicado",
        },
    },
]

PLAN_PRUEBA = "prueba"
PLAN_FUNDADOR = "fundador"


def sembrar_planes(db: Session) -> None:
    """Crea los planes base que falten (pruebas y bases sin migrar) y la
    fila de configuración. La migración ya lo hace en producción."""
    existentes = {clave for (clave,) in db.query(Plan.clave).all()}
    for p in PLANES_BASE:
        if p["clave"] in existentes:
            continue
        mensual, anual, usd_m, usd_a = p["precios"]
        db.add(
            Plan(
                clave=p["clave"],
                nombre=p["nombre"],
                descripcion=p["descripcion"],
                precio_mensual_cop=mensual,
                precio_anual_cop=anual,
                precio_mensual_usd_ref=usd_m,
                precio_anual_usd_ref=usd_a,
                limites=validar_limites(p["limites"]),
                visible=p["visible"],
                activo=True,
                orden=p["orden"],
            )
        )
    configuracion(db)
    db.flush()


def plan_por_clave(db: Session, clave: str) -> Plan | None:
    return db.query(Plan).filter(Plan.clave == clave).first()


def configuracion(db: Session) -> ConfiguracionPlataforma:
    cfg = db.get(ConfiguracionPlataforma, 1)
    if cfg is None:
        cfg = ConfiguracionPlataforma(id=1, datos_pago_manual={})
        db.add(cfg)
        db.flush()
    return cfg
