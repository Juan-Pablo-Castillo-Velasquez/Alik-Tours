"""Consola superadmin del negocio SaaS y webhook de Stripe Billing.

Todo bajo /api/plataforma (sigue respondiendo aunque la agencia de la
petición esté suspendida). Solo superadmin, salvo el webhook (firmado).
Contrato: docs/API-SAAS.md §6.
"""

from __future__ import annotations

import csv
import io
import logging
from datetime import date, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse, Response
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.core import reloj
from app.core.agencia import TODAS_LAS_AGENCIAS
from app.core.database import get_db
from app.core.errores_negocio import ErrorNegocio
from app.models.agencia_model import Agencia
from app.models.auth_model import Rol, UsuarioRol
from app.models.suscripcion_model import AuditoriaPlataforma, PagoSuscripcion, Plan, SesionSoporte
from app.models.user_model import Usuario
from app.routes.plataforma_route import _agencia_o_404, _con_suscripcion, actor_superadmin
from app.routes.suscripcion_route import respuesta_comprobante
from app.schemas.suscripcion_schema import (
    CambiarPlanSuperadminIn,
    ConfiguracionIn,
    ExtenderPruebaIn,
    LimitesIn,
    MotivoIn,
    MotivoOpcionalIn,
    PagoSuscripcionOut,
    PlanUpdateIn,
)
from app.services import auditoria, cobro_stripe, metricas_plataforma, soporte, suscripciones
from app.services.planes_catalogo import configuracion, validar_limites, validar_limites_personalizados
from app.services.suscripciones import Actor

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/plataforma", tags=["Plataforma (SaaS)"])

WEBHOOK_TAMANO_MAXIMO = 256 * 1024


def _sus_o_404(db: Session, id_agencia: int):
    _agencia_o_404(db, id_agencia)
    return suscripciones.exigir_de_agencia(db, id_agencia)


def _respuesta_agencia(db: Session, id_agencia: int) -> dict:
    agencia = _agencia_o_404(db, id_agencia)
    db.refresh(agencia)
    return _con_suscripcion(db, agencia)


def _error_validacion(e: ValidationError) -> ErrorNegocio:
    mensajes = "; ".join(f"{'.'.join(str(p) for p in err['loc'])}: {err['msg']}" for err in e.errors())
    return ErrorNegocio(422, "limites_invalidos", f"Límites inválidos: {mensajes}")


# ─── Métricas ─────────────────────────────────────────────────────────────


@router.get("/metricas")
def ver_metricas(
    dias_por_vencer: int = Query(7, ge=1, le=60),
    db: Session = Depends(get_db),
    _actor: Actor = Depends(actor_superadmin),
):
    return metricas_plataforma.metricas(db, dias_por_vencer)


# ─── Agencias ─────────────────────────────────────────────────────────────


@router.get("/agencias/{id_agencia}/detalle")
def detalle_agencia(id_agencia: int, db: Session = Depends(get_db), _actor: Actor = Depends(actor_superadmin)):
    agencia = _agencia_o_404(db, id_agencia)
    sus = suscripciones.de_agencia(db, id_agencia)
    vista = None
    pagos = []
    if sus is not None:
        vista = suscripciones.vista(db, sus)
        if vista["pago_pendiente"] is not None:
            vista["pago_pendiente"] = PagoSuscripcionOut.de(vista["pago_pendiente"]).model_dump()
        pagos = [
            PagoSuscripcionOut.de(p).model_dump()
            for p in db.query(PagoSuscripcion)
            .execution_options(**TODAS_LAS_AGENCIAS)
            .filter(PagoSuscripcion.id_suscripcion == sus.id_suscripcion)
            .order_by(PagoSuscripcion.id_pago_suscripcion.desc())
            .all()
        ]
    admins = (
        db.query(Usuario)
        .execution_options(**TODAS_LAS_AGENCIAS)
        .join(UsuarioRol, UsuarioRol.id_usuario == Usuario.id_usuario)
        .join(Rol, Rol.id_rol == UsuarioRol.id_rol)
        .filter(Usuario.id_agencia == id_agencia, Rol.nombre_rol == "admin")
        .all()
    )
    sesiones = (
        db.query(SesionSoporte)
        .filter(SesionSoporte.id_agencia == id_agencia)
        .order_by(SesionSoporte.id_sesion_soporte.desc())
        .limit(20)
        .all()
    )
    return {
        "agencia": _con_suscripcion(db, agencia, sus),
        "suscripcion": vista,
        "pagos": pagos,
        "admins": [
            {
                "id_usuario": u.id_usuario,
                "correo": u.correo_electronico,
                "verificado": bool(u.verificado),
                "ultimo_login": u.ultimo_login,
            }
            for u in admins
        ],
        "accesos_soporte": [soporte.vista(s) for s in sesiones],
    }


