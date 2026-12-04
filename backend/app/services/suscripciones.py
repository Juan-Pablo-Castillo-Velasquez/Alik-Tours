"""Ciclo de la suscripción de cada agencia (docs/SAAS-PRODUCTO.md §2).

TODAS las transiciones de estado pasan por `transicionar()`: valida la
tabla de transiciones, fija las fechas, sincroniza `agencias.estado` (el
interruptor que usa app/core/agencia.py para responder 403), escribe la
auditoría y encola el correo a la agencia. Quien llama hace commit.

Estados: pendiente_verificacion → prueba → activa ⇄ vencida → suspendida →
cancelada. "suspendida" y "cancelada" dejan la agencia sin operar (403
agencia_suspendida / agencia_cancelada salvo las rutas de pago); "vencida"
opera normal con aviso.

`procesar_vencimientos()` es el proceso periódico (idempotente): aplica las
transiciones por fecha y los avisos por correo, un correo por hito.
"""

from __future__ import annotations

import logging
import math
from calendar import monthrange
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from app.core import reloj
from app.core.agencia import TODAS_LAS_AGENCIAS, usar_agencia
from app.core.errores_negocio import ErrorNegocio
from app.models.agencia_model import AGENCIA_POR_DEFECTO, Agencia
from app.models.suscripcion_model import PagoSuscripcion, Plan, Suscripcion
from app.services import auditoria, correo_suscripcion, limites
from app.services.planes_catalogo import PLAN_FUNDADOR, PLAN_PRUEBA, configuracion, plan_por_clave

logger = logging.getLogger(__name__)

ZONA_COLOMBIA = ZoneInfo("America/Bogota")
HORAS_PAGO_REPORTADO = 72
EXTENSIONES_MAXIMAS = 2
ESTADOS_SIN_SERVICIO = ("suspendida", "cancelada")

TRANSICIONES: dict[str, set[str]] = {
    "pendiente_verificacion": {"prueba", "activa", "suspendida", "cancelada"},
    "prueba": {"activa", "suspendida", "cancelada"},
    "activa": {"vencida", "suspendida", "cancelada"},
    "vencida": {"activa", "suspendida", "cancelada"},
    "suspendida": {"activa", "prueba", "vencida", "cancelada"},
    "cancelada": {"activa", "prueba"},
}


@dataclass(frozen=True)
class Actor:
    tipo: str  # superadmin | sistema | stripe | agencia
    id: int | None = None
    ip: str | None = None
    user_agent: str | None = None
    sesion_soporte_id: int | None = None


SISTEMA = Actor("sistema")
STRIPE = Actor("stripe")


# ─── Utilidades de fechas ─────────────────────────────────────────────────


def sumar_meses(momento: datetime, meses: int) -> datetime:
    """Suma meses de calendario (31 ene + 1 mes = 28/29 feb)."""
    total = momento.month - 1 + meses
    anio, mes = momento.year + total // 12, total % 12 + 1
    dia = min(momento.day, monthrange(anio, mes)[1])
    return momento.replace(year=anio, month=mes, day=dia)


def dias_hasta(fin: datetime | None, ahora: datetime | None = None) -> int | None:
    if fin is None:
        return None
    segundos = (fin - (ahora or reloj.ahora())).total_seconds()
    return max(0, math.ceil(segundos / 86400))


def fecha_colombia(momento: datetime | None) -> str:
    if momento is None:
        return ""
    local = momento.replace(tzinfo=ZoneInfo("UTC")).astimezone(ZONA_COLOMBIA)
    return local.strftime("%d/%m/%Y")


# ─── Consulta ─────────────────────────────────────────────────────────────


def _todas(db: Session, modelo):
    return db.query(modelo).execution_options(**TODAS_LAS_AGENCIAS)


def de_agencia(db: Session, id_agencia: int) -> Suscripcion | None:
    return limites.suscripcion_de(db, id_agencia)


def exigir_de_agencia(db: Session, id_agencia: int) -> Suscripcion:
    sus = de_agencia(db, id_agencia)
    if sus is None:
        raise ErrorNegocio(404, "sin_suscripcion", "Esta agencia no tiene suscripción.")
    return sus


def resumen(sus: Suscripcion) -> dict:
    """Foto de la suscripción para la auditoría (antes/después)."""
    return {
        "estado": sus.estado,
        "plan": sus.plan.clave if sus.plan else None,
        "ciclo": sus.ciclo,
        "metodo_cobro": sus.metodo_cobro,
        "prueba_fin": sus.prueba_fin,
        "periodo_fin": sus.periodo_fin,
        "gracia_hasta": sus.gracia_hasta,
        "cancelar_al_final_periodo": sus.cancelar_al_final_periodo,
        "suspension_manual": sus.suspension_manual,
    }


def precio(plan: Plan, ciclo: str, sus: Suscripcion | None = None) -> int:
    especial = (sus.limites_personalizados or {}).get("precio_especial_mensual_cop") if sus else None
    if especial is not None:
        return int(especial) * (10 if ciclo == "anual" else 1)
    return int(plan.precio_anual_cop if ciclo == "anual" else plan.precio_mensual_cop)


