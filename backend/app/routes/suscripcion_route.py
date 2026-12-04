"""API pública y de la agencia del negocio SaaS (docs/API-SAAS.md §2-5).

- GET  /api/planes, GET /api/agencia/funciones          (públicas)
- GET  /api/registro-agencia/slug-disponible, /legal    (públicas)
- POST /api/registro-agencia                            (pública, 5/h por IP, honeypot)
- /api/mi-suscripcion*                                  (admin de la agencia)
"""

from __future__ import annotations

import os
from datetime import date

from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, Query, Request, UploadFile
from sqlalchemy.orm import Session

from app.core import image_storage
from app.core.agencia import id_agencia_sql
from app.core.archivos_privados import respuesta_archivo_privado
from app.core.database import get_db
from app.core.errores_negocio import ErrorNegocio
from app.core.file_validation import validar_y_leer_archivo
from app.core.security import decode_access_token, require_admin
from app.middlewares.security_middleware import ip_cliente
from app.models.agencia_model import Agencia
from app.models.suscripcion_model import PagoSuscripcion, Plan, SesionSoporte
from app.schemas.agencia_schema import _DOMINIO
from app.schemas.suscripcion_schema import (
    CambiarPlanIn,
    DominioIn,
    MotivoOpcionalIn,
    PagoSuscripcionOut,
    PlanCicloIn,
    RegistroAgenciaIn,
    RegistroAgenciaOut,
)
from app.services import auditoria, cobro_stripe, limites, registro_agencia, suscripciones
from app.services.planes_catalogo import CLAVES_FUNCIONES, configuracion
from app.services.suscripciones import Actor

router = APIRouter(prefix="/api", tags=["Suscripción (SaaS)"])

COMPROBANTES_DIR = os.path.join(
    os.path.dirname(os.path.dirname(__file__)), "static", "uploads", "comprobantes", "suscripciones"
)
# Bajo /uploads/comprobantes: main.py bloquea su acceso público.
COMPROBANTES_PREFIJO = "/uploads/comprobantes/suscripciones"
COMPROBANTE_TIPOS = {"image/jpeg", "image/jpg", "image/png", "application/pdf"}
COMPROBANTE_MAX_BYTES = 5 * 1024 * 1024
MENSAJE_COMPROBANTE = "El comprobante debe ser JPG, PNG o PDF de máximo 5 MB."


def actor_agencia(
    request: Request, authorization: str | None = Header(None), admin_id: int = Depends(require_admin)
) -> Actor:
    payload = decode_access_token((authorization or "").split()[-1]) or {}
    return Actor(
        "superadmin" if payload.get("soporte") else "agencia",
        admin_id,
        ip_cliente(request),
        request.headers.get("user-agent"),
        payload.get("soporte"),
    )


def _agencia(db: Session) -> Agencia:
    agencia = db.get(Agencia, id_agencia_sql())
    if agencia is None:
        raise HTTPException(status_code=404, detail="Agencia no encontrada")
    return agencia


def _mi_suscripcion(db: Session):
    return suscripciones.exigir_de_agencia(db, id_agencia_sql())


def _vista(db: Session, sus) -> dict:
    datos = suscripciones.vista(db, sus)
    if datos["pago_pendiente"] is not None:
        datos["pago_pendiente"] = PagoSuscripcionOut.de(datos["pago_pendiente"]).model_dump()
    return datos


# ─── Públicas ─────────────────────────────────────────────────────────────


@router.get("/planes")
def listar_planes(db: Session = Depends(get_db)):
    cfg = configuracion(db)
    planes = (
        db.query(Plan).filter(Plan.visible.is_(True), Plan.activo.is_(True)).order_by(Plan.orden, Plan.id_plan).all()
    )
    return {
        "planes": [cobro_stripe.plan_publico(p) for p in planes],
        "dias_prueba": cfg.dias_prueba,
        "moneda": "COP",
        "precios_antes_de_iva": True,
        "trm_referencia": cfg.trm_referencia,
        "stripe_disponible": cobro_stripe.disponible(),
    }


@router.get("/agencia/funciones")
def funciones_de_la_agencia(db: Session = Depends(get_db)):
    agencia = _agencia(db)
    estado = limites.estado_plan(db, agencia.id_agencia)
    funciones = {
        clave: (True if estado.sin_limites else bool((estado.limites or {}).get(clave))) for clave in CLAVES_FUNCIONES
    }
    sus = estado.suscripcion
    return {
        "slug": agencia.slug,
        "nombre": agencia.nombre,
        "plan": estado.clave_plan or agencia.plan,
        "estado": sus.estado if sus else agencia.estado,
        "funciones": funciones,
        "mostrar_marca_plataforma": not funciones.get("quitar_marca_plataforma", False),
        "sitio_en_prueba": bool(sus and sus.estado in ("pendiente_verificacion", "prueba")),
    }