@router.post("/agencias/{id_agencia}/plan")
def cambiar_plan_agencia(
    id_agencia: int,
    datos: CambiarPlanSuperadminIn,
    db: Session = Depends(get_db),
    actor: Actor = Depends(actor_superadmin),
):
    sus = _sus_o_404(db, id_agencia)
    suscripciones.cambiar_plan(
        db, sus, datos.plan, datos.ciclo, actor, datos.motivo, aplicar_ya=datos.aplicar_ya, forzar=datos.forzar
    )
    db.commit()
    return _respuesta_agencia(db, id_agencia)


@router.post("/agencias/{id_agencia}/extender-prueba")
def extender_prueba(
    id_agencia: int, datos: ExtenderPruebaIn, db: Session = Depends(get_db), actor: Actor = Depends(actor_superadmin)
):
    sus = _sus_o_404(db, id_agencia)
    suscripciones.extender_prueba(db, sus, datos.dias, actor, datos.motivo)
    db.commit()
    return _respuesta_agencia(db, id_agencia)


@router.put("/agencias/{id_agencia}/limites")
def ajustar_limites(
    id_agencia: int, datos: LimitesIn, db: Session = Depends(get_db), actor: Actor = Depends(actor_superadmin)
):
    sus = _sus_o_404(db, id_agencia)
    try:
        personalizados = validar_limites_personalizados(datos.limites_personalizados)
    except ValidationError as e:
        raise _error_validacion(e) from e
    suscripciones.ajustar_limites(db, sus, personalizados, actor, datos.motivo)
    db.commit()
    return _respuesta_agencia(db, id_agencia)


# ─── Pagos manuales ───────────────────────────────────────────────────────


def _pago_o_404(db: Session, id_pago: int) -> PagoSuscripcion:
    pago = (
        db.query(PagoSuscripcion)
        .execution_options(**TODAS_LAS_AGENCIAS)
        .filter(PagoSuscripcion.id_pago_suscripcion == id_pago)
        .first()
    )
    if pago is None:
        raise HTTPException(status_code=404, detail="Pago no encontrado")
    return pago


def _pago_con_agencia(db: Session, pago: PagoSuscripcion) -> dict:
    agencia = db.get(Agencia, pago.id_agencia)
    return {
        **PagoSuscripcionOut.de(pago).model_dump(),
        "agencia": {"id_agencia": pago.id_agencia, "slug": agencia.slug, "nombre": agencia.nombre} if agencia else None,
    }


@router.get("/pagos-suscripcion")
def listar_pagos(
    estado: str | None = Query(None, pattern="^(pendiente_verificacion|aprobado|rechazado)$"),
    id_agencia: int | None = None,
    limit: int = Query(100, ge=1, le=500),
    db: Session = Depends(get_db),
    _actor: Actor = Depends(actor_superadmin),
):
    q = db.query(PagoSuscripcion).execution_options(**TODAS_LAS_AGENCIAS)
    if estado:
        q = q.filter(PagoSuscripcion.estado == estado)
    if id_agencia:
        q = q.filter(PagoSuscripcion.id_agencia == id_agencia)
    return [_pago_con_agencia(db, p) for p in q.order_by(PagoSuscripcion.id_pago_suscripcion.desc()).limit(limit)]


@router.get("/pagos-suscripcion/{id_pago}/comprobante")
def comprobante_pago(id_pago: int, db: Session = Depends(get_db), _actor: Actor = Depends(actor_superadmin)):
    return respuesta_comprobante(_pago_o_404(db, id_pago))


