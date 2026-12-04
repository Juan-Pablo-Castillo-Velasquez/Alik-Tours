"""Tablero del superadmin (docs/SAAS-PRODUCTO.md §4.1)."""

from __future__ import annotations

from datetime import timedelta

from sqlalchemy.orm import Session

from app.core import reloj
from app.core.agencia import TODAS_LAS_AGENCIAS
from app.models.agencia_model import AGENCIA_POR_DEFECTO, Agencia
from app.models.suscripcion_model import ESTADOS_SUSCRIPCION, AuditoriaPlataforma, PagoSuscripcion, Suscripcion
from app.services.planes_catalogo import PLAN_FUNDADOR, configuracion
from app.services.suscripciones import dias_hasta, sumar_meses


def _todas(db: Session, *cols):
    return db.query(*cols).execution_options(**TODAS_LAS_AGENCIAS)


def mrr_de(sus: Suscripcion) -> int:
    """Aporte mensual en COP de una suscripción activa o vencida."""
    plan = sus.plan
    if plan is None or plan.clave == PLAN_FUNDADOR or sus.id_agencia == AGENCIA_POR_DEFECTO:
        return 0
    especial = (sus.limites_personalizados or {}).get("precio_especial_mensual_cop")
    if especial is not None:
        return int(especial)
    if sus.ciclo == "anual":
        return round(int(plan.precio_anual_cop) / 12)
    return int(plan.precio_mensual_cop)


def metricas(db: Session, dias_por_vencer: int = 7) -> dict:
    ahora = reloj.ahora()
    subs = _todas(db, Suscripcion).all()
    agencias = {a.id_agencia: a for a in _todas(db, Agencia).all()}

    por_estado = dict.fromkeys(ESTADOS_SUSCRIPCION, 0)
    for s in subs:
        por_estado[s.estado] = por_estado.get(s.estado, 0) + 1

    mrr = sum(mrr_de(s) for s in subs if s.estado in ("activa", "vencida"))
    trm = configuracion(db).trm_referencia or 1

    def _ag(s):
        a = agencias.get(s.id_agencia)
        return {"id_agencia": s.id_agencia, "slug": a.slug if a else None, "nombre": a.nombre if a else None}

    por_vencer = [
        {**_ag(s), "prueba_fin": s.prueba_fin, "dias_restantes": dias_hasta(s.prueba_fin, ahora)}
        for s in subs
        if s.estado == "prueba" and s.prueba_fin and s.prueba_fin <= ahora + timedelta(days=dias_por_vencer)
    ]
    en_gracia = [{**_ag(s), "gracia_hasta": s.gracia_hasta} for s in subs if s.estado == "vencida"]

    pendientes = _todas(db, PagoSuscripcion).filter(PagoSuscripcion.estado == "pendiente_verificacion").all()
    mas_antiguo = min((p.creado_en for p in pendientes if p.creado_en), default=None)

    # Altas de los últimos 12 meses (por mes calendario).
    desde = sumar_meses(ahora.replace(day=1, hour=0, minute=0, second=0, microsecond=0), -11)
    conteo: dict[str, int] = {}
    for a in agencias.values():
        if a.creada_en and a.creada_en >= desde:
            clave = a.creada_en.strftime("%Y-%m")
            conteo[clave] = conteo.get(clave, 0) + 1
    altas = []
    mes = desde
    for _ in range(12):
        clave = mes.strftime("%Y-%m")
        altas.append({"mes": clave, "altas": conteo.get(clave, 0)})
        mes = sumar_meses(mes, 1)

    # Conversión: pruebas que terminaron (salieron de "prueba") en 30 días.
    hace_30 = ahora - timedelta(days=30)
    salidas = (
        db.query(AuditoriaPlataforma)
        .filter(AuditoriaPlataforma.accion.in_(("suscripcion.transicion", "agencia.suspender", "suscripcion.cancelar")))
        .filter(AuditoriaPlataforma.fecha >= hace_30)
        .all()
    )
    finalizadas: dict[int, bool] = {}
    for fila in salidas:
        antes, despues = fila.datos_antes or {}, fila.datos_despues or {}
        if antes.get("estado") == "prueba" and despues.get("estado") != "prueba" and fila.id_agencia is not None:
            finalizadas[fila.id_agencia] = finalizadas.get(fila.id_agencia, False) or despues.get("estado") == "activa"
    convertidas = sum(1 for v in finalizadas.values() if v)

    return {
        "agencias_por_estado": por_estado,
        "mrr_cop": mrr,
        "mrr_usd_ref": round(mrr / trm, 2),
        "pruebas_por_vencer": sorted(por_vencer, key=lambda x: x["prueba_fin"]),
        "en_gracia": en_gracia,
        "pagos_por_verificar": {
            "total": len(pendientes),
            "mas_antiguo_horas": round((ahora - mas_antiguo).total_seconds() / 3600, 1) if mas_antiguo else None,
        },
        "altas_por_mes": altas,
        "conversion_prueba_30d": {
            "finalizadas": len(finalizadas),
            "convertidas": convertidas,
            "tasa": round(convertidas / len(finalizadas), 4) if finalizadas else None,
        },
    }
