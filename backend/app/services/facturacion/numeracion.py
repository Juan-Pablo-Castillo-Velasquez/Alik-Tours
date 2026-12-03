"""Configuración del emisor y asignación de consecutivos.

La factura electrónica debe llevar un número consecutivo dentro del rango,
con la fecha y la vigencia que autorizó la DIAN (Resolución 000165 de 2023,
art. 11 num. 4, y arts. 43 a 50). Aquí:

- `asignar_consecutivo_factura` toma la fila de configuración con
  SELECT ... FOR UPDATE: dos pagos aprobados al mismo tiempo nunca reciben
  el mismo número, y nunca se entrega un número fuera del rango o con la
  resolución vencida (se lanza ErrorNumeracion y el documento queda
  pendiente para el admin).
- Las notas crédito/débito no tienen numeración autorizada por la DIAN:
  usan su propia serie (prefijo NC/ND), también bajo bloqueo.
- `alertas_numeracion` avisa cuando queda menos del 10 % del rango o menos
  de 30 días de vigencia (la DIAN pide solicitar una nueva autorización
  antes de que se agote la vigente).
"""

from __future__ import annotations

from datetime import date

from sqlalchemy.orm import Session

from app.core.agencia import id_agencia_sql
from app.core.dias_habiles import hoy_colombia
from app.models.facturacion_model import ConfigFacturacion
from app.services.facturacion.nit import dv_valido

UMBRAL_RANGO = 0.10
UMBRAL_DIAS = 30

CAMPOS_EMISOR = {
    "razon_social": "razón social",
    "nit": "NIT",
    "dv": "dígito de verificación",
    "tipo_persona": "tipo de persona",
    "regimen_iva": "responsabilidad frente al IVA",
    "direccion": "dirección",
    "municipio": "municipio",
    "departamento": "departamento",
    "correo_facturacion": "correo de facturación",
}
CAMPOS_RESOLUCION = {
    "resolucion_numero": "número de resolución",
    "resolucion_fecha": "fecha de resolución",
    "rango_desde": "rango desde",
    "rango_hasta": "rango hasta",
    "vigencia_desde": "vigencia desde",
    "vigencia_hasta": "vigencia hasta",
}


class ErrorNumeracion(Exception):
    """No se puede asignar un número (rango agotado, resolución vencida o
    no vigente, o configuración incompleta)."""


def obtener_config(db: Session, *, bloquear: bool = False, id_agencia: int | None = None) -> ConfigFacturacion | None:
    # Una configuración (y una numeración) por agencia: la de la petición o
    # proceso en curso si no se pide otra.
    q = db.query(ConfigFacturacion).filter(
        ConfigFacturacion.id_agencia == (id_agencia_sql() if id_agencia is None else id_agencia)
    )
    if bloquear:
        q = q.with_for_update()
    return q.first()


def obtener_o_crear_config(db: Session) -> ConfigFacturacion:
    cfg = obtener_config(db)
    if cfg is None:
        cfg = ConfigFacturacion(responsabilidades_fiscales=[], iva_por_concepto={})
        db.add(cfg)
        db.flush()
    return cfg


def campos_faltantes(cfg: ConfigFacturacion | None) -> list[str]:
    if cfg is None:
        return list(CAMPOS_EMISOR.values()) + list(CAMPOS_RESOLUCION.values())
    faltan = [nombre for campo, nombre in {**CAMPOS_EMISOR, **CAMPOS_RESOLUCION}.items() if not getattr(cfg, campo)]
    if cfg.nit and cfg.dv and not dv_valido(cfg.nit, cfg.dv):
        faltan.append("dígito de verificación correcto")
    return faltan


def _proximo(cfg: ConfigFacturacion) -> int:
    n = cfg.siguiente_consecutivo or cfg.rango_desde or 1
    return max(n, cfg.rango_desde or 1)


def validar_numeracion(cfg: ConfigFacturacion, hoy: date) -> None:
    faltan = [n for c, n in CAMPOS_RESOLUCION.items() if not getattr(cfg, c)]
    if faltan:
        raise ErrorNumeracion("Falta configurar la resolución de numeración: " + ", ".join(faltan))
    if hoy < cfg.vigencia_desde:
        raise ErrorNumeracion(f"La resolución de numeración rige desde el {cfg.vigencia_desde.isoformat()}")
    if hoy > cfg.vigencia_hasta:
        raise ErrorNumeracion(
            f"La resolución de numeración venció el {cfg.vigencia_hasta.isoformat()}: registra una nueva autorización"
        )
    if _proximo(cfg) > cfg.rango_hasta:
        raise ErrorNumeracion("Se agotó el rango de numeración autorizado: registra una nueva autorización")