def _agencia(db: Session, sus: Suscripcion) -> Agencia | None:
    return db.get(Agencia, sus.id_agencia)


def _fijar_plan(db: Session, sus: Suscripcion, plan: Plan, ciclo: str | None) -> None:
    sus.id_plan = plan.id_plan
    sus.plan = plan
    if ciclo:
        sus.ciclo = ciclo
    agencia = _agencia(db, sus)
    if agencia is not None:
        agencia.plan = plan.clave


def _sincronizar_agencia(db: Session, sus: Suscripcion, motivo: str | None) -> None:
    agencia = _agencia(db, sus)
    if agencia is None:
        return
    if sus.estado in ESTADOS_SIN_SERVICIO:
        agencia.estado = "suspendida"
        agencia.motivo_suspension = (motivo or agencia.motivo_suspension or sus.estado)[:300]
    else:
        agencia.estado = "activa"
        agencia.motivo_suspension = None


# ─── Correos ──────────────────────────────────────────────────────────────


def _correo_transicion(db: Session, sus: Suscripcion, motivo: str | None) -> None:
    plan = sus.plan.nombre if sus.plan else ""
    textos = {
        "prueba": (
            "Tu prueba gratis empezó",
            f"Tu prueba gratis de AlikTours está activa hasta el {fecha_colombia(sus.prueba_fin)}.\n\n"
            "Configura tu marca, crea tu primer producto y publica tu sitio. "
            "Cuando quieras, elige un plan desde Mi suscripción.",
        ),
        "activa": (
            f"Tu plan {plan} está activo",
            f"Tu plan {plan} está activo"
            + (f" hasta el {fecha_colombia(sus.periodo_fin)}." if sus.periodo_fin else ".")
            + "\n\nGracias por confiar en AlikTours.",
        ),
        "vencida": (
            "No pudimos cobrar tu plan",
            "No pudimos cobrar tu plan. Actualiza el pago antes del "
            f"{fecha_colombia(sus.gracia_hasta)} para evitar la suspensión.\n\n"
            "Tu sitio sigue funcionando normalmente mientras tanto.",
        ),
        "suspendida": (
            "Tu agencia quedó suspendida",
            "Tu agencia quedó suspendida"
            + (f": {motivo}" if motivo else ".")
            + "\n\nPaga tu plan desde Mi suscripción para reactivarla. "
            "Los pagos de tus viajeros ya iniciados se siguen procesando.",
        ),
        "cancelada": (
            "Tu suscripción fue cancelada",
            "Tu suscripción de AlikTours fue cancelada.\n\n"
            "Puedes exportar tus datos y reactivar la cuenta pagando un plan desde Mi suscripción.",
        ),
    }
    if sus.estado in textos:
        asunto, texto = textos[sus.estado]
        correo_suscripcion.encolar(db, sus.id_agencia, asunto, texto)


# ─── Transiciones ─────────────────────────────────────────────────────────


def transicionar(
    db: Session,
    sus: Suscripcion,
    nuevo: str,
    actor: Actor,
    motivo: str | None = None,
    *,
    gracia_hasta: datetime | None = None,
    accion: str = "suscripcion.transicion",
    notificar: bool = True,
) -> bool:
    """Cambia el estado (o lanza 409 transicion_invalida). Devuelve False si
    ya estaba en ese estado."""
    actual = sus.estado
    if actual == nuevo:
        return False
    if nuevo not in TRANSICIONES.get(actual, set()):
        raise ErrorNegocio(
            409,
            "transicion_invalida",
            f"No se puede pasar la suscripción de '{actual}' a '{nuevo}'.",
            estado=actual,
        )
    antes = resumen(sus)
    ahora = reloj.ahora()
    sus.estado = nuevo
    if nuevo == "suspendida":
        sus.suspendida_en = ahora
        sus.motivo_suspension = (motivo or None) and motivo[:300]
    elif nuevo == "cancelada":
        sus.cancelada_en = ahora
        sus.cancelar_al_final_periodo = False
    else:
        sus.suspendida_en = None
        sus.suspension_manual = False
        sus.motivo_suspension = None
        sus.cancelada_en = None
    if nuevo == "activa":
        sus.gracia_hasta = None
    if nuevo == "vencida":
        sus.gracia_hasta = gracia_hasta or ahora + timedelta(days=configuracion(db).dias_gracia)
    _sincronizar_agencia(db, sus, motivo)
    auditoria.registrar(
        db,
        accion=accion,
        actor_tipo=actor.tipo,
        actor_id=actor.id,
        id_agencia=sus.id_agencia,
        motivo=motivo,
        antes=antes,
        despues=resumen(sus),
        ip=actor.ip,
        user_agent=actor.user_agent,
        sesion_soporte_id=actor.sesion_soporte_id,
    )
    if notificar:
        _correo_transicion(db, sus, motivo)
    return True


