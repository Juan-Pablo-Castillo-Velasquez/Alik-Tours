"""Ayudas para las pruebas del negocio SaaS (planes, suscripciones, superadmin)."""

from __future__ import annotations

import hashlib
import hmac
import json
import time
from datetime import datetime

from app.core.agencia import usar_agencia
from app.core.security import create_access_token
from app.models.agencia_model import Agencia
from app.models.auth_model import Rol, UsuarioRol
from app.models.suscripcion_model import Plan, Suscripcion
from app.models.user_model import Usuario
from app.services.cobro_stripe import StripeBilling

SECRETO_WEBHOOK = "whsec_prueba_saas"
AHORA = datetime(2027, 3, 10, 15, 0, 0)


def rol(db, nombre):
    r = db.query(Rol).filter(Rol.nombre_rol == nombre).first()
    if r is None:
        r = Rol(nombre_rol=nombre)
        r._sin_agencia = True
        db.add(r)
        db.flush()
    return r


def usuario(db, agencia, correo, roles, sin_agencia=False):
    """Crea la cuenta y devuelve (usuario, cabeceras con su token)."""
    u = Usuario(
        username=correo.split("@")[0],
        correo_electronico=correo,
        password_hash="x",
        activo=True,
        verificado=True,
        id_agencia=agencia,
    )
    if sin_agencia:
        u._sin_agencia = True
    db.add(u)
    db.flush()
    for nombre in roles:
        db.add(UsuarioRol(id_usuario=u.id_usuario, id_rol=rol(db, nombre).id_rol))
    db.commit()
    datos = {"sub": str(u.id_usuario), "roles": list(roles)}
    if agencia is not None:
        datos["agencia"] = agencia
    return u, {"Authorization": f"Bearer {create_access_token(data=datos)}"}


def plan(db, clave) -> Plan:
    return db.query(Plan).filter(Plan.clave == clave).one()


def agencia_con_plan(db, id_agencia, slug, clave_plan, estado="activa", **campos) -> Suscripcion:
    """Agencia + suscripción creadas directo en la BD (sin pasar por el alta)."""
    if db.get(Agencia, id_agencia) is None:
        db.add(
            Agencia(
                id_agencia=id_agencia,
                slug=slug,
                nombre=slug.replace("-", " ").title(),
                plan=clave_plan,
                email_contacto=f"contacto@{slug}.co",
                estado="suspendida" if estado in ("suspendida", "cancelada") else "activa",
            )
        )
        db.flush()
    with usar_agencia(id_agencia):
        sus = Suscripcion(
            id_agencia=id_agencia,
            id_plan=plan(db, clave_plan).id_plan,
            estado=estado,
            avisos_enviados=[],
            creado_en=campos.pop("creado_en", AHORA),
            **campos,
        )
        db.add(sus)
        db.commit()
    return sus


def cab(slug, headers=None) -> dict:
    return {**(headers or {}), "X-Agencia": slug}


class StripeFalso(StripeBilling):
    """Stripe Billing sin red: la firma del webhook se verifica DE VERDAD
    (HMAC con SECRETO_WEBHOOK); las llamadas a la API quedan registradas."""

    def __init__(self, falla: bool = False):
        super().__init__("sk_test_falso", SECRETO_WEBHOOK)
        self.llamadas: list[tuple[str, dict]] = []
        self.falla = falla

    def _registrar(self, nombre, datos):
        from app.services.cobro_stripe import ErrorProveedor

        self.llamadas.append((nombre, datos))
        if self.falla:
            raise ErrorProveedor("Stripe no respondió")

    def crear_checkout(self, **datos):
        self._registrar("checkout", datos)
        return {"id": "cs_test_123", "url": "https://checkout.stripe.com/c/pay/cs_test_123"}

    def crear_portal(self, **datos):
        self._registrar("portal", datos)
        return "https://billing.stripe.com/p/session/test_123"

    def cambiar_precio(self, **datos):
        self._registrar("cambiar_precio", datos)

    def cancelar_al_final(self, **datos):
        self._registrar("cancelar_al_final", datos)


def firmar(cuerpo: str, secreto: str = SECRETO_WEBHOOK, t: int | None = None) -> str:
    t = int(time.time()) if t is None else t
    firma = hmac.new(secreto.encode(), f"{t}.{cuerpo}".encode(), hashlib.sha256).hexdigest()
    return f"t={t},v1={firma}"


def evento(id_evento: str, tipo: str, objeto: dict, creado: int = 1_700_000_000) -> str:
    return json.dumps({"id": id_evento, "type": tipo, "created": creado, "data": {"object": objeto}})


def enviar_evento(client, cuerpo: str, secreto: str = SECRETO_WEBHOOK):
    return client.post(
        "/api/plataforma/webhook/stripe",
        content=cuerpo,
        headers={"Stripe-Signature": firmar(cuerpo, secreto), "Content-Type": "application/json"},
    )