def asignar_consecutivo_factura(db: Session, hoy: date | None = None) -> tuple[str, int, dict]:
    """Devuelve (prefijo, consecutivo, snapshot de la resolución) y avanza
    el contador. No hace commit: corre en la transacción del llamador."""
    hoy = hoy or hoy_colombia()
    cfg = obtener_config(db, bloquear=True)
    if cfg is None:
        raise ErrorNumeracion("No hay configuración de facturación")
    validar_numeracion(cfg, hoy)
    n = _proximo(cfg)
    cfg.siguiente_consecutivo = n + 1
    db.flush()
    resolucion = {
        "numero": cfg.resolucion_numero,
        "fecha": cfg.resolucion_fecha.isoformat(),
        "prefijo": cfg.prefijo or "",
        "rango_desde": cfg.rango_desde,
        "rango_hasta": cfg.rango_hasta,
        "vigencia_desde": cfg.vigencia_desde.isoformat(),
        "vigencia_hasta": cfg.vigencia_hasta.isoformat(),
    }
    return cfg.prefijo or "", n, resolucion


def asignar_consecutivo_nota(db: Session, tipo: str) -> tuple[str, int]:
    cfg = obtener_config(db, bloquear=True)
    if cfg is None:
        raise ErrorNumeracion("No hay configuración de facturación")
    if tipo == "nota_credito":
        prefijo, n = cfg.prefijo_nota_credito or "NC", cfg.siguiente_nota_credito or 1
        cfg.siguiente_nota_credito = n + 1
    else:
        prefijo, n = cfg.prefijo_nota_debito or "ND", cfg.siguiente_nota_debito or 1
        cfg.siguiente_nota_debito = n + 1
    db.flush()
    return prefijo, n


def estado_numeracion(cfg: ConfigFacturacion | None, hoy: date | None = None) -> dict:
    hoy = hoy or hoy_colombia()
    if cfg is None or not (cfg.rango_desde and cfg.rango_hasta):
        return {"proximo": None, "restantes": None, "total_rango": None, "dias_vigencia": None}
    total = cfg.rango_hasta - cfg.rango_desde + 1
    proximo = _proximo(cfg)
    restantes = max(cfg.rango_hasta - proximo + 1, 0)
    dias = (cfg.vigencia_hasta - hoy).days if cfg.vigencia_hasta else None
    return {"proximo": proximo, "restantes": restantes, "total_rango": total, "dias_vigencia": dias}


def alertas_numeracion(cfg: ConfigFacturacion | None, hoy: date | None = None) -> list[dict]:
    hoy = hoy or hoy_colombia()
    alertas: list[dict] = []
    faltan = campos_faltantes(cfg)
    if faltan:
        alertas.append(
            {
                "nivel": "critico",
                "codigo": "config_incompleta",
                "mensaje": "Configuración incompleta: falta "
                + ", ".join(faltan)
                + ". Los pagos aprobados quedan como facturas pendientes hasta completarla.",
            }
        )
    if cfg is None:
        return alertas
    if (cfg.proveedor or "simulado") == "simulado":
        alertas.append(
            {
                "nivel": "info",
                "codigo": "simulado",
                "mensaje": "Proveedor simulado: los documentos son de prueba y no tienen validez ante la DIAN.",
            }
        )
    est = estado_numeracion(cfg, hoy)
    if est["restantes"] is not None:
        if est["restantes"] == 0:
            alertas.append(
                {"nivel": "critico", "codigo": "rango_agotado", "mensaje": "Se agotó el rango de numeración."}
            )
        elif est["restantes"] < est["total_rango"] * UMBRAL_RANGO:
            alertas.append(
                {
                    "nivel": "advertencia",
                    "codigo": "rango_bajo",
                    "mensaje": f"Quedan {est['restantes']} números de {est['total_rango']} (menos del 10 %). "
                    "Solicita a la DIAN una nueva numeración.",
                }
            )
    if cfg.vigencia_desde and hoy < cfg.vigencia_desde:
        alertas.append(
            {
                "nivel": "advertencia",
                "codigo": "no_vigente",
                "mensaje": f"La resolución rige desde el {cfg.vigencia_desde.isoformat()}.",
            }
        )
    dias = est["dias_vigencia"]
    if dias is not None:
        if dias < 0:
            alertas.append({"nivel": "critico", "codigo": "vencida", "mensaje": "La resolución de numeración venció."})
        elif dias < UMBRAL_DIAS:
            alertas.append(
                {
                    "nivel": "advertencia",
                    "codigo": "vence_pronto",
                    "mensaje": f"La resolución vence en {dias} días. Solicita a la DIAN una nueva numeración o su habilitación.",
                }
            )
    return alertas