@router.post("/pagos-suscripcion/{id_pago}/aprobar")
def aprobar_pago(
    id_pago: int,
    datos: MotivoOpcionalIn | None = None,
    db: Session = Depends(get_db),
    actor: Actor = Depends(actor_superadmin),
):
    pago = _pago_o_404(db, id_pago)
    suscripciones.aprobar_pago(db, pago, actor, datos.motivo if datos else None)
    db.commit()
    return _pago_con_agencia(db, pago)


@router.post("/pagos-suscripcion/{id_pago}/rechazar")
def rechazar_pago(
    id_pago: int, datos: MotivoIn, db: Session = Depends(get_db), actor: Actor = Depends(actor_superadmin)
):
    pago = _pago_o_404(db, id_pago)
    suscripciones.rechazar_pago(db, pago, actor, datos.motivo)
    db.commit()
    return _pago_con_agencia(db, pago)


# ─── Modo soporte ─────────────────────────────────────────────────────────


def _sesion_o_404(db: Session, id_sesion: int) -> SesionSoporte:
    sesion = db.get(SesionSoporte, id_sesion)
    if sesion is None:
        raise HTTPException(status_code=404, detail="Sesión de soporte no encontrada")
    return sesion


@router.post("/agencias/{id_agencia}/soporte", status_code=201)
def entrar_como_soporte(
    id_agencia: int, datos: MotivoIn, db: Session = Depends(get_db), actor: Actor = Depends(actor_superadmin)
):
    agencia = _agencia_o_404(db, id_agencia)
    sesion, token = soporte.iniciar(db, actor.id, agencia, datos.motivo, actor.ip, actor.user_agent)
    db.commit()
    return {"token": token, "agencia": agencia.slug, "sesion": soporte.vista(sesion)}


@router.post("/soporte/{id_sesion}/escritura")
def habilitar_escritura(
    id_sesion: int, datos: MotivoIn, db: Session = Depends(get_db), actor: Actor = Depends(actor_superadmin)
):
    sesion = _sesion_o_404(db, id_sesion)
    soporte.habilitar_escritura(db, sesion, actor.id, datos.motivo, actor.ip, actor.user_agent)
    db.commit()
    return soporte.vista(sesion)


@router.post("/soporte/{id_sesion}/cerrar")
def cerrar_soporte(id_sesion: int, db: Session = Depends(get_db), actor: Actor = Depends(actor_superadmin)):
    sesion = _sesion_o_404(db, id_sesion)
    soporte.cerrar(db, sesion, actor.id, actor.ip, actor.user_agent)
    db.commit()
    return soporte.vista(sesion)


@router.get("/soporte")
def listar_soporte(
    id_agencia: int | None = None,
    activas: bool = False,
    db: Session = Depends(get_db),
    _actor: Actor = Depends(actor_superadmin),
):
    q = db.query(SesionSoporte)
    if id_agencia:
        q = q.filter(SesionSoporte.id_agencia == id_agencia)
    if activas:
        q = q.filter(SesionSoporte.cerrada_en.is_(None), SesionSoporte.expira_en > reloj.ahora())
    return [soporte.vista(s) for s in q.order_by(SesionSoporte.id_sesion_soporte.desc()).limit(200)]


# ─── Auditoría (solo lectura: no hay PUT ni DELETE) ──────────────────────


def _consulta_auditoria(db: Session, id_agencia, actor_tipo, accion, desde, hasta):
    q = db.query(AuditoriaPlataforma)
    if id_agencia is not None:
        q = q.filter(AuditoriaPlataforma.id_agencia == id_agencia)
    if actor_tipo:
        q = q.filter(AuditoriaPlataforma.actor_tipo == actor_tipo)
    if accion:
        q = q.filter(AuditoriaPlataforma.accion == accion)
    if desde:
        q = q.filter(AuditoriaPlataforma.fecha >= datetime.combine(desde, datetime.min.time()))
    if hasta:
        q = q.filter(AuditoriaPlataforma.fecha < datetime.combine(hasta + timedelta(days=1), datetime.min.time()))
    return q


