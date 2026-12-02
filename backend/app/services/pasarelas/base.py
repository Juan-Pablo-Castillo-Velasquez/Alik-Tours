"""Interfaz común de las pasarelas de pago.

Cada pasarela (simulada, Stripe y, más adelante, Wompi o Mercado Pago)
implementa lo mismo: abrir una sesión de pago para un Pago ya creado,
verificar y traducir sus webhooks a un evento normalizado, y reembolsar.
Las rutas y el ciclo de pago (app/services/ciclo_pago.py) solo conocen
esta interfaz, nunca el SDK de un proveedor.

Montos: el dominio guarda pesos como Decimal (Numeric(14,2)); cada
pasarela convierte a la unidad que pida su proveedor.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import datetime
from decimal import Decimal


class PasarelaError(Exception):
    """Error al hablar con la pasarela (red, credenciales, rechazo de la API)."""


class PasarelaNoConfigurada(PasarelaError):
    """Faltan las llaves de la pasarela en el entorno."""


class FirmaInvalida(PasarelaError):
    """El webhook no viene firmado por la pasarela (o la firma venció)."""


@dataclass
class SesionPago:
    """Lo que necesita el navegador para pagar: una URL a la que redirigir
    (Checkout alojado) o un client_secret (formularios embebidos)."""

    referencia_externa: str
    url: str | None = None
    client_secret: str | None = None


# Tipos normalizados de evento (independientes del proveedor).
EVENTO_APROBADO = "pago_aprobado"
EVENTO_FALLIDO = "pago_fallido"
EVENTO_EXPIRADO = "pago_expirado"
EVENTO_INTENTO_FALLIDO = "intento_fallido"  # el cliente puede reintentar en la misma sesión
EVENTO_REEMBOLSO = "reembolso"
EVENTO_IGNORADO = "ignorado"


@dataclass
class EventoPago:
    id_evento: str
    tipo_original: str
    tipo: str
    id_pago: int | None = None
    id_reserva: int | None = None
    referencia_externa: str | None = None  # sesión de pago (cs_...)
    intento_externo: str | None = None  # cobro (pi_...)
    monto_minimo: int | None = None  # monto cobrado, en la unidad mínima del proveedor
    moneda: str | None = None
    monto_reembolsado_minimo: int | None = None
    referencia_reembolso: str | None = None
    datos: dict = field(default_factory=dict)


@dataclass
class ResultadoReembolso:
    referencia_externa: str
    # 'completado' si la pasarela ya lo confirmó; 'procesando' si llega luego por webhook.
    estado: str


class Pasarela(ABC):
    nombre: str = ""

    @abstractmethod
    def crear_sesion_pago(
        self,
        pago,
        reserva,
        *,
        descripcion: str,
        url_exito: str,
        url_cancelacion: str,
        correo_cliente: str | None = None,
        expira_en: datetime | None = None,
    ) -> SesionPago: ...

    @abstractmethod
    def verificar_webhook(self, cuerpo: bytes, firma: str | None) -> EventoPago:
        """Verifica la firma y traduce el evento. Lanza FirmaInvalida."""

    @abstractmethod
    def reembolsar(self, pago, monto: Decimal, *, motivo: str, clave_idempotencia: str) -> ResultadoReembolso: ...

    def cancelar_sesion(self, referencia_externa: str) -> bool:  # pragma: no cover - opcional por pasarela
        """Cierra una sesión de pago abierta. True si quedó cerrada sin cobro."""
        return False
