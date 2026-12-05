"""Correos del ciclo de suscripción a la agencia (admin).

Son correos de la PLATAFORMA a la agencia (suscripción, pagos manuales,
avisos de prueba): salen con la marca de la plataforma ("AlikTours"), nunca
con la de la agencia ni con la de la agencia 1.

Los correos se ENCOLAN en la sesión de base de datos y salen solo después
del commit (evento after_commit): si la transacción falla, no se avisa de
un cambio que no ocurrió. En producción se envían en un hilo aparte para no
demorar la respuesta; las pruebas ponen ENVIAR_EN_HILO = False.
"""

from __future__ import annotations

import asyncio
import html
import logging
import threading

from sqlalchemy import event
from sqlalchemy.orm import Session

from app.core.agencia import TODAS_LAS_AGENCIAS
from app.models.agencia_model import Agencia
from app.models.auth_model import Rol, UsuarioRol
from app.models.user_model import Usuario

logger = logging.getLogger(__name__)

ENVIAR_EN_HILO = True
_CLAVE = "correos_suscripcion_pendientes"


def destinatarios(db: Session, id_agencia: int) -> list[str]:
    """Correo de contacto de la agencia y, si no hay, sus administradores."""
    agencia = db.get(Agencia, id_agencia)
    if agencia is not None and agencia.email_contacto:
        return [agencia.email_contacto]
    admins = (
        db.query(Usuario.correo_electronico)
        .execution_options(**TODAS_LAS_AGENCIAS)
        .join(UsuarioRol, UsuarioRol.id_usuario == Usuario.id_usuario)
        .join(Rol, Rol.id_rol == UsuarioRol.id_rol)
        .filter(Usuario.id_agencia == id_agencia, Rol.nombre_rol == "admin")
        .order_by(Usuario.id_usuario)
        .all()
    )
    return [c for (c,) in admins if c][:3]


def encolar(db: Session, id_agencia: int, asunto: str, texto: str) -> None:
    for correo in destinatarios(db, id_agencia):
        db.info.setdefault(_CLAVE, []).append((correo, asunto, texto))


def _html(texto: str) -> str:
    parrafos = "".join(f"<p>{html.escape(p)}</p>" for p in texto.split("\n\n") if p.strip())
    return f"<div style='font-family:Arial,sans-serif;font-size:15px;color:#222'>{parrafos}</div>"


def _enviar(correos: list[tuple[str, str, str]]) -> None:
    from app.core.mail import _email_shell, send_email
    from app.services.marca import marca_plataforma, usar_marca

    with usar_marca(marca_plataforma()):
        for destino, asunto, texto in correos:
            resumen = texto.split("\n", 1)[0][:140]
            try:
                asyncio.run(
                    send_email(
                        destino, asunto, texto, _email_shell(html.escape(asunto), html.escape(resumen), _html(texto))
                    )
                )
            except Exception:  # noqa: BLE001 - un correo fallido nunca rompe el flujo
                logger.exception("No se pudo enviar el correo de suscripción '%s'", asunto)


@event.listens_for(Session, "after_commit")
def _despachar(session) -> None:
    pendientes = session.info.pop(_CLAVE, None)
    if not pendientes:
        return
    hilo = threading.Thread(target=_enviar, args=(pendientes,), daemon=True)
    hilo.start()
    if not ENVIAR_EN_HILO:
        # Pruebas: se espera el envío (también si el commit ocurrió dentro
        # del event loop, donde asyncio.run no se puede llamar directo).
        hilo.join()


@event.listens_for(Session, "after_rollback")
def _descartar(session) -> None:
    session.info.pop(_CLAVE, None)
