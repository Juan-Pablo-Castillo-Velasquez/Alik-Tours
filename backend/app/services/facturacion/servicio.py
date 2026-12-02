"""Emisión de facturas y notas crédito.

Reglas:
- Una factura por pago aprobado (clave `factura-pago-<id_pago>`): si el
  evento llega dos veces, se devuelve la misma factura.
- Si la configuración del emisor o la resolución están incompletas, o el
  rango/vigencia no permite numerar, la factura queda en `borrador` con el
  motivo: el admin la ve como pendiente y la reintenta al corregir.
- Un borrador no tiene número; al reintentarlo se recalculan las líneas con
  la configuración vigente. Un documento ya numerado conserva su número.
- La nota crédito total (clave `nc-factura-<id>`) anula la factura
  (Res. DIAN 000165 de 2023, art. 36). Un borrador no necesita nota: se anula.
- Valores en pesos enteros. Nada hace commit: el llamador confirma.
"""

from __future__ import annotations

from datetime import UTC, datetime
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy.orm import Session

from app.models.facturacion_model import ConfigFacturacion, FacturaElectronica
from app.models.reserva_model import Pago, Reserva
from app.services.facturacion.numeracion import (
    ErrorNumeracion,
    asignar_consecutivo_factura,
    asignar_consecutivo_nota,
    campos_faltantes,
    obtener_config,
)
from app.services.facturacion.proveedores import ErrorProveedor, obtener_proveedor

CONSUMIDOR_FINAL = "222222222222"


class ErrorFacturacion(Exception):
    """Operación no permitida (409 en la API)."""


def pesos(valor) -> Decimal:
    return Decimal(str(valor or 0)).quantize(Decimal("1"), rounding=ROUND_HALF_UP)


def _ahora() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


def clave_factura_pago(id_pago: int) -> str:
    return f"factura-pago-{id_pago}"


# ─── Snapshots ────────────────────────────────────────────────────────────


def adquirente_de_reserva(reserva: Reserva | None, override: dict | None = None) -> dict:
    if override:
        datos = {k: v for k, v in override.items() if v not in (None, "")}
        datos.setdefault("tipo_documento", "CC")
        datos.setdefault("tipo_persona", "juridica" if datos.get("tipo_documento") == "NIT" else "natural")
        datos["es_consumidor_final"] = False
        return datos
    cliente = reserva.cliente if reserva else None
    if cliente is None or not (cliente.cedula or "").strip():
        return {
            "tipo_documento": "CC",
            "numero_documento": CONSUMIDOR_FINAL,
            "nombre": "Consumidor final",
            "es_consumidor_final": True,
            "tipo_persona": "natural",
        }
    return {
        # El registro de clientes no guarda el tipo de documento: se asume
        # cédula de ciudadanía. Validar con el contador / pedirlo al cliente.
        "tipo_documento": "CC",
        "numero_documento": cliente.cedula.strip(),
        "nombre": f"{cliente.nombre} {cliente.apellido}".strip(),
        "correo": cliente.correo,
        "telefono": cliente.celular,
        "direccion": cliente.direccion,
        "ciudad": cliente.ciudad,
        "departamento": cliente.departamento,
        "pais": cliente.pais or "Colombia",
        "tipo_persona": "natural",
        "es_consumidor_final": False,
    }


def emisor_de_config(cfg: ConfigFacturacion) -> dict:
    return {
        "razon_social": cfg.razon_social,
        "nombre_comercial": cfg.nombre_comercial,
        "nit": cfg.nit,
        "dv": cfg.dv,
        "tipo_persona": cfg.tipo_persona,
        "regimen_iva": cfg.regimen_iva,
        "responsabilidades_fiscales": list(cfg.responsabilidades_fiscales or []),
        "ciiu": cfg.ciiu,
        "direccion": cfg.direccion,
        "municipio": cfg.municipio,
        "departamento": cfg.departamento,
        "telefono": cfg.telefono,
        "correo": cfg.correo_facturacion,
    }