def crear_suscripcion(db: Session, agencia: Agencia, clave_plan: str, estado: str) -> Suscripcion:
    """Suscripción inicial de una agencia nueva (alta pública o consola)."""
    plan = plan_por_clave(db, clave_plan)
    if plan is None:
        raise ErrorNegocio(422, "plan_invalido", f"El plan '{clave_plan}' no existe.")
    ahora = reloj.ahora()
    with usar_agencia(agencia.id_agencia):
        sus = Suscripcion(
            id_agencia=agencia.id_agencia,
            id_plan=plan.id_plan,
            estado=estado,
            avisos_enviados=[],
            creado_en=ahora,
        )
        db.add(sus)
        db.flush()
    agencia.plan = plan.clave
    auditoria.registrar(
        db,
        accion="suscripcion.alta",
        actor_tipo="sistema",
        id_agencia=agencia.id_agencia,
        despues={"estado": estado, "plan": plan.clave},
    )
    return sus


def iniciar_prueba(db: Session, sus: Suscripcion, actor: Actor = SISTEMA) -> None:
    ahora = reloj.ahora()
    sus.verificada_en = ahora
    sus.prueba_fin = ahora + timedelta(days=configuracion(db).dias_prueba)
    transicionar(db, sus, "prueba", actor, "Correo verificado: empieza la prueba gratis")


def al_verificar_correo(db: Session, usuario) -> None:
    """Gancho de auth_service: el admin de una agencia recién registrada
    verificó su correo → empieza la prueba de 14 días. No hace nada en
    cualquier otro caso (clientes, agencias ya verificadas)."""
    if usuario is None or usuario.id_agencia is None:
        return
    sus = de_agencia(db, usuario.id_agencia)
    if sus is None or sus.estado != "pendiente_verificacion":
        return
    from app.core.security import _estado_vigente

    estado = _estado_vigente(db, usuario.id_usuario)
    if estado is None or "admin" not in estado[1]:
        return
    iniciar_prueba(db, sus)
    db.commit()


# ─── Acciones de la agencia y del superadmin ─────────────────────────────


def _exigir_plan_pagado(db: Session, clave: str) -> Plan:
    plan = plan_por_clave(db, clave)
    if plan is None or not plan.activo or plan.clave in (PLAN_PRUEBA, PLAN_FUNDADOR):
        raise ErrorNegocio(422, "plan_invalido", f"El plan '{clave}' no está disponible.")
    return plan


def exigir_sin_excesos(db: Session, sus: Suscripcion, plan: Plan) -> None:
    destino = limites.limites_efectivos(plan, sus.limites_personalizados)
    excesos = limites.excesos_para(db, sus.id_agencia, destino)
    if excesos:
        raise ErrorNegocio(
            409,
            "bajada_excede_limites",
            limites.mensaje_excesos(plan.nombre, excesos),
            excesos=excesos,
            plan=plan.clave,
        )


def cambiar_plan(
    db: Session,
    sus: Suscripcion,
    clave_plan: str,
    ciclo: str | None,
    actor: Actor,
    motivo: str | None = None,
    *,
    aplicar_ya: bool = False,
    forzar: bool = False,
) -> str:
    """Devuelve "aplicado" o "programado". Reglas en docs/API-SAAS.md §5-6."""
    es_agencia = actor.tipo == "agencia"
    plan = _exigir_plan_pagado(db, clave_plan) if es_agencia else plan_por_clave(db, clave_plan)
    if plan is None:
        raise ErrorNegocio(422, "plan_invalido", f"El plan '{clave_plan}' no existe.")
    ciclo = ciclo or sus.ciclo or "mensual"
    if es_agencia and sus.estado in ("pendiente_verificacion", "prueba", "suspendida", "cancelada"):
        raise ErrorNegocio(
            409, "requiere_pago", "Para elegir un plan, págalo con tarjeta o reporta tu pago por transferencia o Nequi."
        )
    if not forzar:
        exigir_sin_excesos(db, sus, plan)
    antes = resumen(sus)
    resultado = "aplicado"
    if sus.metodo_cobro == "stripe" and sus.stripe_subscription_id and plan.clave != PLAN_FUNDADOR:
        from app.services import cobro_stripe

        price = plan.stripe_price_anual if ciclo == "anual" else plan.stripe_price_mensual
        if not price:
            raise ErrorNegocio(
                409, "plan_sin_precio_stripe", f"El plan {plan.nombre} aún no se puede pagar con tarjeta."
            )
        cobro_stripe.cambiar_precio(sus, price, plan.clave, ciclo)
        _fijar_plan(db, sus, plan, ciclo)
    elif aplicar_ya or (not es_agencia and sus.estado not in ("activa", "vencida")) or sus.metodo_cobro is None:
        _fijar_plan(db, sus, plan, ciclo)
        sus.id_plan_siguiente = None
        sus.ciclo_siguiente = None
    else:
        sus.id_plan_siguiente = plan.id_plan
        sus.plan_siguiente = plan
        sus.ciclo_siguiente = ciclo
        resultado = "programado"
    auditoria.registrar(
        db,
        accion="plan.cambiar" if resultado == "aplicado" else "plan.programar",
        actor_tipo=actor.tipo,
        actor_id=actor.id,
        id_agencia=sus.id_agencia,
        motivo=motivo,
        antes=antes,
        despues={**resumen(sus), "plan_siguiente": plan.clave if resultado == "programado" else None},
        ip=actor.ip,
        user_agent=actor.user_agent,
        sesion_soporte_id=actor.sesion_soporte_id,
    )
    if resultado == "aplicado":
        correo_suscripcion.encolar(
            db, sus.id_agencia, "Cambiamos tu plan", f"Tu agencia ahora está en el plan {plan.nombre}."
        )
    return resultado


