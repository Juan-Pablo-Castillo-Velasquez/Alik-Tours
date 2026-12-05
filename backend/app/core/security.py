"""
Módulo de seguridad: autenticación JWT, hashing de contraseñas y autorización.
"""

import hashlib
import secrets
from datetime import UTC, datetime, timedelta

import jwt  # PyJWT (antes python-jose, sin mantenimiento y con avisos de seguridad)
from fastapi import Depends, Header, HTTPException
from jwt import PyJWTError as JWTError
from passlib.context import CryptContext
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password, hashed_password)


def create_access_token(data: dict, expires_delta: timedelta | None = None) -> str:
    to_encode = data.copy()
    expire = datetime.now(UTC) + (expires_delta or timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES))
    to_encode.update({"exp": expire, "type": "access"})
    return jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def create_refresh_token(data: dict) -> str:
    to_encode = data.copy()
    expire = datetime.now(UTC) + timedelta(days=7)
    to_encode.update({"exp": expire, "type": "refresh"})
    return jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def decode_token(token: str) -> dict | None:
    try:
        return jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
    except JWTError:
        return None


def decode_access_token(token: str) -> dict | None:
    """Como decode_token, pero SOLO acepta tokens de acceso. El refresh
    token (7 días) y los de verificación/restablecimiento están firmados con
    la misma clave: sin este chequeo, require_admin/require_empleado los
    aceptaban como si fueran de acceso (un refresh token robado daba una
    semana de acceso al panel)."""
    payload = decode_token(token)
    if payload is None or payload.get("type") != "access" or payload.get("sub") is None:
        return None
    return payload


def _estado_vigente(db, user_id: int) -> tuple[bool, list[str], int | None] | None:
    """(activo, roles, id_agencia) del usuario leídos de la base de datos en
    este momento. Consulta de texto: NO pasa por el filtro de agencia."""
    from sqlalchemy import text

    fila = db.execute(text("SELECT activo, id_agencia FROM usuarios WHERE id_usuario = :uid"), {"uid": user_id}).first()
    if fila is None:
        return None
    roles = [
        r[0]
        for r in db.execute(
            text(
                "SELECT r.nombre_rol FROM roles r JOIN usuarios_roles ur ON r.id_rol = ur.id_rol "
                "WHERE ur.id_usuario = :uid"
            ),
            {"uid": user_id},
        ).all()
    ]
    # NULL (cuentas antiguas) cuenta como activa; SQLite devuelve 0/1.
    return (True if fila[0] is None else bool(fila[0])), roles, fila[1]


def _roles_vigentes(db, user_id: int) -> tuple[bool, list[str]] | None:
    """(activo, roles) del usuario leídos de la base de datos en este
    momento: si a alguien le quitan el rol de admin o desactivan su cuenta,
    deja de tener acceso en la siguiente petición, no cuando expire su token.

    Multi-agencia: una cuenta de OTRA agencia cuenta como inexistente (None)
    aquí; quien necesite distinguir ese caso usa _estado_vigente."""
    from app.core.agencia import usuario_pertenece_a_agencia

    estado = _estado_vigente(db, user_id)
    if estado is None:
        return None
    activo, roles, id_agencia = estado
    if not usuario_pertenece_a_agencia(id_agencia, roles):
        return None
    return activo, roles


def token_de_otra_agencia(payload: dict) -> bool:
    """El token dice ser de una agencia distinta a la de la petición (y no
    es de un superadmin). Los tokens anteriores a multi-agencia no traen la
    agencia: para esos decide la base de datos."""
    from app.core.agencia import id_agencia_actual

    agencia_token = payload.get("agencia")
    actual = id_agencia_actual()
    if agencia_token is None or actual is None or "superadmin" in (payload.get("roles") or []):
        return False
    return agencia_token != actual


def roles_en_agencia(roles, payload: dict | None) -> set[str]:
    """Roles con los que una cuenta actúa DENTRO de una agencia.

    El superadmin administra la plataforma (su propia consola,
    /api/plataforma), no las agencias: en una agencia no tiene ningún rol,
    salvo con un token de "entrar como soporte" (claim `soporte`), con el que
    actúa como admin de esa agencia (en solo lectura salvo que habilite la
    escritura; ver app/services/soporte.py)."""
    efectivos = set(roles or ())
    if ROL_PLATAFORMA_SEGURIDAD in efectivos:
        efectivos.discard(ROL_PLATAFORMA_SEGURIDAD)
        if payload and payload.get("soporte"):
            efectivos.add("admin")
    return efectivos


