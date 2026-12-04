"""Centro de facturación electrónica.

Admin (require_admin): configuración del emisor y de la resolución de
numeración, listado y detalle de documentos, emisión manual, nota crédito
y reintento. Cliente: sus facturas y notas expedidas (para descargar la
representación gráfica, que arma el frontend con jsPDF).

Los documentos del proveedor simulado salen marcados `es_prueba` con la
leyenda "Documento de prueba — sin validez ante la DIAN" y sin CUFE.
"""

from datetime import date, datetime, time

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_usuario
from app.core.errores_negocio import ErrorNegocio
from app.core.security import require_admin
from app.models.facturacion_model import ESTADOS_DOCUMENTO, TIPOS_DOCUMENTO, ConfigFacturacion, FacturaElectronica
from app.models.reserva_model import Pago, Reserva
from app.models.user_model import Usuario
from app.schemas.facturacion_schema import ConfigFacturacionIn, EmitirIn, NotaCreditoIn
from app.services import limites
from app.services.facturacion import LEYENDA_PRUEBA
from app.services.facturacion.numeracion import (
    alertas_numeracion,
    campos_faltantes,
    estado_numeracion,
    obtener_o_crear_config,
)
from app.services.facturacion.proveedores import PROVEEDORES
from app.services.facturacion.servicio import (
    ErrorFacturacion,
    clave_factura_pago,
    emitir_nota_credito,
    facturar_pago,
    pesos,
    reintentar,
)

router = APIRouter(prefix="/api/facturacion", tags=["Facturación electrónica"])

ESTADOS_VISIBLES_CLIENTE = ("emitida", "aceptada", "anulada")


# ─── serialización ────────────────────────────────────────────────────────


def _config_out(cfg: ConfigFacturacion) -> dict:
    campos = [c.name for c in ConfigFacturacion.__table__.columns if c.name not in ("id_config", "fecha_actualizacion")]
    datos = {c: getattr(cfg, c) for c in campos}
    for c in ("iva_default", "porcentaje_comision"):
        datos[c] = float(datos[c]) if datos[c] is not None else None
    for c in ("resolucion_fecha", "vigencia_desde", "vigencia_hasta"):
        datos[c] = datos[c].isoformat() if datos[c] else None
    datos["responsabilidades_fiscales"] = list(datos["responsabilidades_fiscales"] or [])
    datos["iva_por_concepto"] = dict(datos["iva_por_concepto"] or {})
    return {
        "config": datos,
        "faltantes": campos_faltantes(cfg),
        "alertas": alertas_numeracion(cfg),
        "numeracion": estado_numeracion(cfg),
        "proveedores": [{"codigo": k, "simulado": v.es_simulado} for k, v in PROVEEDORES.items()],
    }