def _descripcion(reserva: Reserva | None, pago: Pago | None) -> str:
    if reserva is None:
        return "Servicios turísticos"
    snap = reserva.snapshot_producto or {}
    nombre = (
        (snap.get("nombre") if isinstance(snap, dict) else None)
        or reserva.nombre_paquete
        or reserva.hotel_nombre
        or reserva.destino
        or "Servicios turísticos"
    )
    texto = f"{nombre} — reserva #{reserva.id_reserva}"
    if reserva.fecha_inicio:
        texto += f" ({reserva.fecha_inicio.isoformat()}"
        texto += f" a {reserva.fecha_fin.isoformat()})" if reserva.fecha_fin else ")"
    if pago is not None and reserva.precio_total and pesos(pago.monto) < pesos(reserva.precio_total):
        texto += " · abono"
    return texto


def tarifa_iva(cfg: ConfigFacturacion | None, concepto: str) -> Decimal:
    if cfg is None:
        return Decimal("19")
    if cfg.regimen_iva == "no_responsable_iva":
        return Decimal("0")
    por_concepto = cfg.iva_por_concepto or {}
    if concepto in por_concepto and por_concepto[concepto] is not None:
        return Decimal(str(por_concepto[concepto]))
    return Decimal(str(cfg.iva_default if cfg.iva_default is not None else 19))


def _linea(descripcion: str, total: Decimal, tarifa: Decimal, concepto: str, para_terceros: bool = False) -> dict:
    """`total` incluye el IVA (el precio publicado es el que se cobra)."""
    total = pesos(total)
    base = pesos(total / (1 + tarifa / 100)) if tarifa else total
    iva = total - base
    return {
        "descripcion": descripcion,
        "concepto": concepto,
        "cantidad": 1,
        "valor_unitario": float(base),
        "base": float(base),
        "porcentaje_iva": float(tarifa),
        "valor_iva": float(iva),
        "total": float(total),
        "para_terceros": para_terceros,
    }


def calcular_lineas(cfg: ConfigFacturacion | None, reserva: Reserva | None, pago: Pago) -> list[dict]:
    monto = pesos(pago.monto)
    concepto = (reserva.tipo_producto if reserva else None) or (
        "paquete" if reserva and reserva.id_paquete else "hotel"
    )
    descripcion = _descripcion(reserva, pago)
    if cfg is not None and cfg.modelo_ingreso == "intermediacion":
        comision = pesos(monto * Decimal(str(cfg.porcentaje_comision or 0)) / 100)
        lineas = [
            _linea(f"Comisión por intermediación — {descripcion}", comision, tarifa_iva(cfg, "comision"), "comision")
        ]
        terceros = monto - comision
        if terceros > 0:
            lineas.append(
                _linea(f"Recaudo para terceros (prestadores) — {descripcion}", terceros, Decimal("0"), concepto, True)
            )
        return lineas
    return [_linea(descripcion, monto, tarifa_iva(cfg, concepto), concepto)]


def totales(lineas: list[dict]) -> tuple[Decimal, Decimal, Decimal, Decimal]:
    propias = [li for li in lineas if not li.get("para_terceros")]
    subtotal = sum((pesos(li["base"]) for li in propias), Decimal("0"))
    iva = sum((pesos(li["valor_iva"]) for li in propias), Decimal("0"))
    terceros = sum((pesos(li["total"]) for li in lineas if li.get("para_terceros")), Decimal("0"))
    return subtotal, iva, terceros, subtotal + iva + terceros


def _aplicar_lineas(doc: FacturaElectronica, lineas: list[dict]) -> None:
    subtotal, iva, terceros, total = totales(lineas)
    doc.lineas = lineas
    doc.subtotal, doc.iva, doc.valor_terceros, doc.total = subtotal, iva, terceros, total