def _fila_auditoria(a: AuditoriaPlataforma) -> dict:
    return {
        "id": a.id_auditoria,
        "fecha": a.fecha,
        "actor_tipo": a.actor_tipo,
        "actor_id": a.actor_id,
        "id_agencia": a.id_agencia,
        "accion": a.accion,
        "motivo": a.motivo,
        "datos_antes": a.datos_antes,
        "datos_despues": a.datos_despues,
        "ip": a.ip,
        "user_agent": a.user_agent,
        "sesion_soporte_id": a.sesion_soporte_id,
    }


@router.get("/auditoria")
def ver_auditoria(
    id_agencia: int | None = None,
    actor_tipo: str | None = Query(None, pattern="^(superadmin|sistema|stripe|agencia)$"),
    accion: str | None = Query(None, max_length=60),
    desde: date | None = None,
    hasta: date | None = None,
    limit: int = Query(50, ge=1, le=500),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    _actor: Actor = Depends(actor_superadmin),
):
    q = _consulta_auditoria(db, id_agencia, actor_tipo, accion, desde, hasta)
    total = q.count()
    filas = q.order_by(AuditoriaPlataforma.id_auditoria.desc()).offset(offset).limit(limit).all()
    return {"total": total, "items": [_fila_auditoria(a) for a in filas]}


@router.get("/auditoria/csv")
def exportar_auditoria(
    id_agencia: int | None = None,
    actor_tipo: str | None = Query(None, pattern="^(superadmin|sistema|stripe|agencia)$"),
    accion: str | None = Query(None, max_length=60),
    desde: date | None = None,
    hasta: date | None = None,
    db: Session = Depends(get_db),
    _actor: Actor = Depends(actor_superadmin),
):
    import json

    salida = io.StringIO()
    columnas = [
        "id",
        "fecha",
        "actor_tipo",
        "actor_id",
        "id_agencia",
        "accion",
        "motivo",
        "datos_antes",
        "datos_despues",
        "ip",
        "sesion_soporte_id",
    ]
    escritor = csv.DictWriter(salida, fieldnames=columnas, extrasaction="ignore")
    escritor.writeheader()
    q = _consulta_auditoria(db, id_agencia, actor_tipo, accion, desde, hasta)
    for a in q.order_by(AuditoriaPlataforma.id_auditoria).limit(50_000):
        fila = _fila_auditoria(a)
        fila["datos_antes"] = json.dumps(fila["datos_antes"], ensure_ascii=False) if fila["datos_antes"] else ""
        fila["datos_despues"] = json.dumps(fila["datos_despues"], ensure_ascii=False) if fila["datos_despues"] else ""
        # Evita inyección de fórmulas al abrir el CSV en una hoja de cálculo.
        fila = {k: (f"'{v}" if isinstance(v, str) and v[:1] in "=+-@" else v) for k, v in fila.items()}
        escritor.writerow(fila)
    return Response(
        content=salida.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="auditoria-plataforma.csv"'},
    )


# ─── Planes y configuración ───────────────────────────────────────────────


@router.get("/planes")
def listar_planes_admin(db: Session = Depends(get_db), _actor: Actor = Depends(actor_superadmin)):
    return [cobro_stripe.plan_publico(p, con_privados=True) for p in db.query(Plan).order_by(Plan.orden).all()]


@router.put("/planes/{clave}")
def editar_plan(
    clave: str, datos: PlanUpdateIn, db: Session = Depends(get_db), actor: Actor = Depends(actor_superadmin)
):
    plan = db.query(Plan).filter(Plan.clave == clave).first()
    if plan is None:
        raise HTTPException(status_code=404, detail="Plan no encontrado")
    antes = cobro_stripe.plan_publico(plan, con_privados=True)
    cambios = datos.model_dump(exclude_unset=True, exclude={"motivo"})
    if "limites" in cambios:
        if cambios["limites"] is None:
            raise ErrorNegocio(422, "limites_invalidos", "Los límites del plan no pueden quedar vacíos.")
        try:
            cambios["limites"] = validar_limites(cambios["limites"])
        except ValidationError as e:
            raise _error_validacion(e) from e
    for campo, valor in cambios.items():
        setattr(plan, campo, valor)
    auditoria.registrar(
        db,
        accion="planes.editar",
        actor_tipo="superadmin",
        actor_id=actor.id,
        motivo=datos.motivo,
        antes=antes,
        despues=cobro_stripe.plan_publico(plan, con_privados=True),
        ip=actor.ip,
        user_agent=actor.user_agent,
    )
    db.commit()
    return cobro_stripe.plan_publico(plan, con_privados=True)


