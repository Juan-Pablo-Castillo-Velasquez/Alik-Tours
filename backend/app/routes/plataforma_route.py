"""Plataforma multi-agencia: gestión de agencias (solo superadmin).

- GET  /api/plataforma/agencias                    lista todas las agencias
- POST /api/plataforma/agencias                    crea una agencia (sitio base y su admin)
- GET  /api/plataforma/agencias/{id}               detalle
- POST /api/plataforma/agencias/{id}/suspender     la deja sin servicio (403 en su sitio y API)
- POST /api/plataforma/agencias/{id}/reactivar

Estas rutas siguen respondiendo aunque la agencia resuelta para la petición
esté suspendida (ver _RUTAS_SIN_BLOQUEO en app/core/agencia.py). La interfaz
y el alta pública de agencias los construye el equipo de planes/suscripciones.
"""

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request
from sqlalchemy.orm import Session

from app.core.agencia import TODAS_LAS_AGENCIAS
from app.core.database import get_db
from app.core.security import _estado_vigente, decode_access_token
from app.middlewares.security_middleware import ip_cliente
from app.models.agencia_model import ROL_PLATAFORMA, Agencia
from app.models.suscripcion_model import Suscripcion
from app.schemas.agencia_schema import AgenciaCreada, AgenciaCreate, AgenciaResponse
from app.schemas.suscripcion_schema import MotivoIn
from app.services import plataforma_service, suscripciones
from app.services.suscripciones import Actor

router = APIRouter(prefix="/api/plataforma", tags=["Plataforma"])


def require_superadmin(authorization: str | None = Header(None), db: Session = Depends(get_db)) -> int:
    """Exige un token de acceso de una cuenta activa con el rol superadmin
    según la base de datos (no basta con lo que diga el token)."""
    if not authorization:
        raise HTTPException(status_code=401, detail="No autenticado")
    partes = authorization.split()
    if len(partes) != 2 or partes[0].lower() != "bearer":
        raise HTTPException(status_code=401, detail="Token inválido")
    payload = decode_access_token(partes[1])
    if payload is None:
        raise HTTPException(status_code=401, detail="Token expirado o inválido")
    if payload.get("soporte"):
        # Un token de "entrar como soporte" solo sirve dentro de la agencia.
        raise HTTPException(status_code=403, detail="Una sesión de soporte no puede usar la consola de la plataforma")
    try:
        user_id = int(payload["sub"])
    except (TypeError, ValueError):
        raise HTTPException(status_code=401, detail="Token inválido") from None
    estado = _estado_vigente(db, user_id)
    if estado is None:
        raise HTTPException(status_code=401, detail="Usuario no encontrado")
    activo, roles, _id_agencia = estado
    if not activo:
        raise HTTPException(status_code=403, detail="Esta cuenta está desactivada. Contacta al administrador.")
    if ROL_PLATAFORMA not in roles:
        raise HTTPException(status_code=403, detail="Requiere rol de superadministrador de la plataforma")
    return user_id


def _agencia_o_404(db: Session, id_agencia: int) -> Agencia:
    agencia = db.get(Agencia, id_agencia)
    if agencia is None:
        raise HTTPException(status_code=404, detail="Agencia no encontrada")
    return agencia


def _con_suscripcion(db: Session, agencia: Agencia, sus=None) -> dict:
    sus = sus if sus is not None else suscripciones.de_agencia(db, agencia.id_agencia)
    datos = AgenciaResponse.model_validate(agencia).model_dump()
    datos["suscripcion"] = (
        {
            "estado": sus.estado,
            "plan": sus.plan.clave if sus.plan else None,
            "ciclo": sus.ciclo,
            "metodo_cobro": sus.metodo_cobro,
            "prueba_fin": sus.prueba_fin,
            "periodo_fin": sus.periodo_fin,
            "gracia_hasta": sus.gracia_hasta,
            "cancelar_al_final_periodo": bool(sus.cancelar_al_final_periodo),
            "extensiones_prueba": sus.extensiones_prueba or 0,
        }
        if sus is not None
        else None
    )
    return datos


