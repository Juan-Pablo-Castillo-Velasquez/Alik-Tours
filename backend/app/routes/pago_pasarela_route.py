"""Pagos con pasarela (Stripe Checkout), su webhook y los reembolsos.

- GET  /api/pagos/configuracion            público: pasarela activa + llave publicable
- POST /api/reservas/{id}/pagar/pasarela   cliente dueño: abre la sesión de pago
- POST /api/pagos/webhook/stripe           Stripe: sin sesión, con firma obligatoria
- GET  /api/reembolsos                     admin: reembolsos registrados
- POST /api/reembolsos/{id}/ejecutar       admin: devuelve el dinero (Stripe) o lo marca hecho
- GET  /api/pagos/{id}/reembolsos          admin: lo reembolsado y lo disponible de un pago
- POST /api/pagos/{id}/reembolsos          admin: registra un reembolso total o parcial

Este router se registra ANTES que reserva_route para que
/api/pagos/configuracion no choque con /api/pagos/{pago_id}.
"""

from __future__ import annotations

import logging
import os
import uuid

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.core.agencia import fijar_agencia
from app.core.database import get_db
from app.core.deps import exigir_propietario_o_admin, get_usuario_verificado
from app.core.security import require_admin
from app.models.pago_pasarela_model import Reembolso
from app.models.reserva_model import MetodoPago, Pago
from app.models.user_model import Usuario
from app.schemas.reserva_schema import (
    ConfiguracionPagosResponse,
    CrearReembolsoRequest,
    EjecutarReembolsoRequest,
    PagarPasarelaRequest,
    PagarPasarelaResponse,
    PagoResponse,
    ReembolsoResponse,
    ResumenReembolsoPago,
)
from app.services import ciclo_pago, limites
from app.services.ciclo_pago import ErrorCobro
from app.services.pago_estado_service import cambiar_estado_pago
from app.services.pasarelas import (
    FirmaInvalida,
    PasarelaError,
    PasarelaNoConfigurada,
    StripePasarela,
    obtener_pasarela,
    stripe_activo,
)
from app.services.webhook_pagos import agencia_del_evento, procesar_evento

router = APIRouter(prefix="/api", tags=["Pagos con pasarela"])
logger = logging.getLogger(__name__)

# Los eventos de Stripe pesan pocos KB; se corta todo lo que pase de esto
# antes de leerlo completo (el webhook no tiene sesión ni límite por usuario).
WEBHOOK_TAMANO_MAXIMO_BYTES = 256 * 1024
CODIGO_METODO_STRIPE = "stripe"


def _frontend_url() -> str:
    return os.getenv("FRONTEND_URL", "http://localhost:5173").rstrip("/")


@router.get("/pagos/configuracion", response_model=ConfiguracionPagosResponse)
def configuracion_pagos(db: Session = Depends(get_db)):
    """Qué pasarela está activa. Solo la llave PUBLICABLE (pk_...). Si el
    plan de la agencia no incluye Stripe, se informa la simulada."""
    if stripe_activo() and limites.tiene_funcion(db, "pasarela_stripe"):
        return ConfiguracionPagosResponse(
            pasarela="stripe", stripe_publishable_key=os.getenv("STRIPE_PUBLISHABLE_KEY", "").strip() or None
        )
    return ConfiguracionPagosResponse(pasarela="simulada")


def _metodo_stripe(db: Session) -> MetodoPago:
    metodo = db.query(MetodoPago).filter(MetodoPago.codigo == CODIGO_METODO_STRIPE).first()
    if metodo is None:
        metodo = MetodoPago(nombre_metodo="Tarjeta (Stripe)", codigo=CODIGO_METODO_STRIPE)
        db.add(metodo)
        db.flush()
    return metodo