ROL_PLATAFORMA_SEGURIDAD = "superadmin"


def _exigir_rol(db, authorization: str | None, roles_validos: set[str], mensaje: str) -> int:
    if not authorization:
        raise HTTPException(status_code=401, detail="No autenticado")
    parts = authorization.split()
    if len(parts) != 2 or parts[0].lower() != "bearer":
        raise HTTPException(status_code=401, detail="Token inválido")

    payload = decode_access_token(parts[1])
    if payload is None:
        raise HTTPException(status_code=401, detail="Token expirado o inválido")
    try:
        user_id = int(payload["sub"])
    except (TypeError, ValueError):
        raise HTTPException(status_code=401, detail="Token inválido") from None

    from app.core.agencia import MENSAJE_OTRA_AGENCIA, usuario_pertenece_a_agencia

    if token_de_otra_agencia(payload):
        raise HTTPException(status_code=403, detail=MENSAJE_OTRA_AGENCIA)
    if not roles_validos & roles_en_agencia(payload.get("roles"), payload):
        raise HTTPException(status_code=403, detail=mensaje)
    estado = _estado_vigente(db, user_id)
    if estado is None:
        raise HTTPException(status_code=401, detail="Usuario no encontrado")
    activo, roles, id_agencia = estado
    if not usuario_pertenece_a_agencia(id_agencia, roles):
        raise HTTPException(status_code=403, detail=MENSAJE_OTRA_AGENCIA)
    if not activo:
        raise HTTPException(status_code=403, detail="Esta cuenta está desactivada. Contacta al administrador.")
    if not roles_validos & roles_en_agencia(roles, payload):
        raise HTTPException(status_code=403, detail=mensaje)
    return user_id


def get_user_from_token(token: str) -> int | None:
    payload = decode_token(token)
    if payload is None:
        return None
    # El refresh token tiene la misma clave de firma pero NUNCA debe servir
    # como token de acceso: dura 7 días (contra 30 min del de acceso). Si
    # no se distingue el tipo, un refresh token robado da acceso a la cuenta
    # durante toda una semana. Solo los tokens marcados como "access" valen
    # aquí (Fase H-02 del plan de mejora).
    if payload.get("type") != "access":
        return None
    user_id = payload.get("sub")
    if user_id is None:
        return None
    try:
        return int(user_id)
    except (ValueError, TypeError):
        return None


def generate_token_pair(user_id: int, roles: list[str] | None = None, id_agencia: int | None = None) -> dict:
    """
    Genera access + refresh token.
    Ahora incluye los roles en el payload del JWT.

    Args:
        user_id: ID del usuario
        roles: Lista de nombres de rol (ej. ['admin', 'cliente'])

    Returns:
        Dict con access_token, refresh_token y token_type
    """
    # Nunca uses una lista como valor por defecto (bug clásico de Python: el
    # mismo objeto se reutilizaría en todas las llamadas que no pasen roles).
    if roles is None:
        roles = []
    payload = {
        "sub": str(user_id),
        "roles": roles,  # ← nuevo campo
    }
    # Multi-agencia: el token lleva la agencia de la cuenta y no sirve en
    # otra (ver token_de_otra_agencia). Las cuentas de plataforma no llevan.
    if id_agencia is not None:
        payload["agencia"] = id_agencia
    access_token = create_access_token(data=payload)
    # El refresh token también lleva los roles, para que al renovar una
    # sesión de admin (que decodifica el claim `roles` del JWT) no se
    # pierda el privilegio (Fase H-02 del plan de mejora).
    refresh_token = create_refresh_token(data=payload)

    return {
        "access_token": access_token,
        "refresh_token": refresh_token,
        "token_type": "bearer",
    }


def _agencia_para_token() -> dict:
    """Los enlaces de correo (verificación, recuperación) llevan la agencia
    donde se pidieron: el mismo correo puede tener cuenta en otra agencia."""
    from app.core.agencia import id_agencia_actual

    actual = id_agencia_actual()
    return {} if actual is None else {"agencia": actual}


