"""Verificación central de los límites del plan (docs/SAAS-PRODUCTO.md §1.4).

Uso en las rutas de creación:

    limites.exigir_limite(db, "max_productos")       # 403 limite_plan
    limites.exigir_funcion(db, "dominio_propio")     # 403 modulo_no_incluido
    if limites.tiene_funcion(db, "pasarela_stripe"): ...
    router = APIRouter(..., dependencies=[Depends(limites.requiere_modulo("modulo_vuelos"))])

Reglas:
- Límite efectivo = suscripciones.limites_personalizados[clave] ?? planes.limites[clave].
- La agencia 1 (fundador) y una agencia sin suscripción nunca se limitan.
- `None` = ilimitado. Nada se borra al bajar de plan: solo se bloquea crear.
- Los conteos filtran explícitamente por la agencia (no dependen del
  contexto), así la consola del superadmin puede pedir el uso de cualquiera.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime

from fastapi import Depends
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.core import reloj
from app.core.agencia import TODAS_LAS_AGENCIAS, id_agencia_sql
from app.core.database import get_db
from app.core.errores_negocio import ErrorNegocio
from app.models.agencia_model import AGENCIA_POR_DEFECTO, ROL_PLATAFORMA
from app.models.auth_model import Rol, UsuarioRol
from app.models.banner_model import Banner
from app.models.facturacion_model import FacturaElectronica
from app.models.hotel_model import Hotel
from app.models.reserva_model import Paquete
from app.models.sitio_model import Pagina
from app.models.suscripcion_model import Plan, Suscripcion
from app.models.user_model import Usuario
from app.models.vuelo_model import OfertaVuelo

# Nombre visible de cada clave contable (para "Tu plan X permite N <nombre>").
NOMBRES_CONTEO = {
    "max_usuarios": "usuarios de panel",
    "max_productos": "productos",
    "max_paginas": "páginas",
    "max_banners": "banners activos",
    "max_documentos_dian_mes": "documentos DIAN al mes",
}
NOMBRES_FUNCION = {
    "modulo_vuelos": "el módulo de Vuelos",
    "modulo_comunidad": "Comunidad y videos",
    "modulo_empresas": "Empresas y contactos",
    "modulo_iot": "Telemetría IoT",
    "roles_personalizados": "roles personalizados",
    "dominio_propio": "dominio propio",
    "pasarela_stripe": "el pago con tarjeta (Stripe)",
    "facturacion_electronica": "la facturación electrónica",
    "quitar_marca_plataforma": "quitar la marca de la plataforma",
    "temas_temporada": "temas de temporada",
    "acceso_api": "el acceso por API",
}
ROLES_NO_PANEL = ("cliente", ROL_PLATAFORMA)


@dataclass
class EstadoPlan:
    id_agencia: int
    suscripcion: Suscripcion | None
    plan: Plan | None
    # None = sin límites (fundador o agencia sin suscripción).
    limites: dict | None = field(default=None)

    @property
    def sin_limites(self) -> bool:
        return self.limites is None

    @property
    def nombre_plan(self) -> str:
        return self.plan.nombre if self.plan else "actual"

    @property
    def clave_plan(self) -> str | None:
        return self.plan.clave if self.plan else None


def suscripcion_de(db: Session, id_agencia: int) -> Suscripcion | None:
    return (
        db.query(Suscripcion)
        .execution_options(**TODAS_LAS_AGENCIAS)
        .filter(Suscripcion.id_agencia == id_agencia)
        .first()
    )


def limites_efectivos(plan: Plan | None, personalizados: dict | None) -> dict:
    base = dict(plan.limites or {}) if plan else {}
    # Una clave presente en los personalizados (incluso con null = ilimitado)
    # reemplaza la del plan; el precio especial no es un límite.
    base.update({k: v for k, v in (personalizados or {}).items() if k != "precio_especial_mensual_cop"})
    return base


def estado_plan(db: Session, id_agencia: int | None = None) -> EstadoPlan:
    id_agencia = id_agencia_sql() if id_agencia is None else id_agencia
    sus = suscripcion_de(db, id_agencia)
    if sus is None:
        return EstadoPlan(id_agencia, None, None, None)
    plan = sus.plan
    if id_agencia == AGENCIA_POR_DEFECTO or (plan is not None and plan.clave == "fundador"):
        return EstadoPlan(id_agencia, sus, plan, None)
    return EstadoPlan(id_agencia, sus, plan, limites_efectivos(plan, sus.limites_personalizados))


# ─── Conteo de uso ────────────────────────────────────────────────────────


def _q(db: Session, *columnas):
    return db.query(*columnas).execution_options(**TODAS_LAS_AGENCIAS)


def _contar_usuarios(db: Session, id_agencia: int) -> int:
    con_rol_de_panel = (
        _q(db, UsuarioRol.id_usuario)
        .join(Rol, Rol.id_rol == UsuarioRol.id_rol)
        .filter(Rol.nombre_rol.notin_(ROLES_NO_PANEL))
    )
    return (
        _q(db, func.count(Usuario.id_usuario))
        .filter(
            Usuario.id_agencia == id_agencia,
            or_(Usuario.activo.is_(None), Usuario.activo.is_(True)),
            Usuario.id_usuario.in_(con_rol_de_panel.scalar_subquery()),
        )
        .scalar()
        or 0
    )


def _contar_productos(db: Session, id_agencia: int) -> int:
    return sum(
        _q(db, func.count()).select_from(modelo).filter(modelo.id_agencia == id_agencia).scalar() or 0
        for modelo in (Hotel, Paquete, OfertaVuelo)
    )


def _contar_paginas(db: Session, id_agencia: int) -> int:
    return _q(db, func.count(Pagina.id)).filter(Pagina.id_agencia == id_agencia).scalar() or 0


def _contar_banners(db: Session, id_agencia: int) -> int:
    return (
        _q(db, func.count(Banner.id_banner)).filter(Banner.id_agencia == id_agencia, Banner.activo.is_(True)).scalar()
        or 0
    )


def inicio_de_mes(momento: datetime | None = None) -> datetime:
    momento = momento or reloj.ahora()
    return momento.replace(day=1, hour=0, minute=0, second=0, microsecond=0)


def _contar_documentos_mes(db: Session, id_agencia: int) -> int:
    return (
        _q(db, func.count(FacturaElectronica.id_factura))
        .filter(FacturaElectronica.id_agencia == id_agencia, FacturaElectronica.fecha_creacion >= inicio_de_mes())
        .scalar()
        or 0
    )


CONTADORES = {
    "max_usuarios": _contar_usuarios,
    "max_productos": _contar_productos,
    "max_paginas": _contar_paginas,
    "max_banners": _contar_banners,
    "max_documentos_dian_mes": _contar_documentos_mes,
}


def uso(db: Session, clave: str, id_agencia: int | None = None) -> int | None:
    id_agencia = id_agencia_sql() if id_agencia is None else id_agencia
    contador = CONTADORES.get(clave)
    return contador(db, id_agencia) if contador else None


def resumen_uso(db: Session, id_agencia: int, limites: dict | None) -> dict:
    """{clave: {"uso": n, "limite": m}} para las claves contables (más el
    almacenamiento, que aún no se mide: uso null)."""
    salida = {clave: {"uso": uso(db, clave, id_agencia), "limite": (limites or {}).get(clave)} for clave in CONTADORES}
    salida["almacenamiento_mb"] = {"uso": None, "limite": (limites or {}).get("almacenamiento_mb")}
    return salida


# ─── Verificaciones ───────────────────────────────────────────────────────


def mensaje_limite(nombre_plan: str, clave: str, limite: int) -> str:
    nombre = NOMBRES_CONTEO.get(clave, clave)
    return f"Tu plan {nombre_plan} permite {limite} {nombre}. Mejora tu plan para agregar más."


def exigir_limite(db: Session, clave: str, incremento: int = 1, id_agencia: int | None = None) -> None:
    """Lanza 403 `limite_plan` si sumar `incremento` superaría el límite."""
    estado = estado_plan(db, id_agencia)
    if estado.sin_limites:
        return
    limite = estado.limites.get(clave)
    if limite is None:
        return
    actual = uso(db, clave, estado.id_agencia) or 0
    if actual + incremento > limite:
        raise ErrorNegocio(
            403,
            "limite_plan",
            mensaje_limite(estado.nombre_plan, clave, limite),
            clave=clave,
            limite=limite,
            uso=actual,
            plan=estado.clave_plan,
        )


def tiene_funcion(db: Session, clave: str, id_agencia: int | None = None) -> bool:
    estado = estado_plan(db, id_agencia)
    if estado.sin_limites:
        return True
    return bool(estado.limites.get(clave))


def exigir_funcion(db: Session, clave: str, id_agencia: int | None = None) -> None:
    estado = estado_plan(db, id_agencia)
    if estado.sin_limites or estado.limites.get(clave):
        return
    raise ErrorNegocio(
        403,
        "modulo_no_incluido",
        f"Tu plan {estado.nombre_plan} no incluye {NOMBRES_FUNCION.get(clave, clave)}. Mejora tu plan para usarlo.",
        clave=clave,
        plan=estado.clave_plan,
    )


def requiere_modulo(clave: str):
    """Dependencia para un router entero (p. ej. todo /api/vuelos)."""

    def _dep(db: Session = Depends(get_db)) -> None:
        exigir_funcion(db, clave)

    _dep.__name__ = f"requiere_{clave}"
    return _dep


def exigir_verificada(db: Session, id_agencia: int | None = None) -> None:
    """Una agencia recién registrada que no ha verificado el correo no puede
    invitar usuarios ni conectar un dominio (docs/SAAS-PRODUCTO.md §3.3)."""
    estado = estado_plan(db, id_agencia)
    if estado.suscripcion is not None and estado.suscripcion.estado == "pendiente_verificacion":
        raise ErrorNegocio(
            403,
            "verificacion_pendiente",
            "Verifica tu correo para continuar: te enviamos un enlace y un código al registrarte.",
        )


def excesos_para(db: Session, id_agencia: int, limites_destino: dict) -> list[dict]:
    """Recursos que ya superan los límites de un plan destino (bajada)."""
    excesos = []
    for clave in ("max_usuarios", "max_productos", "max_paginas", "max_banners"):
        limite = limites_destino.get(clave)
        if limite is None:
            continue
        actual = uso(db, clave, id_agencia) or 0
        if actual > limite:
            excesos.append({"clave": clave, "uso": actual, "limite": limite})
    return excesos


def mensaje_excesos(nombre_plan: str, excesos: list[dict]) -> str:
    partes = [f"Tienes {e['uso']} {NOMBRES_CONTEO.get(e['clave'], e['clave'])}" for e in excesos]
    limites_txt = ", ".join(f"{e['limite']} {NOMBRES_CONTEO.get(e['clave'], e['clave'])}" for e in excesos)
    return f"{'; '.join(partes)}; {nombre_plan} permite {limites_txt}."