@router.get("/registro-agencia/slug-disponible")
def slug_disponible(slug: str = Query("", max_length=60), db: Session = Depends(get_db)):
    return registro_agencia.disponibilidad(db, slug)


@router.get("/registro-agencia/legal")
def versiones_legales():
    return {
        "terminos_version": registro_agencia.TERMINOS_VERSION,
        "tratamiento_datos_version": registro_agencia.TRATAMIENTO_DATOS_VERSION,
        "privacidad_version": registro_agencia.PRIVACIDAD_VERSION,
    }


@router.post("/registro-agencia", response_model=RegistroAgenciaOut, status_code=201)
def registrar_agencia(datos: RegistroAgenciaIn, request: Request, db: Session = Depends(get_db)):
    if datos.sitio_web:
        # Honeypot lleno: un bot. Misma respuesta, nada creado.
        return RegistroAgenciaOut(
            mensaje="Revisa tu correo para verificar la cuenta. Tu prueba de 14 días empieza al verificar.",
            slug=datos.slug or registro_agencia.slugificar(datos.nombre_agencia),
            correo=str(datos.correo).lower(),
            estado="pendiente_verificacion",
        )
    return registro_agencia.registrar(db, datos, ip_cliente(request))


# ─── Mi suscripción (admin de la agencia) ────────────────────────────────


@router.get("/mi-suscripcion")
def ver_mi_suscripcion(db: Session = Depends(get_db), _admin: int = Depends(require_admin)):
    return _vista(db, _mi_suscripcion(db))


@router.get("/mi-suscripcion/pagos", response_model=list[PagoSuscripcionOut])
def mis_pagos(db: Session = Depends(get_db), _admin: int = Depends(require_admin)):
    sus = _mi_suscripcion(db)
    pagos = (
        db.query(PagoSuscripcion)
        .filter(PagoSuscripcion.id_suscripcion == sus.id_suscripcion)
        .order_by(PagoSuscripcion.id_pago_suscripcion.desc())
        .all()
    )
    return [PagoSuscripcionOut.de(p) for p in pagos]


@router.get("/mi-suscripcion/pago-manual")
def datos_pago_manual(
    plan: str = Query(...),
    ciclo: str = Query("mensual", pattern="^(mensual|anual)$"),
    db: Session = Depends(get_db),
    _admin: int = Depends(require_admin),
):
    sus = _mi_suscripcion(db)
    destino = suscripciones._exigir_plan_pagado(db, plan)
    return {
        "plan": destino.clave,
        "ciclo": ciclo,
        "monto_cop": suscripciones.precio(destino, ciclo, sus),
        "datos_pago": dict(configuracion(db).datos_pago_manual or {}),
        "instrucciones": "Paga el valor exacto, guarda el comprobante y repórtalo aquí con la referencia. "
        "Verificamos los pagos en horario hábil.",
    }


@router.post("/mi-suscripcion/pagos-manuales", response_model=PagoSuscripcionOut, status_code=201)
async def reportar_pago_manual(
    plan: str = Form(..., min_length=2, max_length=30),
    ciclo: str = Form("mensual", pattern="^(mensual|anual)$"),
    metodo: str = Form(..., pattern="^(transferencia|nequi)$"),
    referencia: str = Form(..., min_length=3, max_length=80),
    fecha_pago: date | None = Form(None),
    comprobante: UploadFile | None = File(None),
    db: Session = Depends(get_db),
    actor: Actor = Depends(actor_agencia),
):
    from fastapi.concurrency import run_in_threadpool

    referencia_comprobante = None
    if comprobante is not None and comprobante.filename:
        try:
            contenido, extension = await validar_y_leer_archivo(
                comprobante,
                tipos_permitidos=COMPROBANTE_TIPOS,
                mensaje_tipo=MENSAJE_COMPROBANTE,
                tamano_maximo_bytes=COMPROBANTE_MAX_BYTES,
            )
        except HTTPException as e:
            raise ErrorNegocio(422, "comprobante_invalido", MENSAJE_COMPROBANTE) from e
        referencia_comprobante = await run_in_threadpool(
            image_storage.guardar_archivo_privado,
            contenido,
            "comprobantes-suscripcion",
            extension,
            COMPROBANTES_DIR,
            COMPROBANTES_PREFIJO,
        )

    def _guardar():
        sus = _mi_suscripcion(db)
        pago = suscripciones.reportar_pago_manual(
            db,
            sus,
            clave_plan=plan,
            ciclo=ciclo,
            metodo=metodo,
            referencia=referencia.strip(),
            fecha_pago=fecha_pago,
            comprobante_ref=referencia_comprobante,
            actor=actor,
        )
        db.commit()
        db.refresh(pago)
        return PagoSuscripcionOut.de(pago)

    return await run_in_threadpool(_guardar)