def _enlace_de_otra_agencia(payload: dict) -> bool:
    from app.core.agencia import id_agencia_actual

    actual = id_agencia_actual()
    return payload.get("agencia") is not None and actual is not None and payload["agencia"] != actual


def create_verification_token(email: str) -> str:
    to_encode = {"email": email, "type": "verification", **_agencia_para_token()}
    expire = datetime.now(UTC) + timedelta(hours=24)
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def verify_verification_token(token: str) -> str | None:
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        if payload.get("type") != "verification" or _enlace_de_otra_agencia(payload):
            return None
        return payload.get("email")
    except JWTError:
        return None


def _huella_password(password_hash: str) -> str:
    return hashlib.sha256((password_hash or "").encode()).hexdigest()[:16]


def create_password_reset_token(email: str, password_hash: str) -> str:
    """Token del enlace "olvidé mi contraseña" (hallazgo de la semana 7 del
    bootcamp). Antes se reutilizaba create_verification_token, así que:
    1) el enlace de "verifica tu correo" también servía para cambiar la
       contraseña (mismo tipo de token), y
    2) el enlace servía varias veces durante 24 h.
    Ahora tiene su propio tipo, vence en 1 hora y lleva una huella del hash
    actual de la contraseña: en cuanto la contraseña cambia, la huella deja
    de coincidir y el enlace ya no sirve (un solo uso)."""
    to_encode = {
        "email": email,
        "type": "password_reset",
        "pwd": _huella_password(password_hash),
        "exp": datetime.now(UTC) + timedelta(hours=1),
        **_agencia_para_token(),
    }
    return jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def verify_password_reset_token(token: str, password_hash_actual_de) -> str | None:
    """Devuelve el correo si el token es de recuperación, no venció y la
    contraseña no ha cambiado desde que se emitió. `password_hash_actual_de`
    recibe el correo y devuelve el hash guardado hoy (o None)."""
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
    except JWTError:
        return None
    if payload.get("type") != "password_reset" or _enlace_de_otra_agencia(payload):
        return None
    email = payload.get("email")
    hash_actual = password_hash_actual_de(email)
    if hash_actual is None or payload.get("pwd") != _huella_password(hash_actual):
        return None
    return email


def generate_verification_code() -> str:
    """Código de 6 dígitos para verificar la cuenta escribiéndolo de vuelta
    en el formulario, sin depender de abrir el enlace del correo en el
    mismo dispositivo (ver a54ac89a1f9b_agregar_codigo_verificacion.py).
    `secrets.randbelow` (no `random`) porque es criptográficamente seguro
    -- el mismo criterio que ya se sigue para tokens de sesión."""
    return f"{secrets.randbelow(1_000_000):06d}"


def hash_verification_code(codigo: str) -> str:
    """Reutiliza el mismo CryptContext (bcrypt) que las contraseñas -- el
    código nunca se guarda en texto plano en la base de datos, igual que
    password_hash."""
    return pwd_context.hash(codigo)


def verify_verification_code(codigo: str, codigo_hash: str) -> bool:
    return pwd_context.verify(codigo, codigo_hash)


def get_current_user(authorization: str | None = None) -> int | None:
    from fastapi import HTTPException

    if not authorization:
        raise HTTPException(status_code=401, detail="No autenticado")
    parts = authorization.split()
    if len(parts) != 2 or parts[0].lower() != "bearer":
        raise HTTPException(status_code=401, detail="Token inválido")
    user_id = get_user_from_token(parts[1])
    if user_id is None:
        raise HTTPException(status_code=401, detail="Token expirado o inválido")
    return user_id


def require_admin(authorization: str | None = Header(None), db: Session = Depends(get_db)) -> int:
    """
    Dependency para endpoints exclusivos de administrador: exige un token
    de ACCESO válido y que el usuario, según la base de datos, siga activo
    y con el rol "admin".
    """
    return _exigir_rol(db, authorization, {"admin"}, "Requiere rol de administrador")


def require_empleado(authorization: str | None = Header(None), db: Session = Depends(get_db)) -> int:
    """
    Dependency para endpoints que pueden usar un administrador o un empleado
    ("asesor"): mismas comprobaciones que require_admin con cualquiera de
    los dos roles.
    """
    return _exigir_rol(db, authorization, {"admin", "empleado"}, "Requiere rol de administrador o empleado")