def extender_prueba(db: Session, sus: Suscripcion, dias: int, actor: Actor, motivo: str) -> None:
    if not 1 <= dias <= 30:
        raise ErrorNegocio(422, "dias_invalidos", "La prueba se extiende entre 1 y 30 días.")
    por_fin_de_prueba = (
        sus.estado == "suspendida"
        and not sus.suspension_manual
        and sus.prueba_fin is not None
        and sus.periodo_fin is None
    )
    if sus.estado != "prueba" and not por_fin_de_prueba:
        raise ErrorNegocio(
            409, "transicion_invalida", "Solo se extiende una prueba en curso o recién terminada.", estado=sus.estado
        )
    if sus.extensiones_prueba >= EXTENSIONES_MAXIMAS:
        raise ErrorNegocio(409, "limite_extensiones", "Esta prueba ya se extendió el máximo de 2 veces.")
    antes = resumen(sus)
    base = sus.prueba_fin if sus.estado == "prueba" else max(sus.prueba_fin, reloj.ahora())
    sus.prueba_fin = base + timedelta(days=dias)
    sus.extensiones_prueba = (sus.extensiones_prueba or 0) + 1
    if sus.estado == "suspendida":
        transicionar(db, sus, "prueba", actor, motivo)
    auditoria.registrar(
        db,
        accion="prueba.extender",
        actor_tipo=actor.tipo,
        actor_id=actor.id,
        id_agencia=sus.id_agencia,
        motivo=motivo,
        antes=antes,
        despues={**resumen(sus), "dias": dias, "extensiones_prueba": sus.extensiones_prueba},
        ip=actor.ip,
        user_agent=actor.user_agent,
    )
    correo_suscripcion.encolar(
        db,
        sus.id_agencia,
        "Extendimos tu prueba gratis",
        f"Tu prueba gratis ahora termina el {fecha_colombia(sus.prueba_fin)}.",
    )


def suspender(db: Session, sus: Suscripcion, actor: Actor, motivo: str) -> None:
    """Suspensión del superadmin: no toca Stripe y un pago no la levanta."""
    if sus.estado == "cancelada":
        raise ErrorNegocio(409, "transicion_invalida", "Una suscripción cancelada no se suspende.", estado=sus.estado)
    if sus.estado == "suspendida":
        antes = resumen(sus)
        sus.suspension_manual = True
        sus.motivo_suspension = motivo[:300]
        _sincronizar_agencia(db, sus, motivo)
        auditoria.registrar(
            db,
            accion="agencia.suspender",
            actor_tipo=actor.tipo,
            actor_id=actor.id,
            id_agencia=sus.id_agencia,
            motivo=motivo,
            antes=antes,
            despues=resumen(sus),
            ip=actor.ip,
            user_agent=actor.user_agent,
        )
        return
    sus.suspension_manual = True
    transicionar(db, sus, "suspendida", actor, motivo, accion="agencia.suspender")


def reactivar(db: Session, sus: Suscripcion, actor: Actor, motivo: str) -> None:
    if sus.estado not in ("suspendida", "vencida", "cancelada"):
        raise ErrorNegocio(409, "transicion_invalida", "La suscripción ya está operando.", estado=sus.estado)
    ahora = reloj.ahora()
    sin_cobro = sus.plan is not None and (sus.plan.clave == PLAN_FUNDADOR or sus.id_agencia == AGENCIA_POR_DEFECTO)
    if (sus.periodo_fin and sus.periodo_fin > ahora) or sin_cobro:
        destino = "activa"
    elif sus.prueba_fin and sus.prueba_fin > ahora and sus.periodo_fin is None:
        destino = "prueba"
    else:
        raise ErrorNegocio(
            409,
            "transicion_invalida",
            "No hay un periodo vigente ni una prueba en curso: aprueba un pago o extiende la prueba.",
            estado=sus.estado,
        )
    transicionar(db, sus, destino, actor, motivo, accion="agencia.reactivar")


def ajustar_limites(db: Session, sus: Suscripcion, personalizados: dict | None, actor: Actor, motivo: str) -> None:
    antes = {"limites_personalizados": sus.limites_personalizados}
    sus.limites_personalizados = personalizados or None
    auditoria.registrar(
        db,
        accion="limites.ajustar",
        actor_tipo=actor.tipo,
        actor_id=actor.id,
        id_agencia=sus.id_agencia,
        motivo=motivo,
        antes=antes,
        despues={"limites_personalizados": sus.limites_personalizados},
        ip=actor.ip,
        user_agent=actor.user_agent,
    )