def _doc_out(doc: FacturaElectronica, detalle: bool = False) -> dict:
    respuesta = doc.respuesta_proveedor or {}
    cufe_real = doc.cufe if (doc.cufe and not doc.es_prueba) else None
    salida = {
        "id_factura": doc.id_factura,
        "tipo": doc.tipo,
        "numero": doc.numero,
        "prefijo": doc.prefijo,
        "consecutivo": doc.consecutivo,
        "estado": doc.estado,
        "motivo_estado": doc.motivo_estado,
        "es_prueba": bool(doc.es_prueba),
        "leyenda": LEYENDA_PRUEBA if doc.es_prueba else None,
        # Nunca se muestra un CUFE de un documento de prueba.
        "cufe": cufe_real,
        "fecha_emision": doc.fecha_emision.isoformat() if doc.fecha_emision else None,
        "fecha_creacion": doc.fecha_creacion.isoformat() if doc.fecha_creacion else None,
        "adquirente_nombre": (doc.adquirente or {}).get("nombre"),
        "adquirente_documento": (doc.adquirente or {}).get("numero_documento"),
        "subtotal": float(pesos(doc.subtotal)),
        "iva": float(pesos(doc.iva)),
        "valor_terceros": float(pesos(doc.valor_terceros)),
        "total": float(pesos(doc.total)),
        "id_reserva": doc.id_reserva,
        "id_pago": doc.id_pago,
        "id_cliente": doc.id_cliente,
        "id_factura_origen": doc.id_factura_origen,
        "numero_origen": doc.factura_origen.numero if doc.factura_origen else None,
    }
    if detalle:
        salida.update(
            {
                "adquirente": doc.adquirente or {},
                "emisor": doc.emisor or {},
                "resolucion": doc.resolucion,
                "lineas": doc.lineas or [],
                "forma_pago": doc.forma_pago,
                "medio_pago": doc.medio_pago,
                "motivo_nota": doc.motivo_nota,
                "ambiente": doc.ambiente,
                "proveedor": doc.proveedor,
                "intentos": doc.intentos,
                # QR solo con un CUFE real y la URL que entregue el proveedor.
                "qr_url": respuesta.get("qr_url") if cufe_real else None,
                "referencia_proveedor": respuesta.get("referencia_simulada") or respuesta.get("referencia"),
                "xml_url": doc.xml_url,
                "pdf_url": doc.pdf_url,
            }
        )
    return salida


def _cargar(db: Session, id_factura: int) -> FacturaElectronica:
    doc = db.get(FacturaElectronica, id_factura)
    if doc is None:
        raise HTTPException(status_code=404, detail="Documento no encontrado")
    return doc


def _notas_de(db: Session, doc: FacturaElectronica) -> list[dict]:
    notas = (
        db.query(FacturaElectronica)
        .filter(FacturaElectronica.id_factura_origen == doc.id_factura)
        .order_by(FacturaElectronica.id_factura)
        .all()
    )
    return [_doc_out(n) for n in notas]


# ─── configuración ────────────────────────────────────────────────────────


def _exigir_facturacion_del_plan(db: Session, proveedor: str | None = None) -> None:
    """Plan SaaS: sin "facturacion_electronica" el módulo responde 403
    modulo_no_incluido; en la prueba gratis solo el proveedor simulado."""
    limites.exigir_funcion(db, "facturacion_electronica")
    estado = limites.estado_plan(db)
    if proveedor and proveedor != "simulado" and estado.clave_plan == "prueba" and not estado.sin_limites:
        raise ErrorNegocio(
            403,
            "modulo_no_incluido",
            "Durante la prueba gratis la facturación electrónica funciona solo en modo simulado.",
            clave="facturacion_electronica",
            plan="prueba",
        )


@router.get("/config")
def ver_config(db: Session = Depends(get_db), _admin: int = Depends(require_admin)):
    cfg = obtener_o_crear_config(db)
    db.commit()
    return _config_out(cfg)


@router.put("/config")
def guardar_config(datos: ConfigFacturacionIn, db: Session = Depends(get_db), _admin: int = Depends(require_admin)):
    _exigir_facturacion_del_plan(db, datos.proveedor)
    if datos.proveedor not in PROVEEDORES:
        raise HTTPException(status_code=422, detail=f"Proveedor no disponible: {datos.proveedor}")
    cfg = obtener_o_crear_config(db)
    valores = datos.model_dump()
    siguiente = valores.pop("siguiente_consecutivo")
    for campo, valor in valores.items():
        setattr(cfg, campo, valor)
    # El próximo número nunca puede repetir uno ya usado con ese prefijo.
    usado = (
        db.query(func.max(FacturaElectronica.consecutivo))
        .filter(FacturaElectronica.tipo == "factura", FacturaElectronica.prefijo == (cfg.prefijo or ""))
        .scalar()
    )
    candidato = siguiente or cfg.siguiente_consecutivo or cfg.rango_desde
    if candidato is not None:
        if usado is not None and candidato <= usado:
            if siguiente is not None:
                raise HTTPException(
                    status_code=422,
                    detail=f"El número {siguiente} ya se usó con el prefijo «{cfg.prefijo or ''}»: el próximo debe ser mayor que {usado}",
                )
            candidato = usado + 1
        if cfg.rango_desde and candidato < cfg.rango_desde:
            candidato = cfg.rango_desde
    cfg.siguiente_consecutivo = candidato
    db.commit()
    db.refresh(cfg)
    return _config_out(cfg)


