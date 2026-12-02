"""Capa de pasarelas de pago (Stripe en modo prueba + simulada).

Selección por entorno: PASARELA_PAGOS=stripe|simulada (por defecto
simulada). Con 'stripe' se ofrece "Tarjeta (Stripe)" en el checkout; los
métodos simulados (Nequi, PayPal) siguen disponibles en ambos casos.
Para agregar Wompi o Mercado Pago: una clase que implemente
`Pasarela` (base.py) y su nombre en `obtener_pasarela`.
"""

from __future__ import annotations

import os

from app.services.pasarelas.base import (
    EventoPago,
    FirmaInvalida,
    Pasarela,
    PasarelaError,
    PasarelaNoConfigurada,
    ResultadoReembolso,
    SesionPago,
)
from app.services.pasarelas.simulada import SimuladaPasarela, pagos_simulados_instantaneos
from app.services.pasarelas.stripe_pasarela import StripePasarela

PASARELAS_VALIDAS = ("simulada", "stripe")


def nombre_pasarela_activa() -> str:
    nombre = os.getenv("PASARELA_PAGOS", "simulada").strip().lower()
    return nombre if nombre in PASARELAS_VALIDAS else "simulada"


def stripe_activo() -> bool:
    return nombre_pasarela_activa() == "stripe" and bool(os.getenv("STRIPE_SECRET_KEY", "").strip())


def obtener_pasarela(nombre: str | None = None) -> Pasarela:
    nombre = (nombre or nombre_pasarela_activa()).lower()
    if nombre == "stripe":
        return StripePasarela.desde_entorno()
    return SimuladaPasarela()


__all__ = [
    "EventoPago",
    "FirmaInvalida",
    "Pasarela",
    "PasarelaError",
    "PasarelaNoConfigurada",
    "ResultadoReembolso",
    "SesionPago",
    "SimuladaPasarela",
    "StripePasarela",
    "nombre_pasarela_activa",
    "obtener_pasarela",
    "pagos_simulados_instantaneos",
    "stripe_activo",
]