@router.post("/mi-suscripcion/checkout")
def iniciar_checkout(datos: PlanCicloIn, db: Session = Depends(get_db), actor: Actor = Depends(actor_agencia)):
    sus = _mi_suscripcion(db)
    agencia = _agencia(db)
    plan = suscripciones._exigir_plan_pagado(db, datos.plan)
    return cobro_stripe.iniciar_checkout(db, sus, agencia, plan, datos.ciclo, agencia.email_contacto)


@router.post("/mi-suscripcion/portal")
def abrir_portal(db: Session = Depends(get_db), _actor: Actor = Depends(actor_agencia)):
    return {"url": cobro_stripe.abrir_portal(_mi_suscripcion(db), _agencia(db))}


@router.post("/mi-suscripcion/cambiar-plan")
def cambiar_mi_plan(datos: CambiarPlanIn, db: Session = Depends(get_db), actor: Actor = Depends(actor_agencia)):
    sus = _mi_suscripcion(db)
    suscripciones.cambiar_plan(db, sus, datos.plan, datos.ciclo, actor)
    db.commit()
    return _vista(db, sus)


@router.post("/mi-suscripcion/cancelar")
def cancelar_mi_suscripcion(
    datos: MotivoOpcionalIn | None = None, db: Session = Depends(get_db), actor: Actor = Depends(actor_agencia)
):
    sus = _mi_suscripcion(db)
    suscripciones.cancelar(db, sus, actor, datos.motivo if datos else None)
    db.commit()
    return _vista(db, sus)


@router.post("/mi-suscripcion/reanudar")
def reanudar_mi_suscripcion(db: Session = Depends(get_db), actor: Actor = Depends(actor_agencia)):
    sus = _mi_suscripcion(db)
    suscripciones.reanudar(db, sus, actor)
    db.commit()
    return _vista(db, sus)


@router.put("/mi-suscripcion/dominio")
def cambiar_dominio(datos: DominioIn, db: Session = Depends(get_db), actor: Actor = Depends(actor_agencia)):
    agencia = _agencia(db)
    dominio = (datos.dominio or "").strip().lower().rstrip(".") or None
    if dominio is not None:
        limites.exigir_verificada(db, agencia.id_agencia)
        limites.exigir_funcion(db, "dominio_propio", agencia.id_agencia)
        if not _DOMINIO.match(dominio):
            raise HTTPException(status_code=422, detail="Dominio inválido (ej. reservas.miagencia.com, sin https://)")
        otra = db.query(Agencia).filter(Agencia.dominio_personalizado == dominio).first()
        if otra is not None and otra.id_agencia != agencia.id_agencia:
            raise HTTPException(status_code=409, detail=f"El dominio {dominio} ya lo usa otra agencia.")
    antes = agencia.dominio_personalizado
    agencia.dominio_personalizado = dominio
    auditoria.registrar(
        db,
        accion="dominio.cambiar",
        actor_tipo=actor.tipo,
        actor_id=actor.id,
        id_agencia=agencia.id_agencia,
        antes={"dominio": antes},
        despues={"dominio": dominio},
        ip=actor.ip,
        user_agent=actor.user_agent,
        sesion_soporte_id=actor.sesion_soporte_id,
    )
    db.commit()
    return {"dominio_personalizado": agencia.dominio_personalizado}


@router.get("/mi-suscripcion/accesos-soporte")
def accesos_de_soporte(db: Session = Depends(get_db), _admin: int = Depends(require_admin)):
    sesiones = (
        db.query(SesionSoporte)
        .filter(SesionSoporte.id_agencia == id_agencia_sql())
        .order_by(SesionSoporte.id_sesion_soporte.desc())
        .limit(100)
        .all()
    )
    return [
        {
            "id": s.id_sesion_soporte,
            "inicio": s.inicio,
            "fin": s.cerrada_en or s.expira_en,
            "expira_en": s.expira_en,
            "solo_lectura": bool(s.solo_lectura),
            "motivo": s.motivo,
            "escritura_habilitada_en": s.escritura_habilitada_en,
        }
        for s in sesiones
    ]


def respuesta_comprobante(pago: PagoSuscripcion):
    if not pago.comprobante_ref:
        raise HTTPException(status_code=404, detail="Este pago no tiene comprobante")
    return respuesta_archivo_privado(
        pago.comprobante_ref,
        directorio_local=COMPROBANTES_DIR,
        prefijo_local=COMPROBANTES_PREFIJO,
        nombre_descarga=f"comprobante-suscripcion-{pago.id_pago_suscripcion}",
    )
