"""Reglas generales de reserva que el admin puede ajustar sin tocar código.

Anticipación máxima: una agencia no puede confirmar tarifas ni cupos con
años de anticipación (los hoteles y aerolíneas publican precios a pocos
meses). Por eso un cliente solo puede reservar viajes que empiecen dentro
de los próximos N días. El valor vive en Configuración del sistema
(clave `reservas_anticipacion_max_dias`); si no existe o es inválido se
usan 150 días (unos 5 meses). La agencia (staff) puede saltarse el límite
para casos especiales, como grupos o eventos planeados con tiempo.
"""

from datetime import date, timedelta

from sqlalchemy.orm import Session

from app.core.cache import get_cached, set_cached
from app.models.configuracion_model import ConfiguracionSistema

CLAVE_ANTICIPACION = "reservas_anticipacion_max_dias"
ANTICIPACION_POR_DEFECTO = 150
ANTICIPACION_MINIMA = 30
ANTICIPACION_MAXIMA = 730
_CACHE = "reglas:anticipacion_max_dias"


def anticipacion_max_dias(db: Session) -> int:
    cache = get_cached(_CACHE)
    if isinstance(cache, int):
        return cache
    fila = db.query(ConfiguracionSistema).filter(ConfiguracionSistema.clave == CLAVE_ANTICIPACION).first()
    dias = ANTICIPACION_POR_DEFECTO
    if fila and fila.valor:
        try:
            dias = int(str(fila.valor).strip())
        except ValueError:
            dias = ANTICIPACION_POR_DEFECTO
    dias = max(ANTICIPACION_MINIMA, min(ANTICIPACION_MAXIMA, dias))
    set_cached(_CACHE, dias, ttl_seconds=300)
    return dias


def invalidar_cache_reglas() -> None:
    from app.core.cache import delete_pattern

    delete_pattern("reglas:*")


# Vencimiento de reservas pendientes sin pago (decisión del dueño, dic.
# 2026): 48 horas por defecto, editable en Configuración del sistema con la
# clave `reservas_vencimiento_horas` (entre 1 hora y 30 días).
CLAVE_VENCIMIENTO = "reservas_vencimiento_horas"
VENCIMIENTO_POR_DEFECTO = 48
VENCIMIENTO_MINIMO = 1
VENCIMIENTO_MAXIMO = 720
_CACHE_VENCIMIENTO = "reglas:vencimiento_horas"


def horas_vencimiento(db: Session) -> int:
    cache = get_cached(_CACHE_VENCIMIENTO)
    if isinstance(cache, int):
        return cache
    fila = db.query(ConfiguracionSistema).filter(ConfiguracionSistema.clave == CLAVE_VENCIMIENTO).first()
    horas = VENCIMIENTO_POR_DEFECTO
    if fila and fila.valor:
        try:
            horas = int(str(fila.valor).strip())
        except ValueError:
            horas = VENCIMIENTO_POR_DEFECTO
    horas = max(VENCIMIENTO_MINIMO, min(VENCIMIENTO_MAXIMO, horas))
    set_cached(_CACHE_VENCIMIENTO, horas, ttl_seconds=300)
    return horas


def fecha_maxima_inicio(db: Session, hoy: date | None = None) -> date:
    return (hoy or date.today()) + timedelta(days=anticipacion_max_dias(db))


def describir_plazo(dias: int) -> str:
    """150 → "5 meses", 90 → "3 meses", 45 → "45 días"."""
    if dias % 30 == 0:
        meses = dias // 30
        return "1 mes" if meses == 1 else f"{meses} meses"
    return f"{dias} días"


def mensaje_fuera_de_plazo(db: Session) -> str:
    dias = anticipacion_max_dias(db)
    tope = fecha_maxima_inicio(db)
    return (
        f"Por ahora recibimos reservas con hasta {describir_plazo(dias)} de anticipación "
        f"(viajes que empiecen a más tardar el {tope.strftime('%d/%m/%Y')}). "
        "Si quieres planear un viaje para más adelante, escríbenos y un asesor te ayuda."
    )


def fuera_de_plazo(db: Session, fecha_inicio: date | None, *, es_staff: bool) -> bool:
    if es_staff or fecha_inicio is None:
        return False
    return fecha_inicio > fecha_maxima_inicio(db)