@router.post("/reservas/{reserva_id}/pagar/pasarela", response_model=PagarPasarelaResponse)
def pagar_con_pasarela(
    reserva_id: int,
    data: PagarPasarelaRequest,
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(get_usuario_verificado),
    authorization: str | None = Header(None),
):
    """Abre una sesión de Stripe Checkout para pagar la reserva. El monto lo
    calcula el backend; el pago queda 'procesando' y solo el webhook
    firmado de Stripe lo aprueba."""
    if not stripe_activo():
        raise HTTPException(status_code=409, detail="El pago con tarjeta en línea no está disponible en este momento")
    limites.exigir_funcion(db, "pasarela_stripe")
    reserva = ciclo_pago.bloquear_reserva(db, reserva_id)
    if not reserva:
        raise HTTPException(status_code=404, detail="Reserva no encontrada")
    exigir_propietario_o_admin(current_user, reserva.id_cliente, authorization)
    try:
        ciclo_pago.exigir_reserva_pagable(reserva)
        if ciclo_pago.existe_pago_abierto(reserva):
            raise ErrorCobro(
                409,
                "Ya hay un pago en proceso para esta reserva. Espera a que se confirme antes de intentar de nuevo.",
            )
        monto, concepto = ciclo_pago.monto_a_cobrar(reserva, data.tipo_pago)
    except ErrorCobro as e:
        db.rollback()
        raise HTTPException(status_code=e.status_code, detail=e.detail) from e

    pago = Pago(
        id_reserva=reserva.id_reserva,
        id_metodo_pago=_metodo_stripe(db).id_metodo,
        monto=monto,
        referencia=f"PAY-{uuid.uuid4().hex[:10].upper()}",
        estado="pendiente",
        pasarela="stripe",
    )
    db.add(pago)
    db.flush()
    cliente = reserva.cliente
    retorno = f"{_frontend_url()}/pago/resultado?pago={pago.id_pago}"
    try:
        sesion = obtener_pasarela("stripe").crear_sesion_pago(
            pago,
            reserva,
            descripcion=f"Reserva #{reserva.id_reserva} — pago {concepto}",
            url_exito=retorno,
            url_cancelacion=f"{retorno}&cancelado=1",
            correo_cliente=getattr(cliente, "correo", None),
            expira_en=reserva.expira_en if reserva.estado == "pendiente" else None,
        )
    except PasarelaError as e:
        db.rollback()
        raise HTTPException(
            status_code=502, detail="No pudimos conectar con la pasarela de pagos. Intenta de nuevo en unos minutos."
        ) from e
    pago.referencia_externa = sesion.referencia_externa[:255]
    cambiar_estado_pago(db, pago, reserva, "procesando", "")
    db.commit()
    db.refresh(pago)
    ciclo_pago.invalidar_caches_reservas()
    return PagarPasarelaResponse(pago=pago, url=sesion.url)


@router.post("/pagos/{pago_id}/cancelar-sesion", response_model=PagoResponse)
def cancelar_sesion_de_pago(
    pago_id: int,
    db: Session = Depends(get_db),
    current_user: Usuario = Depends(get_usuario_verificado),
    authorization: str | None = Header(None),
):
    """El cliente volvió de Stripe sin pagar ("Volver"): se cierra la sesión
    en Stripe y, solo si Stripe confirma que quedó cerrada sin cobro, el
    pago pasa a 'cancelado' para poder intentar de nuevo."""
    pago, reserva = ciclo_pago.bloquear_pago_y_su_reserva(db, pago_id)
    if not pago or not reserva:
        raise HTTPException(status_code=404, detail="Pago no encontrado")
    exigir_propietario_o_admin(current_user, reserva.id_cliente, authorization)
    if pago.pasarela != "stripe" or pago.estado not in ciclo_pago.PAGOS_ABIERTOS:
        db.rollback()
        return pago
    try:
        cerrada = obtener_pasarela("stripe").cancelar_sesion(pago.referencia_externa or "")
    except PasarelaError:
        cerrada = False
    if not cerrada:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="No pudimos cerrar el pago en la pasarela: si ya pagaste, la confirmación llegará en unos minutos.",
        )
    cambiar_estado_pago(
        db, pago, reserva, "cancelado", f"Pago #{pago.id_pago}: el cliente salió de la pasarela sin pagar"
    )
    db.commit()
    db.refresh(pago)
    ciclo_pago.invalidar_caches_reservas()
    return pago


