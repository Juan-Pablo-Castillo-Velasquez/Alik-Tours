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

from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import _estado_vigente, decode_access_token
from app.models.agencia_model import ROL_PLATAFORMA, Agencia
from app.schemas.agencia_schema import AgenciaCreada, AgenciaCreate, AgenciaResponse, AgenciaSuspender
from app.services import plataforma_service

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


@router.get("/agencias", response_model=list[AgenciaResponse])
def listar_agencias(db: Session = Depends(get_db), _sa: int = Depends(require_superadmin)):
    return plataforma_service.listar(db)


@router.post("/agencias", response_model=AgenciaCreada, status_code=201)
def crear_agencia(datos: AgenciaCreate, db: Session = Depends(get_db), _sa: int = Depends(require_superadmin)):
    try:
        agencia, admin = plataforma_service.crear_agencia(db, datos)
    except plataforma_service.ConflictoAgencia as e:
        db.rollback()
        raise HTTPException(status_code=409, detail=str(e)) from e
    return AgenciaCreada(**AgenciaResponse.model_validate(agencia).model_dump(), id_usuario_admin=admin.id_usuario)


@router.get("/agencias/{id_agencia}", response_model=AgenciaResponse)
def obtener_agencia(id_agencia: int, db: Session = Depends(get_db), _sa: int = Depends(require_superadmin)):
    return _agencia_o_404(db, id_agencia)


@router.post("/agencias/{id_agencia}/suspender", response_model=AgenciaResponse)
def suspender_agencia(
    id_agencia: int,
    datos: AgenciaSuspender | None = None,
    db: Session = Depends(get_db),
    _sa: int = Depends(require_superadmin),
):
    agencia = _agencia_o_404(db, id_agencia)
    return plataforma_service.cambiar_estado(db, agencia, "suspendida", datos.motivo if datos else None)


@router.post("/agencias/{id_agencia}/reactivar", response_model=AgenciaResponse)
def reactivar_agencia(id_agencia: int, db: Session = Depends(get_db), _sa: int = Depends(require_superadmin)):
    agencia = _agencia_o_404(db, id_agencia)
    return plataforma_service.cambiar_estado(db, agencia, "activa")
