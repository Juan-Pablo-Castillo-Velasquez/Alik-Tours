"""Conectores con el proveedor tecnológico de facturación electrónica.

La validación previa de la DIAN, la firma digital, el XML UBL y el CUFE/CUDE
los resuelve un proveedor tecnológico habilitado (o el software propio
habilitado ante la DIAN). Esta capa aísla al resto del sistema de cuál sea:
para conectar uno real se implementa `ProveedorFacturacion` y se registra en
PROVEEDORES; nada más cambia.

`ProveedorSimulado` NO envía nada a la DIAN ni genera CUFE: devuelve una
referencia interna "SIM-..." para trazabilidad. Todo documento que emite
queda marcado como de prueba, sin validez ante la DIAN.
"""

from __future__ import annotations

import hashlib
import json
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from decimal import Decimal

LEYENDA_PRUEBA = "Documento de prueba — sin validez ante la DIAN"


class ErrorProveedor(Exception):
    """El proveedor no respondió o devolvió un error técnico (reintentable)."""


@dataclass
class ResultadoProveedor:
    # emitida | aceptada | rechazada
    estado: str
    cufe: str | None = None
    mensaje: str = ""
    respuesta: dict = field(default_factory=dict)
    xml_url: str | None = None
    pdf_url: str | None = None


class ProveedorFacturacion(ABC):
    nombre: str = ""
    # True: sus documentos nunca tienen validez ante la DIAN.
    es_simulado: bool = False

    @abstractmethod
    def emitir(self, documento: dict) -> ResultadoProveedor:
        """Envía una factura (payload neutral, ver servicio._payload)."""

    @abstractmethod
    def consultar_estado(self, documento: dict) -> ResultadoProveedor:
        """Consulta el estado de un documento ya enviado."""

    @abstractmethod
    def nota_credito(self, documento: dict, factura_origen: dict) -> ResultadoProveedor:
        """Envía una nota crédito que referencia la factura de origen."""


def _referencia_simulada(documento: dict) -> str:
    huella = json.dumps(
        {k: documento.get(k) for k in ("numero", "tipo", "total", "fecha_emision")}, sort_keys=True, default=str
    )
    return "SIM-" + hashlib.sha256(huella.encode()).hexdigest()[:16].upper()


class ProveedorSimulado(ProveedorFacturacion):
    nombre = "simulado"
    es_simulado = True

    def _validar(self, documento: dict) -> str | None:
        if not documento.get("numero"):
            return "El documento no tiene número"
        if not documento.get("lineas"):
            return "El documento no tiene líneas"
        suma = (
            Decimal(str(documento["subtotal"]))
            + Decimal(str(documento["iva"]))
            + Decimal(str(documento.get("valor_terceros") or 0))
        )
        if suma != Decimal(str(documento["total"])):
            return "Los totales no cuadran (subtotal + IVA + terceros ≠ total)"
        if not (documento.get("adquirente") or {}).get("numero_documento"):
            return "Falta la identificación del adquirente"
        return None

    def _resultado(self, documento: dict) -> ResultadoProveedor:
        error = self._validar(documento)
        if error:
            return ResultadoProveedor(estado="rechazada", mensaje=error, respuesta={"simulado": True, "error": error})
        return ResultadoProveedor(
            estado="emitida",
            cufe=None,  # nunca un CUFE inventado
            mensaje=LEYENDA_PRUEBA,
            respuesta={
                "simulado": True,
                "referencia_simulada": _referencia_simulada(documento),
                "leyenda": LEYENDA_PRUEBA,
            },
        )

    def emitir(self, documento: dict) -> ResultadoProveedor:
        return self._resultado(documento)

    def consultar_estado(self, documento: dict) -> ResultadoProveedor:
        return ResultadoProveedor(
            estado=documento.get("estado") or "emitida",
            mensaje=LEYENDA_PRUEBA,
            respuesta={"simulado": True},
        )

    def nota_credito(self, documento: dict, factura_origen: dict) -> ResultadoProveedor:
        if not factura_origen.get("numero"):
            return ResultadoProveedor(estado="rechazada", mensaje="La nota no referencia una factura numerada")
        return self._resultado(documento)


PROVEEDORES: dict[str, type[ProveedorFacturacion]] = {"simulado": ProveedorSimulado}


def obtener_proveedor(nombre: str | None) -> ProveedorFacturacion:
    clase = PROVEEDORES.get(nombre or "simulado")
    if clase is None:
        raise ErrorProveedor(f"Proveedor de facturación no disponible: {nombre}")
    return clase()