@router.post("/pagos/webhook/stripe", include_in_schema=False)
async def webhook_stripe(request: Request, db: Session = Depends(get_db)):
    """Webhook de Stripe. Sin autenticación de usuario: la firma
    (Stripe-Signature + STRIPE_WEBHOOK_SECRET) es la autenticación."""
    largo = request.headers.get("content-length")
    if largo and largo.isdigit() and int(largo) > WEBHOOK_TAMANO_MAXIMO_BYTES:
        return JSONResponse(status_code=413, content={"detail": "Cuerpo demasiado grande"})
    cuerpo = b""
    async for parte in request.stream():
        cuerpo += parte
        if len(cuerpo) > WEBHOOK_TAMANO_MAXIMO_BYTES:
            return JSONResponse(status_code=413, content={"detail": "Cuerpo demasiado grande"})
    try:
        pasarela = StripePasarela.desde_entorno()
        evento = pasarela.verificar_webhook(cuerpo, request.headers.get("stripe-signature"))
    except PasarelaNoConfigurada:
        logger.error("Webhook de Stripe recibido sin STRIPE_SECRET_KEY/STRIPE_WEBHOOK_SECRET configuradas")
        return JSONResponse(status_code=503, content={"detail": "Pasarela no configurada"})
    except FirmaInvalida:
        logger.warning("Webhook de Stripe rechazado: firma inválida")
        return JSONResponse(status_code=400, content={"detail": "Firma inválida"})

    try:
        # La agencia sale del pago, no de la cabecera ni del dominio (Stripe
        # llama siempre a la misma URL): se fija para todo lo que sigue
        # (caché, notificaciones, facturación).
        agencia = await run_in_threadpool(agencia_del_evento, db, "stripe", evento)
        if agencia is not None:
            fijar_agencia(agencia)
        resultado = await run_in_threadpool(procesar_evento, db, "stripe", evento)
    except Exception:
        db.rollback()
        logger.exception("Error procesando el evento %s de Stripe", evento.id_evento)
        # 500: Stripe reintenta; como no se guardó el id, el reintento aplica todo.
        return JSONResponse(status_code=500, content={"detail": "Error procesando el evento"})

    if resultado.resultado != "duplicado":
        ciclo_pago.invalidar_caches_reservas()
    if resultado.reserva_confirmada is not None:
        from app.routes.reserva_route import _notificar_confirmacion

        _notificar_confirmacion(resultado.reserva_confirmada)
    return {"recibido": True, "resultado": resultado.resultado}


# ===================== REEMBOLSOS (admin) =====================


@router.get("/reembolsos", response_model=list[ReembolsoResponse])
def listar_reembolsos(
    estado: str | None = Query(None, pattern="^(pendiente|procesando|completado|fallido)$"),
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
    admin_id: int = Depends(require_admin),
):
    q = db.query(Reembolso)
    if estado:
        q = q.filter(Reembolso.estado == estado)
    return q.order_by(Reembolso.id_reembolso.desc()).offset(skip).limit(limit).all()


def _resumen_reembolso(db: Session, pago: Pago) -> dict:
    reembolsos = (
        db.query(Reembolso).filter(Reembolso.id_pago == pago.id_pago).order_by(Reembolso.id_reembolso.desc()).all()
    )
    ya = ciclo_pago.total_reembolsado(db, pago)
    disponible = ciclo_pago.dinero(pago.monto) - ya if pago.estado == "pagado" else ciclo_pago.dinero(0)
    return {
        "id_pago": pago.id_pago,
        "monto_pago": float(pago.monto),
        "reembolsado": float(ya),
        "disponible": float(max(disponible, ciclo_pago.dinero(0))),
        "reembolsos": reembolsos,
    }


