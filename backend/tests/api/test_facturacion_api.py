"""Centro de facturación electrónica: DV del NIT, numeración bajo bloqueo,
rango/vigencia, facturación idempotente por pago, nota crédito al
reversar, permisos y marca de documento simulado."""

from datetime import timedelta
from decimal import Decimal

import pytest

from app.core.dias_habiles import hoy_colombia
from app.models.cliente_model import Cliente
from app.models.facturacion_model import ConfigFacturacion, FacturaElectronica
from app.models.reserva_model import MetodoPago, Pago, Reserva, ReservaConcepto
from app.services import facturacion  # noqa: F401  (registra los oyentes)
from app.services.eventos_pago import pago_reversado
from app.services.facturacion.nit import calcular_dv, dv_valido
from app.services.facturacion.numeracion import (
    ErrorNumeracion,
    alertas_numeracion,
    asignar_consecutivo_factura,
)
from app.services.facturacion.proveedores import LEYENDA_PRUEBA
from app.services.pago_estado_service import cambiar_estado_pago

HOY = hoy_colombia()


def _config(db, **cambios) -> ConfigFacturacion:
    datos = {
        "razon_social": "Alik Tours S.A.S.",
        "nit": "800197268",
        "dv": "4",
        "tipo_persona": "juridica",
        "regimen_iva": "responsable_iva",
        "responsabilidades_fiscales": ["O-13"],
        "direccion": "Calle 1 # 2-3",
        "municipio": "Bogotá",
        "departamento": "Bogotá D.C.",
        "correo_facturacion": "facturacion@example.com",
        "resolucion_numero": "18760000001",
        "resolucion_fecha": HOY - timedelta(days=10),
        "prefijo": "SETT",
        "rango_desde": 1,
        "rango_hasta": 100,
        "vigencia_desde": HOY - timedelta(days=10),
        "vigencia_hasta": HOY + timedelta(days=300),
        "siguiente_consecutivo": 1,
        "ambiente": "pruebas",
        "proveedor": "simulado",
        "iva_default": 19,
        "iva_por_concepto": {},
        "modelo_ingreso": "venta_directa",
        "porcentaje_comision": 10,
    }
    datos.update(cambios)
    cfg = ConfigFacturacion(**datos)
    db.add(cfg)
    db.commit()
    return cfg


def _pago_aprobado(db, monto=119000, cedula="1012345678", aprobar=True) -> Pago:
    cliente = db.query(Cliente).filter_by(cedula=cedula).first()
    if cliente is None:
        cliente = Cliente(nombre="Ana", apellido="Pérez", cedula=cedula, correo=f"{cedula}@test.com")
        db.add(cliente)
        db.flush()
    metodo = MetodoPago(nombre_metodo="Tarjeta", codigo="tarjeta_credito")
    db.add(metodo)
    reserva = Reserva(id_cliente=cliente.id_cliente, numero_personas=2, estado="pendiente", tipo_producto="hotel")
    db.add(reserva)
    db.flush()
    db.add(
        ReservaConcepto(
            id_reserva=reserva.id_reserva,
            tipo="cargo",
            descripcion="Hotel",
            cantidad=1,
            precio_unitario=monto,
            subtotal=monto,
        )
    )
    pago = Pago(id_reserva=reserva.id_reserva, id_metodo_pago=metodo.id_metodo, monto=monto, estado="pendiente")
    db.add(pago)
    db.flush()
    if aprobar:
        cambiar_estado_pago(db, pago, reserva, "pagado", "aprobado en prueba")
    db.commit()
    return pago


def _facturas_de(db, pago) -> list[FacturaElectronica]:
    return db.query(FacturaElectronica).filter_by(id_pago=pago.id_pago, tipo="factura").all()


# ─── NIT ──────────────────────────────────────────────────────────────────


class TestDigitoVerificacion:
    @pytest.mark.parametrize(
        ("nit", "dv"),
        [("800197268", 4), ("890903938", 8), ("899999068", 1), ("860034313", 7), ("800.197.268", 4)],
    )
    def test_dv_de_nits_conocidos(self, nit, dv):
        assert calcular_dv(nit) == dv
        assert dv_valido(nit, str(dv))

    def test_dv_incorrecto_o_vacio(self):
        assert not dv_valido("800197268", "5")
        assert not dv_valido("800197268", None)
        assert not dv_valido("", "0")


# ─── Numeración ───────────────────────────────────────────────────────────