def _config_out(cfg) -> dict:
    return {
        "trm_referencia": cfg.trm_referencia,
        "datos_pago_manual": dict(cfg.datos_pago_manual or {}),
        "dias_gracia": cfg.dias_gracia,
        "dias_prueba": cfg.dias_prueba,
        "dias_suspension_a_cancelacion": cfg.dias_suspension_a_cancelacion,
        "dias_retencion_post_cancelacion": cfg.dias_retencion_post_cancelacion,
        "dias_sin_verificar": cfg.dias_sin_verificar,
    }


@router.get("/configuracion")
def ver_configuracion(db: Session = Depends(get_db), _actor: Actor = Depends(actor_superadmin)):
    cfg = configuracion(db)
    db.commit()
    return _config_out(cfg)


@router.put("/configuracion")
def editar_configuracion(
    datos: ConfiguracionIn, db: Session = Depends(get_db), actor: Actor = Depends(actor_superadmin)
):
    cfg = configuracion(db)
    antes = _config_out(cfg)
    for campo, valor in datos.model_dump(exclude_unset=True, exclude={"motivo"}).items():
        setattr(cfg, campo, valor if valor is not None or campo != "datos_pago_manual" else {})
    auditoria.registrar(
        db,
        accion="configuracion.editar",
        actor_tipo="superadmin",
        actor_id=actor.id,
        motivo=datos.motivo,
        antes=antes,
        despues=_config_out(cfg),
        ip=actor.ip,
        user_agent=actor.user_agent,
    )
    db.commit()
    return _config_out(cfg)


@router.post("/suscripciones/procesar")
def procesar_ahora(db: Session = Depends(get_db), _actor: Actor = Depends(actor_superadmin)):
    return suscripciones.procesar_todo(db)


# ─── Webhook de Stripe Billing ────────────────────────────────────────────


@router.post("/webhook/stripe", include_in_schema=False)
async def webhook_stripe_billing(request: Request, db: Session = Depends(get_db)):
    """Sin sesión de usuario: la firma (Stripe-Signature +
    STRIPE_BILLING_WEBHOOK_SECRET) es la autenticación."""
    largo = request.headers.get("content-length")
    if largo and largo.isdigit() and int(largo) > WEBHOOK_TAMANO_MAXIMO:
        return JSONResponse(status_code=413, content={"detail": "Cuerpo demasiado grande"})
    cuerpo = b""
    async for parte in request.stream():
        cuerpo += parte
        if len(cuerpo) > WEBHOOK_TAMANO_MAXIMO:
            return JSONResponse(status_code=413, content={"detail": "Cuerpo demasiado grande"})
    if not cobro_stripe.disponible():
        logger.error("Webhook de Stripe Billing recibido sin STRIPE_BILLING_SECRET_KEY")
        return JSONResponse(status_code=503, content={"detail": "Stripe Billing no configurado"})
    try:
        evento = cobro_stripe.proveedor().verificar_webhook(cuerpo, request.headers.get("stripe-signature"))
    except cobro_stripe.NoConfigurado:
        return JSONResponse(status_code=503, content={"detail": "Stripe Billing no configurado"})
    except cobro_stripe.FirmaInvalida:
        logger.warning("Webhook de Stripe Billing rechazado: firma inválida")
        return JSONResponse(status_code=400, content={"detail": "Firma inválida"})
    try:
        resultado = await run_in_threadpool(cobro_stripe.recibir_evento, db, evento)
    except Exception:
        logger.exception("Error procesando el evento %s de Stripe Billing", evento.get("id"))
        # 500: Stripe reintenta; el evento quedó guardado y el proceso
        # periódico también lo reintenta.
        return JSONResponse(status_code=500, content={"detail": "Error procesando el evento"})
    return {"recibido": True, "resultado": resultado}