def payload(doc: FacturaElectronica) -> dict:
    """Documento neutral que recibe el conector del proveedor."""
    return {
        "tipo": doc.tipo,
        "numero": doc.numero,
        "prefijo": doc.prefijo,
        "consecutivo": doc.consecutivo,
        "estado": doc.estado,
        "fecha_emision": doc.fecha_emision.isoformat() if doc.fecha_emision else None,
        "ambiente": doc.ambiente,
        "emisor": doc.emisor,
        "resolucion": doc.resolucion,
        "adquirente": doc.adquirente,
        "lineas": doc.lineas,
        "subtotal": str(pesos(doc.subtotal)),
        "iva": str(pesos(doc.iva)),
        "valor_terceros": str(pesos(doc.valor_terceros)),
        "total": str(pesos(doc.total)),
        "forma_pago": doc.forma_pago,
        "medio_pago": doc.medio_pago,
        "motivo_nota": doc.motivo_nota,
    }


# ─── Emisión ──────────────────────────────────────────────────────────────


def _enviar(db: Session, doc: FacturaElectronica, cfg: ConfigFacturacion) -> FacturaElectronica:
    """Numera (si hace falta) y envía al proveedor. Deja el documento en
    borrador (no se pudo numerar), emitida/aceptada o rechazada."""
    if doc.consecutivo is None:
        if doc.tipo == "factura":
            prefijo, n, resolucion = asignar_consecutivo_factura(db)
            doc.resolucion = resolucion
        else:
            prefijo, n = asignar_consecutivo_nota(db, doc.tipo)
        doc.prefijo, doc.consecutivo, doc.numero = prefijo, n, f"{prefijo}{n}"
        doc.fecha_emision = _ahora()
    doc.emisor = emisor_de_config(cfg)
    doc.ambiente = cfg.ambiente
    doc.proveedor = cfg.proveedor or "simulado"
    proveedor = obtener_proveedor(doc.proveedor)
    doc.es_prueba = proveedor.es_simulado or cfg.ambiente != "produccion"
    doc.intentos = (doc.intentos or 0) + 1
    try:
        if doc.tipo == "factura":
            resultado = proveedor.emitir(payload(doc))
        else:
            resultado = proveedor.nota_credito(payload(doc), payload(doc.factura_origen) if doc.factura_origen else {})
    except ErrorProveedor as e:
        doc.estado = "rechazada"
        doc.motivo_estado = f"El proveedor no respondió: {e}. Puedes reintentar."
        return doc
    doc.estado = resultado.estado
    doc.motivo_estado = None if resultado.estado in ("emitida", "aceptada") else resultado.mensaje
    # Un CUFE solo se guarda si viene de un proveedor real (nunca simulado).
    doc.cufe = None if proveedor.es_simulado else resultado.cufe
    doc.respuesta_proveedor = resultado.respuesta
    doc.xml_url = resultado.xml_url or doc.xml_url
    doc.pdf_url = resultado.pdf_url or doc.pdf_url
    return doc


def _intentar(db: Session, doc: FacturaElectronica) -> FacturaElectronica:
    cfg = obtener_config(db)
    if doc.tipo == "factura" and doc.consecutivo is None and doc.id_pago:
        # Borrador: aún no se ha expedido nada, se recalcula con lo vigente.
        pago = db.get(Pago, doc.id_pago)
        if pago is not None:
            _aplicar_lineas(doc, calcular_lineas(cfg, pago.reserva, pago))
    faltan = campos_faltantes(cfg)
    if faltan:
        doc.estado = "borrador"
        doc.motivo_estado = "Configuración de facturación incompleta: falta " + ", ".join(faltan)
        return doc
    try:
        return _enviar(db, doc, cfg)
    except ErrorNumeracion as e:
        doc.estado = "borrador"
        doc.motivo_estado = str(e)
        return doc