class TestNumeracion:
    def test_consecutivos_seguidos_y_sin_repetir(self, db):
        _config(db, rango_desde=990, rango_hasta=992, siguiente_consecutivo=None)
        numeros = [asignar_consecutivo_factura(db)[1] for _ in range(3)]
        assert numeros == [990, 991, 992]
        with pytest.raises(ErrorNumeracion, match="agotó"):
            asignar_consecutivo_factura(db)

    def test_resolucion_vencida_o_no_vigente_no_numera(self, db):
        cfg = _config(db, vigencia_hasta=HOY - timedelta(days=1), vigencia_desde=HOY - timedelta(days=200))
        with pytest.raises(ErrorNumeracion, match="venció"):
            asignar_consecutivo_factura(db)
        cfg.vigencia_desde, cfg.vigencia_hasta = HOY + timedelta(days=5), HOY + timedelta(days=100)
        db.commit()
        with pytest.raises(ErrorNumeracion, match="rige desde"):
            asignar_consecutivo_factura(db)

    def test_alertas_rango_y_vigencia(self, db):
        cfg = _config(
            db, rango_desde=1, rango_hasta=100, siguiente_consecutivo=95, vigencia_hasta=HOY + timedelta(days=10)
        )
        codigos = {a["codigo"] for a in alertas_numeracion(cfg)}
        assert {"rango_bajo", "vence_pronto", "simulado"} <= codigos
        cfg.siguiente_consecutivo, cfg.vigencia_hasta = 5, HOY + timedelta(days=200)
        codigos = {a["codigo"] for a in alertas_numeracion(cfg)}
        assert "rango_bajo" not in codigos and "vence_pronto" not in codigos

    def test_sin_configuracion_alerta_critica(self):
        alertas = alertas_numeracion(None)
        assert alertas[0]["codigo"] == "config_incompleta"


# ─── Facturación por eventos de pago ──────────────────────────────────────


class TestFacturacionPorPago:
    def test_pago_aprobado_emite_factura_simulada_sin_cufe(self, db):
        _config(db)
        pago = _pago_aprobado(db, monto=119000)
        [factura] = _facturas_de(db, pago)
        assert factura.estado == "emitida"
        assert factura.numero == "SETT1"
        assert factura.es_prueba is True
        assert factura.cufe is None
        assert factura.respuesta_proveedor["leyenda"] == LEYENDA_PRUEBA
        assert factura.subtotal == Decimal("100000") and factura.iva == Decimal("19000")
        assert factura.total == Decimal("119000")
        assert factura.adquirente["numero_documento"] == "1012345678"

    def test_idempotente_por_pago(self, db):
        from app.services.eventos_pago import pago_aprobado

        _config(db)
        pago = _pago_aprobado(db)
        pago_aprobado(db, pago)
        pago_aprobado(db, pago)
        db.commit()
        assert len(_facturas_de(db, pago)) == 1
        assert db.query(ConfigFacturacion).first().siguiente_consecutivo == 2

    def test_config_incompleta_deja_borrador_y_no_tumba_el_pago(self, db):
        pago = _pago_aprobado(db)
        assert pago.estado == "pagado"
        [factura] = _facturas_de(db, pago)
        assert factura.estado == "borrador"
        assert factura.numero is None
        assert "incompleta" in factura.motivo_estado

    def test_intermediacion_factura_comision_y_separa_terceros(self, db):
        _config(db, modelo_ingreso="intermediacion", porcentaje_comision=10)
        pago = _pago_aprobado(db, monto=1000000)
        [factura] = _facturas_de(db, pago)
        assert factura.valor_terceros == Decimal("900000")
        assert factura.subtotal + factura.iva == Decimal("100000")
        assert factura.total == Decimal("1000000")

    def test_reversa_emite_nota_credito_y_anula(self, db):
        _config(db)
        pago = _pago_aprobado(db)
        pago_reversado(db, pago, "Reembolso aprobado")
        pago_reversado(db, pago, "Reembolso aprobado")  # idempotente
        db.commit()
        [factura] = _facturas_de(db, pago)
        notas = db.query(FacturaElectronica).filter_by(tipo="nota_credito").all()
        assert len(notas) == 1
        assert notas[0].id_factura_origen == factura.id_factura
        assert notas[0].numero == "NC1"
        assert notas[0].total == factura.total
        assert notas[0].es_prueba is True and notas[0].cufe is None
        assert factura.estado == "anulada"

    def test_reversa_de_un_borrador_solo_lo_anula(self, db):
        pago = _pago_aprobado(db)
        pago_reversado(db, pago, "Cancelado")
        db.commit()
        [factura] = _facturas_de(db, pago)
        assert factura.estado == "anulada"
        assert db.query(FacturaElectronica).filter_by(tipo="nota_credito").count() == 0


# ─── API ──────────────────────────────────────────────────────────────────


CONFIG_VALIDA = {
    "razon_social": "Alik Tours S.A.S.",
    "nit": "800197268",
    "dv": "4",
    "tipo_persona": "juridica",
    "regimen_iva": "responsable_iva",
    "responsabilidades_fiscales": ["o-13"],
    "direccion": "Calle 1 # 2-3",
    "municipio": "Bogotá",
    "departamento": "Bogotá D.C.",
    "correo_facturacion": "facturacion@example.com",
    "resolucion_numero": "18760000001",
    "resolucion_fecha": (HOY - timedelta(days=1)).isoformat(),
    "prefijo": "sett",
    "rango_desde": 1,
    "rango_hasta": 5000,
    "vigencia_desde": (HOY - timedelta(days=1)).isoformat(),
    "vigencia_hasta": (HOY + timedelta(days=365)).isoformat(),
}