@router.get("/agencias")
def listar_agencias(
    estado: str | None = Query(None, max_length=25),
    plan: str | None = Query(None, max_length=30),
    metodo: str | None = Query(None, pattern="^(stripe|manual)$"),
    q: str | None = Query(None, max_length=100),
    db: Session = Depends(get_db),
    _sa: int = Depends(require_superadmin),
):
    """Agencias con su suscripción. Filtros: estado y método de la
    suscripción, plan y texto (nombre, slug, dominio o correo)."""
    subs = {s.id_agencia: s for s in db.query(Suscripcion).execution_options(**TODAS_LAS_AGENCIAS).all()}
    salida = []
    texto = (q or "").strip().lower()
    for agencia in plataforma_service.listar(db):
        sus = subs.get(agencia.id_agencia)
        if estado and (sus.estado if sus else agencia.estado) != estado:
            continue
        if plan and (sus.plan.clave if sus and sus.plan else agencia.plan) != plan:
            continue
        if metodo and (sus is None or sus.metodo_cobro != metodo):
            continue
        if texto and not any(
            texto in (v or "").lower()
            for v in (agencia.nombre, agencia.slug, agencia.dominio_personalizado, agencia.email_contacto)
        ):
            continue
        salida.append(_con_suscripcion(db, agencia, sus))
    return salida


@router.post("/agencias", response_model=AgenciaCreada, status_code=201)
def crear_agencia(datos: AgenciaCreate, db: Session = Depends(get_db), _sa: int = Depends(require_superadmin)):
    try:
        agencia, admin = plataforma_service.crear_agencia(db, datos)
    except plataforma_service.ConflictoAgencia as e:
        db.rollback()
        raise HTTPException(status_code=409, detail=str(e)) from e
    return AgenciaCreada(**AgenciaResponse.model_validate(agencia).model_dump(), id_usuario_admin=admin.id_usuario)


@router.get("/agencias/{id_agencia}")
def obtener_agencia(id_agencia: int, db: Session = Depends(get_db), _sa: int = Depends(require_superadmin)):
    return _con_suscripcion(db, _agencia_o_404(db, id_agencia))


def actor_superadmin(request: Request, sa: int = Depends(require_superadmin)) -> Actor:
    return Actor("superadmin", sa, ip_cliente(request), request.headers.get("user-agent"))


@router.post("/agencias/{id_agencia}/suspender")
def suspender_agencia(
    id_agencia: int,
    datos: MotivoIn,
    db: Session = Depends(get_db),
    actor: Actor = Depends(actor_superadmin),
):
    """Motivo obligatorio. Con suscripción: pasa por el ciclo (auditado,
    correo, un pago no la levanta). Sin suscripción (agencias anteriores al
    SaaS): solo cambia el estado de la agencia."""
    agencia = _agencia_o_404(db, id_agencia)
    sus = suscripciones.de_agencia(db, id_agencia)
    if sus is None:
        plataforma_service.cambiar_estado(db, agencia, "suspendida", datos.motivo)
    else:
        suscripciones.suspender(db, sus, actor, datos.motivo)
        db.commit()
    db.refresh(agencia)
    return _con_suscripcion(db, agencia)


@router.post("/agencias/{id_agencia}/reactivar")
def reactivar_agencia(
    id_agencia: int,
    datos: MotivoIn,
    db: Session = Depends(get_db),
    actor: Actor = Depends(actor_superadmin),
):
    agencia = _agencia_o_404(db, id_agencia)
    sus = suscripciones.de_agencia(db, id_agencia)
    if sus is None:
        plataforma_service.cambiar_estado(db, agencia, "activa")
    else:
        suscripciones.reactivar(db, sus, actor, datos.motivo)
        db.commit()
    db.refresh(agencia)
    return _con_suscripcion(db, agencia)
