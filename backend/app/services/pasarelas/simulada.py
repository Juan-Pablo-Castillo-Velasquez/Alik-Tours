"""Pasarela simulada: el comportamiento de siempre (Nequi, PayPal, PSE y
tarjeta de prueba), sin ningún proveedor real.

Desde dic. 2026 la confirmación instantánea es opcional: solo con
PAGOS_SIMULADOS=true (pruebas, demos) un pago de tarjeta/PayPal se aprueba
al instante y PSE se autoconfirma desde la sesión del cliente. Sin esa
variable (el valor por defecto), todo pago en línea simulado queda
'procesando' hasta que el equipo verifica el dinero y lo confirma: así un
sitio en producción nunca da por pagada una reserva que nadie cobró.
"""

from __future__ import annotations

import os
from decimal import Decimal

from app.services import payment_service
from app.services.pasarelas.base import FirmaInvalida, Pasarela, ResultadoReembolso, SesionPago

_VERDADERO = {"1", "true", "si", "sí", "yes", "on"}


def pagos_simulados_instantaneos() -> bool:
    """True solo si PAGOS_SIMULADOS está explícitamente activado."""
    return os.getenv("PAGOS_SIMULADOS", "false").strip().lower() in _VERDADERO


class SimuladaPasarela(Pasarela):
    nombre = "simulada"

    def decidir(self, codigo_metodo: str, datos) -> tuple[str, bool]:
        """Estado inicial del pago y si la simulación terminará en rechazo.

        Devuelve ('procesando' | 'pagado' | 'rechazado', simular_rechazo)."""
        rechazo = payment_service.debe_simular_rechazo(codigo_metodo, datos)
        if not pagos_simulados_instantaneos() or payment_service.es_pago_asincrono(codigo_metodo):
            return "procesando", rechazo
        return ("rechazado" if rechazo else "pagado"), rechazo

    def requiere_confirmacion_del_equipo(self, codigo_metodo: str) -> bool:
        """Nequi siempre lo confirma un asesor (revisa la transferencia); el
        resto solo cuando los pagos simulados no son instantáneos."""
        return codigo_metodo == "nequi" or not pagos_simulados_instantaneos()

    def crear_sesion_pago(self, pago, reserva, **_kwargs) -> SesionPago:
        return SesionPago(referencia_externa=f"SIM-{pago.id_pago}")

    def verificar_webhook(self, cuerpo: bytes, firma: str | None):
        raise FirmaInvalida("La pasarela simulada no recibe webhooks")

    def reembolsar(self, pago, monto: Decimal, *, motivo: str, clave_idempotencia: str) -> ResultadoReembolso:
        return ResultadoReembolso(referencia_externa=f"SIM-{clave_idempotencia}", estado="completado")
