"""Registro de auditoría de la plataforma (solo inserción).

- `registrar(...)` agrega una fila; la confirma quien hace commit (así la
  auditoría queda en la misma transacción que el cambio que describe).
- Los secretos nunca se guardan: claves que parecen secretos se enmascaran
  en `datos_antes` / `datos_despues`.
- El ORM rechaza modificar o borrar filas (evento before_flush). En
  PostgreSQL además lo impide un trigger (migración b7d3e9f1a2c4).
"""

from __future__ import annotations

from datetime import date, datetime
from typing import Any

from sqlalchemy import event
from sqlalchemy.orm import Session

from app.core import reloj
from app.models.suscripcion_model import AuditoriaPlataforma

_PALABRAS_SECRETAS = ("password", "secret", "token", "clave_api", "api_key", "llave", "certificado", "pin")


def _es_secreto(nombre: str) -> bool:
    nombre = nombre.lower()
    return any(p in nombre for p in _PALABRAS_SECRETAS)


def enmascarar(datos: Any) -> Any:
    """Copia de `datos` apta para JSON y sin secretos."""
    if isinstance(datos, dict):
        return {k: ("***" if _es_secreto(str(k)) and v else enmascarar(v)) for k, v in datos.items()}
    if isinstance(datos, list | tuple):
        return [enmascarar(v) for v in datos]
    if isinstance(datos, datetime | date):
        return datos.isoformat()
    return datos


def registrar(
    db: Session,
    *,
    accion: str,
    actor_tipo: str,
    actor_id: int | None = None,
    id_agencia: int | None = None,
    motivo: str | None = None,
    antes: dict | None = None,
    despues: dict | None = None,
    ip: str | None = None,
    user_agent: str | None = None,
    sesion_soporte_id: int | None = None,
) -> AuditoriaPlataforma:
    fila = AuditoriaPlataforma(
        fecha=reloj.ahora(),
        accion=accion,
        actor_tipo=actor_tipo,
        actor_id=actor_id,
        id_agencia=id_agencia,
        motivo=(motivo or None) and motivo[:300],
        datos_antes=enmascarar(antes) if antes is not None else None,
        datos_despues=enmascarar(despues) if despues is not None else None,
        ip=(ip or None) and ip[:64],
        user_agent=(user_agent or None) and user_agent[:300],
        sesion_soporte_id=sesion_soporte_id,
    )
    db.add(fila)
    return fila


class AuditoriaInmutable(Exception):
    """Intento de modificar o borrar un registro de auditoría."""


@event.listens_for(Session, "before_flush")
def _solo_insercion(session, _contexto, _instancias) -> None:
    for obj in list(session.dirty) + list(session.deleted):
        if isinstance(obj, AuditoriaPlataforma) and (obj in session.deleted or session.is_modified(obj)):
            raise AuditoriaInmutable("La auditoría de la plataforma es de solo inserción")
