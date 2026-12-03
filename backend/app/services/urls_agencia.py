"""Direcciones públicas del sitio y del panel de cada agencia.

Orden: dominio propio → subdominio <slug>.<DOMINIO_BASE> → FRONTEND_URL con
?agencia=<slug> (el frontend guarda esa agencia y manda X-Agencia).
"""

from __future__ import annotations

import os
from urllib.parse import urlencode

from app.core.config import settings
from app.models.agencia_model import AGENCIA_POR_DEFECTO, Agencia


def frontend_url() -> str:
    return os.getenv("FRONTEND_URL", "http://localhost:5173").rstrip("/")


def url(agencia: Agencia, ruta: str = "/", **params) -> str:
    """URL absoluta de `ruta` en el sitio de la agencia, con `params`."""
    dominio_base = (settings.DOMINIO_BASE or "").strip().lower().lstrip(".")
    if agencia.dominio_personalizado:
        base = f"https://{agencia.dominio_personalizado}"
    elif dominio_base and agencia.id_agencia != AGENCIA_POR_DEFECTO:
        base = f"https://{agencia.slug}.{dominio_base}"
    else:
        base = frontend_url()
        if agencia.id_agencia != AGENCIA_POR_DEFECTO:
            params = {**params, "agencia": agencia.slug}
    consulta = f"?{urlencode(params)}" if params else ""
    return f"{base}{ruta}{consulta}"


def url_suscripcion(agencia: Agencia, **params) -> str:
    return url(agencia, "/admin", modulo="suscripcion", **params)