class TestApiFacturacion:
    def test_solo_admin(self, client, crear_usuario):
        _, cliente = crear_usuario(roles=("cliente",))
        _, empleado = crear_usuario(roles=("empleado",), con_cliente=False)
        for headers in (cliente, empleado):
            assert client.get("/api/facturacion/config", headers=headers).status_code == 403
            assert client.get("/api/facturacion/documentos", headers=headers).status_code == 403
            assert client.post("/api/facturacion/emitir", json={"id_pago": 1}, headers=headers).status_code == 403
        assert client.get("/api/facturacion/config").status_code == 401

    def test_guardar_config_valida_dv_y_fechas(self, client, crear_usuario):
        _, admin = crear_usuario(roles=("admin",), con_cliente=False)
        r = client.put("/api/facturacion/config", json={**CONFIG_VALIDA, "dv": "5"}, headers=admin)
        assert r.status_code == 422 and "dígito de verificación" in r.text
        r = client.put(
            "/api/facturacion/config",
            json={**CONFIG_VALIDA, "vigencia_hasta": (HOY + timedelta(days=800)).isoformat()},
            headers=admin,
        )
        assert r.status_code == 422
        r = client.put("/api/facturacion/config", json={**CONFIG_VALIDA, "rango_hasta": 0}, headers=admin)
        assert r.status_code == 422
        r = client.put("/api/facturacion/config", json={**CONFIG_VALIDA, "ambiente": "produccion"}, headers=admin)
        assert r.status_code == 422 and "simulado" in r.text

        r = client.put("/api/facturacion/config", json=CONFIG_VALIDA, headers=admin)
        assert r.status_code == 200, r.text
        cuerpo = r.json()
        assert cuerpo["config"]["prefijo"] == "SETT"
        assert cuerpo["config"]["responsabilidades_fiscales"] == ["O-13"]
        assert cuerpo["faltantes"] == []
        assert cuerpo["numeracion"]["proximo"] == 1
        assert any(a["codigo"] == "simulado" for a in cuerpo["alertas"])

    def test_emision_manual_reintento_y_nota_credito(self, client, crear_usuario, db):
        _, admin = crear_usuario(roles=("admin",), con_cliente=False)
        pago = _pago_aprobado(db)  # sin configuración: queda borrador
        [borrador] = _facturas_de(db, pago)
        assert client.get("/api/facturacion/documentos?estado=borrador", headers=admin).json()["total"] == 1

        assert client.put("/api/facturacion/config", json=CONFIG_VALIDA, headers=admin).status_code == 200
        r = client.post(f"/api/facturacion/documentos/{borrador.id_factura}/reintentar", headers=admin)
        assert r.status_code == 200, r.text
        assert r.json()["estado"] == "emitida" and r.json()["numero"] == "SETT1"
        assert r.json()["leyenda"] == LEYENDA_PRUEBA and r.json()["cufe"] is None and r.json()["qr_url"] is None

        # Emitir de nuevo el mismo pago devuelve la misma factura.
        r = client.post("/api/facturacion/emitir", json={"id_pago": pago.id_pago}, headers=admin)
        assert r.status_code == 201 and r.json()[0]["id_factura"] == borrador.id_factura

        r = client.post(
            f"/api/facturacion/documentos/{borrador.id_factura}/nota-credito",
            json={"motivo": "Cliente pidió reembolso"},
            headers=admin,
        )
        assert r.status_code == 201 and r.json()["tipo"] == "nota_credito"
        detalle = client.get(f"/api/facturacion/documentos/{borrador.id_factura}", headers=admin).json()
        assert detalle["estado"] == "anulada" and len(detalle["notas"]) == 1
        # Una factura anulada no admite otra nota.
        r = client.post(
            f"/api/facturacion/documentos/{borrador.id_factura}/nota-credito",
            json={"motivo": "otra vez"},
            headers=admin,
        )
        assert r.status_code == 409

    def test_emitir_pago_no_aprobado_falla(self, client, crear_usuario, db):
        _, admin = crear_usuario(roles=("admin",), con_cliente=False)
        _config(db)
        pago = _pago_aprobado(db, aprobar=False)
        r = client.post("/api/facturacion/emitir", json={"id_pago": pago.id_pago}, headers=admin)
        assert r.status_code == 409

    def test_cliente_ve_solo_sus_documentos_expedidos(self, client, crear_usuario, db):
        usuario, headers = crear_usuario(roles=("cliente",))
        _config(db)
        propio = _pago_aprobado(db, cedula=usuario.cliente.cedula)
        ajeno = _pago_aprobado(db, cedula="99999999")
        [factura_propia] = _facturas_de(db, propio)
        [factura_ajena] = _facturas_de(db, ajeno)

        lista = client.get("/api/facturacion/mias", headers=headers).json()
        assert [d["id_factura"] for d in lista] == [factura_propia.id_factura]
        assert lista[0]["es_prueba"] is True and lista[0]["leyenda"] == LEYENDA_PRUEBA

        detalle = client.get(f"/api/facturacion/mias/{factura_propia.id_factura}", headers=headers)
        assert detalle.status_code == 200 and detalle.json()["lineas"]
        assert "intentos" not in detalle.json()
        assert client.get(f"/api/facturacion/mias/{factura_ajena.id_factura}", headers=headers).status_code == 404