@router.get("/pagos/{pago_id}/reembolsos", response_model=ResumenReembolsoPago)
def resumen_reembolsos_pago(pago_id: int, db: Session = Depends(get_db), admin_id: int = Depends(require_admin)):
    pago = db.query(Pago).filter(Pago.id_pago == pago_id).first()
    if not pago:
        raise HTTPException(status_code=404, detail="Pago no encontrado")
    return _resumen_reembolso(db, pago)


@router.post("/pagos/{pago_id}/reembolsos", response_model=ReembolsoResponse, status_code=201)
def crear_reembolso(
    pago_id: int,
    data: CrearReembolsoRequest,
    db: Session = Depends(get_db),
    admin_id: int = Depends(require_admin),
):
    """Registra un reembolso (total o parcial) de un pago aprobado. Queda
    'pendiente' hasta que se ejecuta (POST /reembolsos/{id}/ejecutar): por
    Stripe si el pago fue con Stripe, o con la referencia de la transferencia.
    Si con él el pago queda devuelto por completo, se emite pago_reversado
    (la facturación emite la nota crédito)."""
    pago, _reserva = ciclo_pago.bloquear_pago_y_su_reserva(db, pago_id)
    if not pago:
        raise HTTPException(status_code=404, detail="Pago no encontrado")
    admin = db.query(Usuario).filter(Usuario.id_usuario == admin_id).first()
    try:
        reembolso = ciclo_pago.reembolsar_pago(
            db, pago, data.monto, data.motivo, id_empleado=admin.id_empleado if admin else None
        )
    except ErrorCobro as e:
        db.rollback()
        raise HTTPException(status_code=e.status_code, detail=e.detail) from e
    db.commit()
    db.refresh(reembolso)
    ciclo_pago.invalidar_caches_reservas()
    return reembolso


@router.post("/reembolsos/{id_reembolso}/ejecutar", response_model=ReembolsoResponse)
def ejecutar_reembolso(
    id_reembolso: int,
    data: EjecutarReembolsoRequest,
    db: Session = Depends(get_db),
    admin_id: int = Depends(require_admin),
):
    """Devuelve el dinero: por Stripe si el pago fue con Stripe; si no, el
    equipo ya hizo la transferencia y aquí deja la referencia."""
    reembolso = db.query(Reembolso).filter(Reembolso.id_reembolso == id_reembolso).with_for_update().first()
    if not reembolso:
        raise HTTPException(status_code=404, detail="Reembolso no encontrado")
    if reembolso.estado not in ("pendiente", "fallido"):
        raise HTTPException(status_code=409, detail=f"Este reembolso ya está '{reembolso.estado}'")
    pago = reembolso.pago
    admin = db.query(Usuario).filter(Usuario.id_usuario == admin_id).first()
    reembolso.id_empleado_responsable = admin.id_empleado if admin else None
    if pago.pasarela == "stripe":
        try:
            resultado = obtener_pasarela("stripe").reembolsar(
                pago,
                reembolso.monto,
                motivo=reembolso.motivo,
                clave_idempotencia=f"alik-reembolso-{reembolso.id_reembolso}",
            )
        except PasarelaError as e:
            db.rollback()
            raise HTTPException(
                status_code=502, detail="La pasarela no pudo hacer el reembolso. Intenta de nuevo."
            ) from e
        reembolso.estado = resultado.estado
        reembolso.referencia_externa = resultado.referencia_externa[:255]
    else:
        if not data.referencia:
            raise HTTPException(
                status_code=422, detail="Escribe la referencia de la transferencia con la que devolviste el dinero"
            )
        reembolso.estado = "completado"
        reembolso.referencia_externa = data.referencia
    if reembolso.estado == "completado":
        reembolso.fecha_resolucion = ciclo_pago.ahora_utc()
    db.commit()
    db.refresh(reembolso)
    return reembolso
