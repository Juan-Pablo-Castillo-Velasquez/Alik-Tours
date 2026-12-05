"""Crea la cuenta de plataforma (superadmin) al arrancar, desde el entorno.

Pensado para hostings sin consola (p. ej. el plan gratis de Render): se
definen SUPERADMIN_CORREO y SUPERADMIN_PASSWORD en el panel del hosting y,
en el siguiente arranque, se crea la cuenta si no existe. Si ya existe no se
toca (la contraseña NO se sobrescribe). Después de crearla conviene borrar
SUPERADMIN_PASSWORD del entorno.
"""

import logging

from app.core.config import settings
from app.core.database import SessionLocal
from app.schemas.user_schema import _validar_password
from app.services.plataforma_service import ConflictoAgencia, crear_superadmin

logger = logging.getLogger(__name__)


def asegurar_superadmin_inicial(session_factory=SessionLocal) -> str:
    """Devuelve qué pasó: 'sin_config', 'creado', 'ya_existe' o 'password_invalida'."""
    correo = (settings.SUPERADMIN_CORREO or "").strip().lower()
    password = settings.SUPERADMIN_PASSWORD or ""
    if not correo or not password:
        return "sin_config"
    try:
        _validar_password(password)
    except ValueError:
        logger.error("SUPERADMIN_PASSWORD no cumple la política de contraseñas; no se creó la cuenta de plataforma.")
        return "password_invalida"
    db = session_factory()
    try:
        crear_superadmin(db, correo, password)
    except ConflictoAgencia:
        db.rollback()
        return "ya_existe"
    finally:
        db.close()
    logger.warning("Cuenta de plataforma creada para %s. Borra SUPERADMIN_PASSWORD del entorno.", correo)
    return "creado"