def cancelar(db: Session, sus: Suscripcion, actor: Actor, motivo: str | None = None) -> None:
    if sus.estado in ("pendiente_verificacion", "prueba"):
        transicionar(db, sus, "cancelada", actor, motivo or "Cancelada por la agencia", accion="suscripcion.cancelar")
        return
    if sus.estado not in ("activa", "vencida"):
        raise ErrorNegocio(
            409, "transicion_invalida", "Esta suscripción no se puede cancelar ahora.", estado=sus.estado
        )
    if sus.plan is not None and sus.plan.clave == PLAN_FUNDADOR:
        raise ErrorNegocio(409, "transicion_invalida", "El plan fundador no se cancela.", estado=sus.estado)
    antes = resumen(sus)
    if sus.metodo_cobro == "stripe" and sus.stripe_subscription_id:
        from app.services import cobro_stripe

        cobro_stripe.cancelar_al_final(sus, True)
    sus.cancelar_al_final_periodo = True
    auditoria.registrar(
        db,
        accion="suscripcion.cancelar",
        actor_tipo=actor.tipo,
        actor_id=actor.id,
        id_agencia=sus.id_agencia,
        motivo=motivo,
        antes=antes,
        despues=resumen(sus),
        ip=actor.ip,
        user_agent=actor.user_agent,
        sesion_soporte_id=actor.sesion_soporte_id,
    )
    correo_suscripcion.encolar(
        db,
        sus.id_agencia,
        "Programaste la cancelación de tu plan",
        f"Tu plan termina el {fecha_colombia(sus.periodo_fin)}. Hasta esa fecha todo sigue funcionando.",
    )


def reanudar(db: Session, sus: Suscripcion, actor: Actor) -> None:
    if not sus.cancelar_al_final_periodo or sus.estado not in ("activa", "vencida"):
        raise ErrorNegocio(409, "transicion_invalida", "No hay una cancelación programada.", estado=sus.estado)
    antes = resumen(sus)
    if sus.metodo_cobro == "stripe" and sus.stripe_subscription_id:
        from app.services import cobro_stripe

        cobro_stripe.cancelar_al_final(sus, False)
    sus.cancelar_al_final_periodo = False
    auditoria.registrar(
        db,
        accion="suscripcion.reanudar",
        actor_tipo=actor.tipo,
        actor_id=actor.id,
        id_agencia=sus.id_agencia,
        antes=antes,
        despues=resumen(sus),
        ip=actor.ip,
        user_agent=actor.user_agent,
        sesion_soporte_id=actor.sesion_soporte_id,
    )


# ─── Pagos manuales ───────────────────────────────────────────────────────


def pago_pendiente(db: Session, sus: Suscripcion) -> PagoSuscripcion | None:
    return (
        _todas(db, PagoSuscripcion)
        .filter(
            PagoSuscripcion.id_suscripcion == sus.id_suscripcion,
            PagoSuscripcion.estado == "pendiente_verificacion",
        )
        .order_by(PagoSuscripcion.id_pago_suscripcion.desc())
        .first()
    )


def _pago_reportado_reciente(db: Session, sus: Suscripcion, ahora: datetime) -> bool:
    pago = pago_pendiente(db, sus)
    return (
        pago is not None
        and pago.creado_en is not None
        and pago.creado_en >= ahora - timedelta(hours=HORAS_PAGO_REPORTADO)
    )


def reportar_pago_manual(
    db: Session,
    sus: Suscripcion,
    *,
    clave_plan: str,
    ciclo: str,
    metodo: str,
    referencia: str,
    fecha_pago: date | None,
    comprobante_ref: str | None,
    actor: Actor,
) -> PagoSuscripcion:
    plan = _exigir_plan_pagado(db, clave_plan)
    if sus.metodo_cobro == "stripe" and sus.stripe_subscription_id and sus.estado in ("activa", "vencida"):
        raise ErrorNegocio(
            409,
            "transicion_invalida",
            "Tu plan se cobra con tarjeta: actualiza el pago desde Gestionar pago.",
            estado=sus.estado,
        )
    if pago_pendiente(db, sus) is not None:
        raise ErrorNegocio(
            409, "pago_pendiente_existente", "Ya tienes un pago en revisión. Te avisaremos por correo al verificarlo."
        )
    exigir_sin_excesos(db, sus, plan)
    with usar_agencia(sus.id_agencia):
        pago = PagoSuscripcion(
            id_suscripcion=sus.id_suscripcion,
            id_plan=plan.id_plan,
            ciclo=ciclo,
            metodo=metodo,
            monto_cop=precio(plan, ciclo, sus),
            moneda="COP",
            estado="pendiente_verificacion",
            referencia=referencia[:100],
            fecha_pago=fecha_pago or reloj.ahora().date(),
            comprobante_ref=comprobante_ref,
            creado_en=reloj.ahora(),
        )
        db.add(pago)
        db.flush()
    auditoria.registrar(
        db,
        accion="pago_manual.reportar",
        actor_tipo=actor.tipo,
        actor_id=actor.id,
        id_agencia=sus.id_agencia,
        despues={"id_pago": pago.id_pago_suscripcion, "plan": plan.clave, "ciclo": ciclo, "monto_cop": pago.monto_cop},
        ip=actor.ip,
        user_agent=actor.user_agent,
        sesion_soporte_id=actor.sesion_soporte_id,
    )
    return pago