# ─── documentos (admin) ───────────────────────────────────────────────────


@router.get("/documentos")
def listar_documentos(
    tipo: str | None = Query(None),
    estado: str | None = Query(None),
    q: str | None = Query(None, max_length=80),
    desde: date | None = None,
    hasta: date | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
    _admin: int = Depends(require_admin),
):
    if tipo and tipo not in TIPOS_DOCUMENTO:
        raise HTTPException(status_code=422, detail="Tipo de documento no válido")
    if estado and estado not in ESTADOS_DOCUMENTO:
        raise HTTPException(status_code=422, detail="Estado no válido")
    consulta = db.query(FacturaElectronica)
    if tipo:
        consulta = consulta.filter(FacturaElectronica.tipo == tipo)
    if estado:
        consulta = consulta.filter(FacturaElectronica.estado == estado)
    if desde:
        consulta = consulta.filter(FacturaElectronica.fecha_creacion >= datetime.combine(desde, time.min))
    if hasta:
        consulta = consulta.filter(FacturaElectronica.fecha_creacion <= datetime.combine(hasta, time.max))
    if q and q.strip():
        texto = q.strip()
        condiciones = [FacturaElectronica.numero.ilike(f"%{texto}%")]
        if texto.lstrip("#").isdigit():
            n = int(texto.lstrip("#"))
            condiciones += [FacturaElectronica.id_reserva == n, FacturaElectronica.id_pago == n]
        consulta = consulta.filter(or_(*condiciones))
    total = consulta.count()
    docs = consulta.order_by(FacturaElectronica.id_factura.desc()).offset((page - 1) * page_size).limit(page_size).all()
    resumen = dict(
        db.query(FacturaElectronica.estado, func.count(FacturaElectronica.id_factura))
        .group_by(FacturaElectronica.estado)
        .all()
    )
    return {
        "items": [_doc_out(d) for d in docs],
        "total": total,
        "page": page,
        "page_size": page_size,
        "resumen": {e: int(resumen.get(e, 0)) for e in ESTADOS_DOCUMENTO},
    }


@router.get("/documentos/{id_factura}")
def ver_documento(id_factura: int, db: Session = Depends(get_db), _admin: int = Depends(require_admin)):
    doc = _cargar(db, id_factura)
    return {**_doc_out(doc, detalle=True), "notas": _notas_de(db, doc)}


@router.get("/pendientes-de-facturar")
def pagos_sin_factura(
    limite: int = Query(50, ge=1, le=200), db: Session = Depends(get_db), _admin: int = Depends(require_admin)
):
    """Pagos aprobados que todavía no tienen factura (p. ej. aprobados antes
    de activar este módulo)."""
    claves = db.query(FacturaElectronica.clave_idempotencia).filter(FacturaElectronica.tipo == "factura")
    pagos = db.query(Pago).filter(Pago.estado == "pagado").order_by(Pago.id_pago.desc()).limit(limite * 3).all()
    usadas = {c for (c,) in claves.all()}
    salida = []
    for p in pagos:
        if clave_factura_pago(p.id_pago) in usadas:
            continue
        cliente = p.reserva.cliente if p.reserva else None
        salida.append(
            {
                "id_pago": p.id_pago,
                "id_reserva": p.id_reserva,
                "monto": float(pesos(p.monto)),
                "fecha_pago": p.fecha_pago.isoformat() if p.fecha_pago else None,
                "numero_comprobante": p.numero_factura,
                "cliente": f"{cliente.nombre} {cliente.apellido}" if cliente else None,
            }
        )
        if len(salida) >= limite:
            break
    return salida


