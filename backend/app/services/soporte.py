"""Modo soporte: el superadmin entra al panel de una agencia (docs/SAAS-PRODUCTO.md §4.2).

- Token aparte (JWT de acceso con el claim `soporte` = id de la sesión y la
  agencia), 60 minutos, solo lectura por defecto. La escritura se habilita
  con un segundo motivo; desde ahí cada escritura queda como
  `soporte.accion` con `sesion_soporte_id`.
- El estado (solo lectura, cerrada, vencida) vive en `sesiones_soporte`: un
  cambio aplica en la siguiente petición, sin emitir otro token.
- `validar_peticion` lo llama la dependencia global de agencia en cada
  petición que trae un token de soporte.
"""

from __future__ import annotations

from datetime import timedelta

from sqlalchemy.orm import Session

from app.core import reloj
from app.core.errores_negocio import ErrorNegocio
from app.core.security import create_access_token
from app.models.agencia_model import Agencia
from app.models.suscripcion_model import SesionSoporte
from app.services import auditoria

DURACION = timedelta(minutes=60)
METODOS_ESCRITURA = {"POST", "PUT", "PATCH", "DELETE"}


def activa(sesion: SesionSoporte) -> bool:
    return sesion.cerrada_en is None and sesion.expira_en > reloj.ahora()


def iniciar(db: Session, id_superadmin: int, agencia: Agencia, motivo: str, ip: str | None, ua: str | None):
    ahora = reloj.ahora()
    sesion = SesionSoporte(
        id_agencia=agencia.id_agencia,
        id_superadmin=id_superadmin,
        motivo=motivo[:300],
        solo_lectura=True,
        inicio=ahora,
        expira_en=ahora + DURACION,
        ip=(ip or None) and ip[:64],
    )
    db.add(sesion)
    db.flush()
    auditoria.registrar(
        db,
        accion="soporte.iniciar",
        actor_tipo="superadmin",
        actor_id=id_superadmin,
        id_agencia=agencia.id_agencia,
        motivo=motivo,
        despues={"sesion": sesion.id_sesion_soporte, "expira_en": sesion.expira_en, "solo_lectura": True},
        ip=ip,
        user_agent=ua,
        sesion_soporte_id=sesion.id_sesion_soporte,
    )
    token = create_access_token(
        data={
            "sub": str(id_superadmin),
            "roles": ["superadmin"],
            "agencia": agencia.id_agencia,
            "soporte": sesion.id_sesion_soporte,
        },
        expires_delta=DURACION,
    )
    return sesion, token


def _exigir_activa(sesion: SesionSoporte) -> None:
    if not activa(sesion):
        raise ErrorNegocio(409, "transicion_invalida", "La sesión de soporte ya terminó.", estado="cerrada")


def habilitar_escritura(db: Session, sesion: SesionSoporte, id_superadmin: int, motivo: str, ip, ua) -> None:
    _exigir_activa(sesion)
    sesion.solo_lectura = False
    sesion.motivo_escritura = motivo[:300]
    sesion.escritura_habilitada_en = reloj.ahora()
    auditoria.registrar(
        db,
        accion="soporte.escritura",
        actor_tipo="superadmin",
        actor_id=id_superadmin,
        id_agencia=sesion.id_agencia,
        motivo=motivo,
        ip=ip,
        user_agent=ua,
        sesion_soporte_id=sesion.id_sesion_soporte,
    )


def cerrar(db: Session, sesion: SesionSoporte, id_superadmin: int, ip, ua) -> None:
    if sesion.cerrada_en is not None:
        return
    sesion.cerrada_en = min(reloj.ahora(), sesion.expira_en)
    auditoria.registrar(
        db,
        accion="soporte.cerrar",
        actor_tipo="superadmin",
        actor_id=id_superadmin,
        id_agencia=sesion.id_agencia,
        ip=ip,
        user_agent=ua,
        sesion_soporte_id=sesion.id_sesion_soporte,
    )


def validar_peticion(
    db: Session, payload: dict, metodo: str, ruta: str, id_agencia: int, ip: str | None, ua: str | None
) -> None:
    """403 soporte_invalido / soporte_solo_lectura según la sesión."""
    try:
        sesion = db.get(SesionSoporte, int(payload["soporte"]))
    except (TypeError, ValueError):
        sesion = None
    if sesion is None or not activa(sesion) or sesion.id_agencia != id_agencia:
        raise ErrorNegocio(403, "soporte_invalido", "La sesión de soporte venció, se cerró o es de otra agencia.")
    if metodo.upper() not in METODOS_ESCRITURA:
        return
    if sesion.solo_lectura:
        raise ErrorNegocio(
            403,
            "soporte_solo_lectura",
            "Modo soporte en solo lectura: habilita la escritura con un motivo para hacer cambios.",
        )
    auditoria.registrar(
        db,
        accion="soporte.accion",
        actor_tipo="superadmin",
        actor_id=sesion.id_superadmin,
        id_agencia=id_agencia,
        despues={"metodo": metodo.upper(), "ruta": ruta[:200]},
        ip=ip,
        user_agent=ua,
        sesion_soporte_id=sesion.id_sesion_soporte,
    )
    db.commit()


def vista(sesion: SesionSoporte) -> dict:
    return {
        "id": sesion.id_sesion_soporte,
        "id_agencia": sesion.id_agencia,
        "id_superadmin": sesion.id_superadmin,
        "motivo": sesion.motivo,
        "motivo_escritura": sesion.motivo_escritura,
        "solo_lectura": bool(sesion.solo_lectura),
        "inicio": sesion.inicio,
        "expira_en": sesion.expira_en,
        "escritura_habilitada_en": sesion.escritura_habilitada_en,
        "cerrada_en": sesion.cerrada_en,
        "activa": activa(sesion),
    }