def aplicar_periodo_pagado(
    db: Session,
    sus: Suscripcion,
    plan: Plan,
    ciclo: str,
    inicio: datetime,
    fin: datetime,
    actor: Actor,
    motivo: str | None,
) -> None:
    """Pago confirmado (manual aprobado): plan, ciclo, periodo y estado activa."""
    _fijar_plan(db, sus, plan, ciclo)
    sus.metodo_cobro = "manual"
    if sus.periodo_fin is None or sus.periodo_fin <= reloj.ahora():
        sus.periodo_inicio = inicio
    sus.periodo_fin = fin
    sus.id_plan_siguiente = None
    sus.ciclo_siguiente = None
    sus.cancelar_al_final_periodo = False
    if sus.estado != "activa":
        transicionar(db, sus, "activa", actor, motivo)
    else:
        sus.gracia_hasta = None
        correo_suscripcion.encolar(
            db,
            sus.id_agencia,
            "Recibimos tu pago",
            f"Tu plan {plan.nombre} quedó pago hasta el {fecha_colombia(fin)}.",
        )


def aprobar_pago(db: Session, pago: PagoSuscripcion, actor: Actor, motivo: str | None = None) -> PagoSuscripcion:
    if pago.estado != "pendiente_verificacion":
        raise ErrorNegocio(409, "pago_no_pendiente", "Este pago ya fue verificado.")
    sus = _todas(db, Suscripcion).filter(Suscripcion.id_suscripcion == pago.id_suscripcion).one()
    ahora = reloj.ahora()
    base = max(ahora, sus.periodo_fin) if sus.periodo_fin else ahora
    fin = sumar_meses(base, 12 if pago.ciclo == "anual" else 1)
    pago.periodo_desde = base
    pago.periodo_hasta = fin
    pago.estado = "aprobado"
    pago.verificado_por = actor.id
    pago.verificado_en = ahora
    aplicar_periodo_pagado(db, sus, pago.plan, pago.ciclo, base, fin, actor, motivo or "Pago manual aprobado")
    auditoria.registrar(
        db,
        accion="pago_manual.aprobar",
        actor_tipo=actor.tipo,
        actor_id=actor.id,
        id_agencia=sus.id_agencia,
        motivo=motivo,
        despues={"id_pago": pago.id_pago_suscripcion, "periodo_hasta": fin, "plan": pago.plan.clave},
        ip=actor.ip,
        user_agent=actor.user_agent,
    )
    return pago


def rechazar_pago(db: Session, pago: PagoSuscripcion, actor: Actor, motivo: str) -> PagoSuscripcion:
    if pago.estado != "pendiente_verificacion":
        raise ErrorNegocio(409, "pago_no_pendiente", "Este pago ya fue verificado.")
    pago.estado = "rechazado"
    pago.motivo_rechazo = motivo[:300]
    pago.verificado_por = actor.id
    pago.verificado_en = reloj.ahora()
    auditoria.registrar(
        db,
        accion="pago_manual.rechazar",
        actor_tipo=actor.tipo,
        actor_id=actor.id,
        id_agencia=pago.id_agencia,
        motivo=motivo,
        despues={"id_pago": pago.id_pago_suscripcion},
        ip=actor.ip,
        user_agent=actor.user_agent,
    )
    correo_suscripcion.encolar(
        db,
        pago.id_agencia,
        "No pudimos verificar tu pago",
        f"No pudimos verificar el pago con referencia {pago.referencia}.\n\nMotivo: {motivo}\n\n"
        "Revisa los datos y repórtalo de nuevo desde Mi suscripción.",
    )
    return pago


# ─── Proceso periódico ────────────────────────────────────────────────────


def _avisar_una_vez(
    db: Session,
    sus: Suscripcion,
    serie: str,
    umbral: int,
    referencia: datetime,
    asunto: str,
    texto: str,
    umbrales_cubiertos: list[int],
) -> bool:
    """Un correo por hito: `serie_umbral:fecha`. Al enviar un umbral se marcan
    también los anteriores de la serie (si el proceso no corrió unos días, no
    llegan tres correos de golpe)."""
    enviados = list(sus.avisos_enviados or [])
    clave = f"{serie}_{umbral}:{referencia.date().isoformat()}"
    if clave in enviados:
        return False
    for u in umbrales_cubiertos:
        marca = f"{serie}_{u}:{referencia.date().isoformat()}"
        if marca not in enviados:
            enviados.append(marca)
    sus.avisos_enviados = enviados[-40:]
    correo_suscripcion.encolar(db, sus.id_agencia, asunto, texto)
    return True