@router.post("/emitir", status_code=201)
def emitir_manual(datos: EmitirIn, db: Session = Depends(get_db), _admin: int = Depends(require_admin)):
    _exigir_facturacion_del_plan(db)
    limites.exigir_limite(db, "max_documentos_dian_mes")
    if datos.id_pago:
        pago = db.get(Pago, datos.id_pago)
        if pago is None:
            raise HTTPException(status_code=404, detail="Pago no encontrado")
        if datos.id_reserva and pago.id_reserva != datos.id_reserva:
            raise HTTPException(status_code=422, detail="El pago no pertenece a esa reserva")
        pagos = [pago]
    else:
        reserva = db.get(Reserva, datos.id_reserva)
        if reserva is None:
            raise HTTPException(status_code=404, detail="Reserva no encontrada")
        pagos = [p for p in reserva.pagos if p.estado == "pagado"]
    pagos = [p for p in pagos if p.estado == "pagado"]
    if not pagos:
        raise HTTPException(status_code=409, detail="No hay pagos aprobados para facturar")
    adquirente = datos.adquirente.model_dump() if datos.adquirente else None
    try:
        docs = [facturar_pago(db, p, adquirente) for p in pagos]
    except ErrorFacturacion as e:
        raise HTTPException(status_code=409, detail=str(e)) from e
    db.commit()
    return [_doc_out(d, detalle=True) for d in docs]


@router.post("/documentos/{id_factura}/nota-credito", status_code=201)
def nota_credito(
    id_factura: int, datos: NotaCreditoIn, db: Session = Depends(get_db), _admin: int = Depends(require_admin)
):
    _exigir_facturacion_del_plan(db)
    limites.exigir_limite(db, "max_documentos_dian_mes")
    factura = _cargar(db, id_factura)
    try:
        nota = emitir_nota_credito(db, factura, datos.motivo)
    except ErrorFacturacion as e:
        raise HTTPException(status_code=409, detail=str(e)) from e
    db.commit()
    return _doc_out(nota, detalle=True)


@router.post("/documentos/{id_factura}/reintentar")
def reintentar_documento(id_factura: int, db: Session = Depends(get_db), _admin: int = Depends(require_admin)):
    doc = _cargar(db, id_factura)
    try:
        doc = reintentar(db, doc)
    except ErrorFacturacion as e:
        raise HTTPException(status_code=409, detail=str(e)) from e
    db.commit()
    return _doc_out(doc, detalle=True)


# ─── cliente ──────────────────────────────────────────────────────────────


def _consulta_cliente(db: Session, usuario: Usuario):
    if not usuario.id_cliente:
        return None
    return db.query(FacturaElectronica).filter(
        FacturaElectronica.id_cliente == usuario.id_cliente,
        FacturaElectronica.estado.in_(ESTADOS_VISIBLES_CLIENTE),
    )


@router.get("/mias")
def mis_documentos(db: Session = Depends(get_db), usuario: Usuario = Depends(get_current_usuario)):
    consulta = _consulta_cliente(db, usuario)
    if consulta is None:
        return []
    return [_doc_out(d) for d in consulta.order_by(FacturaElectronica.id_factura.desc()).limit(200).all()]


@router.get("/mias/{id_factura}")
def mi_documento(id_factura: int, db: Session = Depends(get_db), usuario: Usuario = Depends(get_current_usuario)):
    consulta = _consulta_cliente(db, usuario)
    doc = consulta.filter(FacturaElectronica.id_factura == id_factura).first() if consulta is not None else None
    if doc is None:
        # 404 y no 403: no se confirma que exista un documento ajeno.
        raise HTTPException(status_code=404, detail="Documento no encontrado")
    salida = _doc_out(doc, detalle=True)
    # Datos internos del proveedor y del reintento: solo para el admin.
    for interno in ("intentos", "motivo_estado", "proveedor"):
        salida.pop(interno, None)
    return salida