def facturar_pago(db: Session, pago: Pago, adquirente: dict | None = None) -> FacturaElectronica:
    if pago.estado != "pagado":
        raise ErrorFacturacion("Solo se factura un pago aprobado")
    existente = (
        db.query(FacturaElectronica)
        .filter(FacturaElectronica.clave_idempotencia == clave_factura_pago(pago.id_pago))
        .first()
    )
    if existente is not None:
        return existente
    reserva = pago.reserva
    cfg = obtener_config(db)
    doc = FacturaElectronica(
        tipo="factura",
        estado="borrador",
        clave_idempotencia=clave_factura_pago(pago.id_pago),
        id_pago=pago.id_pago,
        id_reserva=pago.id_reserva,
        id_cliente=reserva.id_cliente if reserva else None,
        adquirente=adquirente_de_reserva(reserva, adquirente),
        emisor={},
        forma_pago="contado",
        medio_pago=pago.metodo_pago.nombre_metodo if pago.metodo_pago else None,
        es_prueba=True,
        intentos=0,
    )
    _aplicar_lineas(doc, calcular_lineas(cfg, reserva, pago))
    db.add(doc)
    db.flush()
    return _intentar(db, doc)


def reintentar(db: Session, doc: FacturaElectronica) -> FacturaElectronica:
    if doc.estado not in ("borrador", "rechazada"):
        raise ErrorFacturacion("Solo se reintentan documentos pendientes o rechazados")
    doc = _intentar(db, doc)
    origen = doc.factura_origen
    if doc.tipo == "nota_credito" and doc.estado in ("emitida", "aceptada") and origen and origen.estado != "anulada":
        origen.estado = "anulada"
        origen.motivo_estado = f"Anulada con la nota crédito {doc.numero}: {doc.motivo_nota or ''}".strip()
    db.flush()
    return doc


def emitir_nota_credito(db: Session, factura: FacturaElectronica, motivo: str) -> FacturaElectronica:
    if factura.tipo != "factura":
        raise ErrorFacturacion("La nota crédito se emite sobre una factura")
    if factura.estado not in ("emitida", "aceptada"):
        raise ErrorFacturacion("Solo una factura emitida admite nota crédito; un borrador se anula directamente")
    clave = f"nc-factura-{factura.id_factura}"
    existente = db.query(FacturaElectronica).filter(FacturaElectronica.clave_idempotencia == clave).first()
    if existente is not None:
        return existente
    motivo = (motivo or "").strip() or "Anulación de la operación"
    nota = FacturaElectronica(
        tipo="nota_credito",
        estado="borrador",
        clave_idempotencia=clave,
        id_factura_origen=factura.id_factura,
        motivo_nota=motivo[:500],
        id_pago=factura.id_pago,
        id_reserva=factura.id_reserva,
        id_cliente=factura.id_cliente,
        adquirente=dict(factura.adquirente or {}),
        emisor={},
        forma_pago=factura.forma_pago,
        medio_pago=factura.medio_pago,
        es_prueba=True,
        intentos=0,
    )
    _aplicar_lineas(nota, [dict(li) for li in (factura.lineas or [])])
    nota.factura_origen = factura
    db.add(nota)
    db.flush()
    _intentar(db, nota)
    if nota.estado in ("emitida", "aceptada"):
        factura.estado = "anulada"
        factura.motivo_estado = f"Anulada con la nota crédito {nota.numero}: {motivo}"
    db.flush()
    return nota


def anular_o_acreditar(db: Session, factura: FacturaElectronica, motivo: str) -> FacturaElectronica | None:
    """Reversa de un pago: borrador/rechazada se anula (nunca se expidió);
    emitida/aceptada recibe nota crédito."""
    if factura.estado in ("borrador", "rechazada"):
        factura.estado = "anulada"
        factura.motivo_estado = f"Anulada antes de expedirse: {motivo or 'pago reversado'}"
        db.flush()
        return None
    if factura.estado in ("emitida", "aceptada"):
        return emitir_nota_credito(db, factura, motivo)
    return None