def _avisos(db: Session, sus: Suscripcion, ahora: datetime) -> int:
    if sus.estado == "prueba" and sus.prueba_fin:
        restantes = dias_hasta(sus.prueba_fin, ahora)
        umbrales = [7, 2, 1]  # días 7, 12 y 14 de una prueba de 14 días
        alcanzados = [u for u in umbrales if restantes <= u]
        if alcanzados:
            u = alcanzados[-1]
            texto = (
                "Hoy es el último día de tu prueba gratis."
                if u == 1
                else f"Te quedan {restantes} días de prueba gratis."
            ) + " Elige un plan desde Mi suscripción para no perder el servicio."
            return int(
                _avisar_una_vez(
                    db, sus, "prueba", u, sus.prueba_fin, "Tu prueba gratis está por terminar", texto, alcanzados
                )
            )
    if (
        sus.estado == "activa"
        and sus.metodo_cobro == "manual"
        and sus.periodo_fin
        and not sus.cancelar_al_final_periodo
    ):
        restantes = dias_hasta(sus.periodo_fin, ahora)
        alcanzados = [u for u in (7, 1) if restantes <= u]
        if alcanzados:
            u = alcanzados[-1]
            texto = (
                f"Tu plan vence el {fecha_colombia(sus.periodo_fin)}. "
                "Reporta tu pago por transferencia o Nequi desde Mi suscripción para renovarlo."
            )
            return int(
                _avisar_una_vez(db, sus, "cobro", u, sus.periodo_fin, "Tu plan está por vencer", texto, alcanzados)
            )
    if sus.estado == "vencida" and sus.gracia_hasta:
        dias_gracia = configuracion(db).dias_gracia
        transcurridos = (ahora - (sus.gracia_hasta - timedelta(days=dias_gracia))).days
        alcanzados = [u for u in (0, 3, 6) if transcurridos >= u]
        if alcanzados:
            u = alcanzados[-1]
            texto = (
                "No pudimos cobrar tu plan. Actualiza el pago antes del "
                f"{fecha_colombia(sus.gracia_hasta)} para evitar la suspensión."
            )
            return int(
                _avisar_una_vez(
                    db, sus, "vencida", u, sus.gracia_hasta, "Actualiza el pago de tu plan", texto, alcanzados
                )
            )
    return 0


def _transicion_por_fecha(db: Session, sus: Suscripcion, ahora: datetime) -> bool:
    cfg = configuracion(db)
    if sus.estado == "pendiente_verificacion":
        if sus.creado_en and sus.creado_en <= ahora - timedelta(days=cfg.dias_sin_verificar):
            return transicionar(db, sus, "cancelada", SISTEMA, "El correo no se verificó a tiempo")
    elif sus.estado == "prueba":
        if sus.prueba_fin and sus.prueba_fin <= ahora and not _pago_reportado_reciente(db, sus, ahora):
            return transicionar(db, sus, "suspendida", SISTEMA, "Terminó la prueba gratis")
    elif sus.estado == "activa":
        if sus.periodo_fin is None or sus.periodo_fin > ahora:
            return False
        if sus.cancelar_al_final_periodo:
            return transicionar(db, sus, "cancelada", SISTEMA, "Fin del periodo con cancelación programada")
        if sus.metodo_cobro == "manual":
            return transicionar(db, sus, "vencida", SISTEMA, "Terminó el periodo pagado")
    elif sus.estado == "vencida":
        if sus.gracia_hasta and sus.gracia_hasta <= ahora and not _pago_reportado_reciente(db, sus, ahora):
            return transicionar(db, sus, "suspendida", SISTEMA, "Terminó el periodo de gracia sin pago")
    elif sus.estado == "suspendida":
        limite = ahora - timedelta(days=cfg.dias_suspension_a_cancelacion)
        if not sus.suspension_manual and sus.suspendida_en and sus.suspendida_en <= limite:
            return transicionar(db, sus, "cancelada", SISTEMA, "Suspendida sin pago por más de 30 días")
    return False


def procesar_vencimientos(db: Session) -> dict:
    """Una pasada del proceso periódico. Idempotente: correrla dos veces
    seguidas no hace nada la segunda vez. Cada agencia en su transacción."""
    ahora = reloj.ahora()
    ids = [
        s.id_suscripcion
        for s in _todas(db, Suscripcion)
        .filter(Suscripcion.estado.in_(("pendiente_verificacion", "prueba", "activa", "vencida", "suspendida")))
        .all()
    ]
    totales = {"transiciones": 0, "avisos": 0}
    for id_sus in ids:
        sus = _todas(db, Suscripcion).filter(Suscripcion.id_suscripcion == id_sus).first()
        if sus is None or sus.id_agencia == AGENCIA_POR_DEFECTO:
            continue
        try:
            if _transicion_por_fecha(db, sus, ahora):
                totales["transiciones"] += 1
            totales["avisos"] += _avisos(db, sus, ahora)
            db.commit()
        except Exception:  # noqa: BLE001 - una agencia con error no detiene a las demás
            db.rollback()
            logger.exception("Falló el proceso de la suscripción %s", id_sus)
    return totales


def procesar_todo(db: Session) -> dict:
    """Proceso periódico completo: vencimientos y eventos de Stripe pendientes."""
    from app.services import cobro_stripe

    totales = procesar_vencimientos(db)
    totales["eventos_reprocesados"] = cobro_stripe.reprocesar_pendientes(db)
    return totales


# ─── Vista para la agencia ────────────────────────────────────────────────


def _aviso(db: Session, sus: Suscripcion, ahora: datetime) -> dict | None:
    if pago_pendiente(db, sus) is not None and sus.estado != "activa":
        return {"tipo": "pago_en_revision", "nivel": "info", "mensaje": "Recibimos tu pago; lo estamos verificando."}
    if sus.estado == "pendiente_verificacion":
        return {
            "tipo": "pendiente_verificacion",
            "nivel": "aviso",
            "mensaje": "Verifica tu correo para empezar tu prueba gratis de 14 días.",
        }
    if sus.estado == "prueba":
        n = dias_hasta(sus.prueba_fin, ahora) or 0
        return {
            "tipo": "prueba",
            "nivel": "aviso" if n <= 3 else "info",
            "mensaje": f"Te quedan {n} días de prueba." if n != 1 else "Te queda 1 día de prueba.",
        }
    if sus.estado == "vencida":
        return {
            "tipo": "vencida",
            "nivel": "error",
            "mensaje": "No pudimos cobrar tu plan. Actualiza el pago antes del "
            f"{fecha_colombia(sus.gracia_hasta)[:5]} para evitar la suspensión.",
        }
    if sus.estado == "activa" and sus.cancelar_al_final_periodo:
        return {
            "tipo": "cancelacion_programada",
            "nivel": "aviso",
            "mensaje": f"Tu plan termina el {fecha_colombia(sus.periodo_fin)[:5]}.",
        }
    if sus.estado == "activa" and sus.metodo_cobro == "manual" and (dias_hasta(sus.periodo_fin, ahora) or 99) <= 7:
        return {
            "tipo": "renovacion",
            "nivel": "aviso",
            "mensaje": f"Tu plan vence el {fecha_colombia(sus.periodo_fin)[:5]}. Reporta tu pago para renovarlo.",
        }
    if sus.estado == "suspendida":
        return {
            "tipo": "suspendida",
            "nivel": "error",
            "mensaje": "Tu agencia está suspendida. Paga tu plan para reactivarla.",
        }
    if sus.estado == "cancelada":
        return {
            "tipo": "cancelada",
            "nivel": "error",
            "mensaje": "Tu suscripción está cancelada. Exporta tus datos o reactívala pagando un plan.",
        }
    return None


def _proximo_cobro(sus: Suscripcion) -> dict | None:
    if sus.estado not in ("activa", "vencida") or sus.cancelar_al_final_periodo or sus.periodo_fin is None:
        return None
    plan = sus.plan_siguiente or sus.plan
    ciclo = sus.ciclo_siguiente or sus.ciclo or "mensual"
    if plan is None or plan.clave == PLAN_FUNDADOR:
        return None
    return {
        "fecha": sus.periodo_fin,
        "monto_cop": precio(plan, ciclo, sus),
        "plan": plan.clave,
        "ciclo": ciclo,
        "metodo": sus.metodo_cobro,
    }


def vista(db: Session, sus: Suscripcion) -> dict:
    """Cuerpo de MiSuscripcion (docs/API-SAAS.md §1)."""
    from app.services import cobro_stripe

    ahora = reloj.ahora()
    agencia = _agencia(db, sus)
    estado = limites.estado_plan(db, sus.id_agencia)
    plan_limites = estado.limites if estado.limites is not None else dict(sus.plan.limites or {})
    if sus.estado == "prueba":
        restantes = dias_hasta(sus.prueba_fin, ahora)
    elif sus.estado == "activa":
        restantes = dias_hasta(sus.periodo_fin, ahora)
    elif sus.estado == "vencida":
        restantes = dias_hasta(sus.gracia_hasta, ahora)
    else:
        restantes = None
    pendiente = pago_pendiente(db, sus)
    return {
        "agencia": {
            "id_agencia": sus.id_agencia,
            "slug": agencia.slug if agencia else None,
            "nombre": agencia.nombre if agencia else None,
        },
        "plan": cobro_stripe.plan_publico(sus.plan),
        "estado": sus.estado,
        "ciclo": sus.ciclo,
        "metodo_cobro": sus.metodo_cobro,
        "es_fundador": estado.sin_limites,
        "prueba_fin": sus.prueba_fin,
        "periodo_fin": sus.periodo_fin,
        "gracia_hasta": sus.gracia_hasta,
        "suspendida_en": sus.suspendida_en,
        "cancelada_en": sus.cancelada_en,
        "cancelar_al_final_periodo": bool(sus.cancelar_al_final_periodo),
        "dias_restantes": restantes,
        "aviso": _aviso(db, sus, ahora),
        "limites": plan_limites,
        "uso": limites.resumen_uso(db, sus.id_agencia, estado.limites),
        "plan_siguiente": sus.plan_siguiente.clave if sus.plan_siguiente else None,
        "proximo_cobro": _proximo_cobro(sus),
        "pago_pendiente": pendiente,
        "stripe_disponible": cobro_stripe.disponible(),
    }
