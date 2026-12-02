"""Pasarelas de pago, webhook de Stripe, cancelación con reembolso,
validación de montos y vencimiento de reservas pendientes.

Stripe nunca se llama de verdad: el cliente del SDK se reemplaza por un
doble que registra las llamadas, y los webhooks se firman en la prueba con
el mismo esquema HMAC-SHA256 de Stripe (t=...,v1=...).
"""

import hashlib
import hmac
import json
import time
from datetime import date, timedelta
from decimal import Decimal

import pytest

from app.models.hotel_model import Habitacion, Hotel, TipoHabitacion
from app.models.pago_pasarela_model import EventoPasarela, Reembolso
from app.models.reserva_model import MetodoPago, Pago, Reserva, SolicitudCancelacion
from app.repositories.reserva_repository import ReservaRepository
from app.services import ciclo_pago, eventos_pago
from app.services.pasarelas import StripePasarela
from app.services.pasarelas.stripe_pasarela import a_unidad_minima

SECRETO_WEBHOOK = "whsec_prueba_no_real"
INICIO = date.today() + timedelta(days=20)


# ---------------------------------------------------------------------------
# Utilidades
# ---------------------------------------------------------------------------


class _Registro:
    def __init__(self, respuesta):
        self.llamadas = []
        self._respuesta = respuesta

    def create(self, params=None, options=None):
        self.llamadas.append({"params": params, "options": options})
        if isinstance(self._respuesta, Exception):
            raise self._respuesta
        return self._respuesta

    def expire(self, sesion, params=None, options=None):
        self.llamadas.append({"expire": sesion})
        return {"id": sesion}


class StripeFalso:
    """Doble de stripe.StripeClient con solo lo que usa la pasarela."""

    def __init__(self, sesion=None, reembolso=None):
        sesiones = _Registro(sesion or {"id": "cs_test_123", "url": "https://checkout.stripe.test/c/cs_test_123"})
        reembolsos = _Registro(reembolso or {"id": "re_test_1", "status": "succeeded"})
        checkout = type("Checkout", (), {"sessions": sesiones})()
        self.v1 = type("V1", (), {"checkout": checkout, "refunds": reembolsos})()
        self.sesiones = sesiones
        self.reembolsos = reembolsos


@pytest.fixture
def stripe_activo(monkeypatch):
    monkeypatch.setenv("PASARELA_PAGOS", "stripe")
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_no_real")
    monkeypatch.setenv("STRIPE_WEBHOOK_SECRET", SECRETO_WEBHOOK)
    monkeypatch.setenv("STRIPE_PUBLISHABLE_KEY", "pk_test_publica")
    falso = StripeFalso()
    monkeypatch.setattr(StripePasarela, "_crear_cliente", lambda self: falso)
    return falso


@pytest.fixture
def oyentes():
    """Registra oyentes de eventos_pago y los quita al terminar."""
    aprobados, reversados = [], []

    def _aprobado(db, pago):
        aprobados.append(pago.id_pago)

    def _reversado(db, pago, motivo):
        reversados.append((pago.id_pago, motivo))

    eventos_pago.al_aprobar_pago(_aprobado)
    eventos_pago.al_reversar_pago(_reversado)
    yield aprobados, reversados
    eventos_pago._al_aprobar.remove(_aprobado)
    eventos_pago._al_reversar.remove(_reversado)


def _firmar(cuerpo: str, secreto: str = SECRETO_WEBHOOK, t: int | None = None) -> str:
    t = t or int(time.time())
    firma = hmac.new(secreto.encode(), f"{t}.{cuerpo}".encode(), hashlib.sha256).hexdigest()
    return f"t={t},v1={firma}"


def _enviar_webhook(client, evento: dict, firma: str | None = None):
    cuerpo = json.dumps(evento)
    return client.post(
        "/api/pagos/webhook/stripe",
        content=cuerpo,
        headers={"Stripe-Signature": firma or _firmar(cuerpo), "Content-Type": "application/json"},
    )


def _habitacion(db, precio_noche=100000):
    tipo = TipoHabitacion(nombre_tipo="Doble", capacidad_personas=4)
    db.add(tipo)
    db.flush()
    hotel = Hotel(nombre_hotel="Hotel Pagos", direccion="Calle 1", telefono="1", correo_electronico="h@t.com")
    db.add(hotel)
    db.flush()
    hab = Habitacion(
        id_hotel=hotel.id_hotel,
        id_tipo_habitacion=tipo.id_tipo_habitacion,
        numero_habitacion="101",
        precio_noche=precio_noche,
        estado="disponible",
    )
    db.add(hab)
    db.commit()
    return hab


def _reserva(db, id_cliente, habitacion, noches=1, inicio=INICIO):
    return ReservaRepository.create(
        db,
        {
            "id_cliente": id_cliente,
            "numero_personas": 1,
            "fecha_inicio": inicio,
            "fecha_fin": inicio + timedelta(days=noches),
            "habitaciones": [
                {
                    "id_habitacion": habitacion.id_habitacion,
                    "fecha_checkin": inicio,
                    "fecha_checkout": inicio + timedelta(days=noches),
                }
            ],
        },
    )


def _metodo(db, codigo="paypal"):
    m = MetodoPago(nombre_metodo=codigo.title(), codigo=codigo)
    db.add(m)
    db.commit()
    return m


@pytest.fixture
def escenario(db, crear_usuario):
    """Cliente con una reserva pendiente de $200.000 y un admin."""
    cliente, h_cliente = crear_usuario()
    _, h_admin = crear_usuario(roles=("admin",), con_cliente=False)
    hab = _habitacion(db, precio_noche=200000)
    reserva = _reserva(db, cliente.id_cliente, hab)
    return {"cliente": cliente, "h": h_cliente, "h_admin": h_admin, "reserva": reserva, "hab": hab}


def _pago_stripe(db, reserva, estado="procesando", monto=None):
    metodo = db.query(MetodoPago).filter(MetodoPago.codigo == "stripe").first() or _metodo(db, "stripe")
    pago = Pago(
        id_reserva=reserva.id_reserva,
        id_metodo_pago=metodo.id_metodo,
        monto=monto if monto is not None else reserva.precio_total,
        referencia="PAY-TEST",
        estado=estado,
        pasarela="stripe",
        referencia_externa=f"cs_test_{reserva.id_reserva}",
    )
    db.add(pago)
    db.commit()
    return pago


def _evento_sesion(pago, tipo="checkout.session.completed", id_evento="evt_1", estado_pago="paid", monto=None):
    return {
        "id": id_evento,
        "type": tipo,
        "data": {
            "object": {
                "id": pago.referencia_externa,
                "object": "checkout.session",
                "payment_status": estado_pago,
                "amount_total": a_unidad_minima(pago.monto) if monto is None else monto,
                "currency": "cop",
                "payment_intent": "pi_test_1",
                "metadata": {"id_pago": str(pago.id_pago), "id_reserva": str(pago.id_reserva)},
            }
        },
    }


# ---------------------------------------------------------------------------
# Anticipo y montos
# ---------------------------------------------------------------------------


class TestAnticipo:
    def test_redondeo_a_pesos_enteros_half_up(self):
        assert ciclo_pago.anticipo_de(150001) == Decimal("75001")
        assert ciclo_pago.anticipo_de(150000) == Decimal("75000")
        assert ciclo_pago.anticipo_de(Decimal("99.98")) == Decimal("50")

    def test_total_150001_anticipo_75001_y_saldo_absorbe_la_diferencia(self, client, db, crear_usuario):
        cliente, h = crear_usuario()
        reserva = _reserva(db, cliente.id_cliente, _habitacion(db, precio_noche=150001))
        metodo = _metodo(db, "paypal")

        detalle = client.get(f"/api/reservas/{reserva.id_reserva}", headers=h).json()
        assert detalle["anticipo"] == 75001

        r = client.post(
            f"/api/reservas/{reserva.id_reserva}/pagar",
            json={"id_metodo_pago": metodo.id_metodo, "tipo_pago": "parcial"},
            headers=h,
        )
        assert r.status_code == 200, r.text
        assert r.json()["pago"]["monto"] == 75001
        assert r.json()["pago"]["estado"] == "pagado"
        assert r.json()["reserva"]["saldo_pendiente"] == 75000

        r = client.post(
            f"/api/reservas/{reserva.id_reserva}/pagar",
            json={"id_metodo_pago": metodo.id_metodo, "tipo_pago": "saldo"},
            headers=h,
        )
        assert r.json()["pago"]["monto"] == 75000
        assert r.json()["reserva"]["saldo_pendiente"] == 0


# ---------------------------------------------------------------------------
# PAGOS_SIMULADOS por defecto (sin activar): nada se autoconfirma
# ---------------------------------------------------------------------------


class TestPagosSimuladosPorDefecto:
    def test_paypal_queda_procesando_y_solo_el_equipo_lo_confirma(self, client, db, escenario, monkeypatch, oyentes):
        monkeypatch.delenv("PAGOS_SIMULADOS", raising=False)
        metodo = _metodo(db, "paypal")
        reserva = escenario["reserva"]

        r = client.post(
            f"/api/reservas/{reserva.id_reserva}/pagar",
            json={"id_metodo_pago": metodo.id_metodo, "tipo_pago": "completo"},
            headers=escenario["h"],
        )
        assert r.status_code == 200, r.text
        cuerpo = r.json()
        assert cuerpo["pago"]["estado"] == "procesando"
        assert cuerpo["requiere_confirmacion_equipo"] is True
        assert cuerpo["reserva"]["estado"] == "pendiente"
        id_pago = cuerpo["pago"]["id_pago"]

        assert client.post(f"/api/pagos/{id_pago}/confirmar", headers=escenario["h"]).status_code == 403

        r = client.post(f"/api/pagos/{id_pago}/confirmar", headers=escenario["h_admin"])
        assert r.status_code == 200, r.text
        assert r.json()["pago"]["estado"] == "pagado"
        assert r.json()["reserva"]["estado"] == "confirmada"
        assert oyentes[0] == [id_pago]

    def test_con_pagos_simulados_activos_paypal_se_aprueba_al_instante(self, client, db, escenario):
        metodo = _metodo(db, "paypal")
        r = client.post(
            f"/api/reservas/{escenario['reserva'].id_reserva}/pagar",
            json={"id_metodo_pago": metodo.id_metodo},
            headers=escenario["h"],
        )
        assert r.json()["pago"]["estado"] == "pagado"
        assert r.json()["requiere_confirmacion_equipo"] is False


# ---------------------------------------------------------------------------
# Confirmar un pago de una reserva cancelada o vencida
# ---------------------------------------------------------------------------


class TestConfirmarPago:
    def _pago_procesando(self, db, reserva, codigo="pse"):
        metodo = _metodo(db, codigo)
        pago = Pago(
            id_reserva=reserva.id_reserva,
            id_metodo_pago=metodo.id_metodo,
            monto=reserva.precio_total,
            estado="procesando",
            pasarela="simulada",
        )
        db.add(pago)
        db.commit()
        return pago

    def test_confirmar_en_reserva_cancelada_responde_409(self, client, db, escenario):
        reserva = escenario["reserva"]
        pago = self._pago_procesando(db, reserva)
        reserva.estado = "cancelada"
        db.commit()
        r = client.post(f"/api/pagos/{pago.id_pago}/confirmar", headers=escenario["h_admin"])
        assert r.status_code == 409
        db.refresh(pago)
        assert pago.estado == "procesando"

    def test_confirmar_en_reserva_vencida_responde_409(self, client, db, escenario):
        reserva = escenario["reserva"]
        pago = self._pago_procesando(db, reserva)
        reserva.expira_en = ciclo_pago.ahora_utc() - timedelta(minutes=1)
        db.commit()
        r = client.post(f"/api/pagos/{pago.id_pago}/confirmar", headers=escenario["h"])
        assert r.status_code == 409

    def test_un_pago_de_stripe_no_se_confirma_a_mano(self, client, db, escenario):
        pago = _pago_stripe(db, escenario["reserva"])
        r = client.post(f"/api/pagos/{pago.id_pago}/confirmar", headers=escenario["h_admin"])
        assert r.status_code == 409


# ---------------------------------------------------------------------------
# Pagos que registra el equipo (POST/PUT /pagos)
# ---------------------------------------------------------------------------


class TestPagosDelEquipo:
    def test_monto_mayor_al_saldo_rechazado(self, client, db, escenario):
        metodo = _metodo(db, "efectivo")
        r = client.post(
            "/api/pagos",
            json={"id_reserva": escenario["reserva"].id_reserva, "id_metodo_pago": metodo.id_metodo, "monto": 200001},
            headers=escenario["h_admin"],
        )
        assert r.status_code == 409
        assert "supera el saldo" in r.json()["detail"]

    def test_reserva_cancelada_no_admite_pagos(self, client, db, escenario):
        metodo = _metodo(db, "efectivo")
        escenario["reserva"].estado = "cancelada"
        db.commit()
        r = client.post(
            "/api/pagos",
            json={"id_reserva": escenario["reserva"].id_reserva, "id_metodo_pago": metodo.id_metodo, "monto": 1000},
            headers=escenario["h_admin"],
        )
        assert r.status_code == 409

    def test_pago_pendiente_bloquea_otro_y_el_monto_editado_no_supera_el_saldo(self, client, db, escenario):
        metodo = _metodo(db, "efectivo")
        datos = {"id_reserva": escenario["reserva"].id_reserva, "id_metodo_pago": metodo.id_metodo, "monto": 100000}
        r = client.post("/api/pagos", json=datos, headers=escenario["h_admin"])
        assert r.status_code == 201, r.text
        id_pago = r.json()["id_pago"]
        assert client.post("/api/pagos", json=datos, headers=escenario["h_admin"]).status_code == 409

        r = client.put(f"/api/pagos/{id_pago}", json={"monto": 250000}, headers=escenario["h_admin"])
        assert r.status_code == 409
        r = client.put(f"/api/pagos/{id_pago}", json={"estado": "pagado"}, headers=escenario["h_admin"])
        assert r.status_code == 200
        assert r.json()["estado"] == "pagado"


# ---------------------------------------------------------------------------
# Cancelación: pagos abiertos cancelados, aprobados con reembolso
# ---------------------------------------------------------------------------


class TestCancelacionConReembolso:
    def test_aprobar_solicitud_registra_reembolso_y_llama_al_oyente(self, client, db, escenario, oyentes):
        reserva = escenario["reserva"]
        metodo = _metodo(db, "efectivo")
        pagado = Pago(id_reserva=reserva.id_reserva, id_metodo_pago=metodo.id_metodo, monto=100000, estado="pagado")
        abierto = Pago(
            id_reserva=reserva.id_reserva, id_metodo_pago=metodo.id_metodo, monto=100000, estado="procesando"
        )
        db.add_all([pagado, abierto])
        reserva.estado = "confirmada"
        solicitud = SolicitudCancelacion(
            id_reserva=reserva.id_reserva, id_cliente=reserva.id_cliente, motivo="Cambio de planes"
        )
        db.add(solicitud)
        db.commit()

        r = client.put(
            f"/api/solicitudes-cancelacion/{solicitud.id_solicitud}/resolver",
            json={"estado": "aprobada", "comentario_resolucion": "Aprobada por política"},
            headers=escenario["h_admin"],
        )
        assert r.status_code == 200, r.text
        db.expire_all()
        assert db.get(Reserva, reserva.id_reserva).estado == "cancelada"
        assert db.get(Pago, abierto.id_pago).estado == "cancelado"
        reembolsos = db.query(Reembolso).all()
        assert len(reembolsos) == 1
        assert reembolsos[0].id_pago == pagado.id_pago
        assert reembolsos[0].estado == "pendiente"
        assert float(reembolsos[0].monto) == 100000
        assert [p for p, _ in oyentes[1]] == [pagado.id_pago]

    def test_cancelar_desde_el_panel_tambien_reembolsa(self, client, db, escenario, oyentes):
        reserva = escenario["reserva"]
        metodo = _metodo(db, "efectivo")
        db.add(Pago(id_reserva=reserva.id_reserva, id_metodo_pago=metodo.id_metodo, monto=50000, estado="pagado"))
        db.commit()
        r = client.put(
            f"/api/reservas/{reserva.id_reserva}", json={"estado": "cancelada"}, headers=escenario["h_admin"]
        )
        assert r.status_code == 200, r.text
        assert r.json()["estado"] == "cancelada"
        assert db.query(Reembolso).count() == 1
        assert len(oyentes[1]) == 1

    def test_reembolso_manual_exige_referencia(self, client, db, escenario):
        reserva = escenario["reserva"]
        metodo = _metodo(db, "efectivo")
        pago = Pago(id_reserva=reserva.id_reserva, id_metodo_pago=metodo.id_metodo, monto=50000, estado="pagado")
        db.add(pago)
        db.commit()
        r = ciclo_pago.registrar_reembolso(db, pago, 50000, "prueba")
        db.commit()
        url = f"/api/reembolsos/{r.id_reembolso}/ejecutar"
        assert client.post(url, json={}, headers=escenario["h_admin"]).status_code == 422
        r2 = client.post(url, json={"referencia": "TRF-1"}, headers=escenario["h_admin"])
        assert r2.status_code == 200
        assert r2.json()["estado"] == "completado"
        assert client.post(url, json={"referencia": "x"}, headers=escenario["h_admin"]).status_code == 409
        lista = client.get("/api/reembolsos?estado=completado", headers=escenario["h_admin"]).json()
        assert [x["id_reembolso"] for x in lista] == [r.id_reembolso]
        assert client.get("/api/reembolsos", headers=escenario["h"]).status_code == 403


# ---------------------------------------------------------------------------
# Vencimiento de reservas pendientes
# ---------------------------------------------------------------------------


class TestVencimiento:
    def test_nueva_reserva_vence_a_las_48_horas(self, db, escenario):
        expira = escenario["reserva"].expira_en
        ahora = ciclo_pago.ahora_utc()
        assert ahora + timedelta(hours=47, minutes=55) <= expira <= ahora + timedelta(hours=48, minutes=1)

    def test_la_regla_es_configurable(self, db, crear_usuario):
        from app.models.configuracion_model import ConfiguracionSistema
        from app.services.reglas_reserva import horas_vencimiento, invalidar_cache_reglas

        db.add(ConfiguracionSistema(clave="reservas_vencimiento_horas", valor="6"))
        db.commit()
        invalidar_cache_reglas()
        assert horas_vencimiento(db) == 6
        cliente, _ = crear_usuario()
        reserva = _reserva(db, cliente.id_cliente, _habitacion(db))
        assert reserva.expira_en <= ciclo_pago.ahora_utc() + timedelta(hours=6, minutes=1)

    def test_reserva_vencida_se_cancela_y_libera_la_habitacion(self, client, db, escenario, crear_usuario):
        reserva, hab = escenario["reserva"], escenario["hab"]
        hotel_id = hab.id_hotel
        ocupadas = client.get(f"/api/hoteles/{hotel_id}/fechas-ocupadas").json()
        assert ocupadas and ocupadas[0]["rangos"]

        reserva.expira_en = ciclo_pago.ahora_utc() - timedelta(minutes=5)
        db.commit()
        ocupadas = client.get(f"/api/hoteles/{hotel_id}/fechas-ocupadas").json()
        assert not any(o["rangos"] for o in ocupadas)
        db.expire_all()
        assert db.get(Reserva, reserva.id_reserva).estado == "cancelada"

        # Otro cliente ya puede reservar la misma habitación y fechas.
        otro, _ = crear_usuario()
        nueva = _reserva(db, otro.id_cliente, hab)
        assert nueva.estado == "pendiente"

    def test_no_vence_si_tiene_un_pago_en_proceso(self, db, escenario):
        reserva = escenario["reserva"]
        _pago_stripe(db, reserva, estado="procesando")
        reserva.expira_en = ciclo_pago.ahora_utc() - timedelta(minutes=5)
        db.commit()
        assert ciclo_pago.vencer_reservas_pendientes(db) == 0
        assert db.get(Reserva, reserva.id_reserva).estado == "pendiente"

    def test_pagar_una_reserva_vencida_responde_409(self, client, db, escenario):
        metodo = _metodo(db, "paypal")
        escenario["reserva"].expira_en = ciclo_pago.ahora_utc() - timedelta(minutes=1)
        db.commit()
        r = client.post(
            f"/api/reservas/{escenario['reserva'].id_reserva}/pagar",
            json={"id_metodo_pago": metodo.id_metodo},
            headers=escenario["h"],
        )
        assert r.status_code == 409
        assert "venció" in r.json()["detail"]

    def test_expira_en_se_envia_en_utc(self, client, escenario):
        detalle = client.get(f"/api/reservas/cliente/{escenario['cliente'].id_cliente}", headers=escenario["h"])
        assert detalle.json()[0]["expira_en"].endswith("Z")


# ---------------------------------------------------------------------------
# Stripe: configuración y sesión de pago
# ---------------------------------------------------------------------------


class TestStripeCheckout:
    def test_configuracion_solo_expone_la_llave_publicable(self, client, stripe_activo):
        cuerpo = client.get("/api/pagos/configuracion").json()
        assert cuerpo == {"pasarela": "stripe", "stripe_publishable_key": "pk_test_publica"}
        assert "sk_test" not in json.dumps(cuerpo) and "whsec" not in json.dumps(cuerpo)

    def test_configuracion_por_defecto_es_simulada(self, client):
        assert client.get("/api/pagos/configuracion").json() == {"pasarela": "simulada", "stripe_publishable_key": None}

    def test_sin_stripe_activo_no_se_abre_sesion(self, client, escenario):
        r = client.post(
            f"/api/reservas/{escenario['reserva'].id_reserva}/pagar/pasarela", json={}, headers=escenario["h"]
        )
        assert r.status_code == 409

    def test_abre_sesion_en_cop_con_idempotencia_y_metadata(self, client, db, escenario, stripe_activo):
        reserva = escenario["reserva"]
        r = client.post(
            f"/api/reservas/{reserva.id_reserva}/pagar/pasarela", json={"tipo_pago": "parcial"}, headers=escenario["h"]
        )
        assert r.status_code == 200, r.text
        cuerpo = r.json()
        assert cuerpo["url"].startswith("https://checkout.stripe.test/")
        assert cuerpo["pago"]["estado"] == "procesando"
        assert cuerpo["pago"]["pasarela"] == "stripe"
        assert cuerpo["pago"]["monto"] == 100000

        llamada = stripe_activo.sesiones.llamadas[0]
        params, opciones = llamada["params"], llamada["options"]
        id_pago = cuerpo["pago"]["id_pago"]
        assert params["line_items"][0]["price_data"]["currency"] == "cop"
        assert params["line_items"][0]["price_data"]["unit_amount"] == 10_000_000  # centavos
        assert params["metadata"] == {"id_pago": str(id_pago), "id_reserva": str(reserva.id_reserva)}
        assert params["payment_intent_data"]["metadata"] == params["metadata"]
        assert opciones["idempotency_key"] == f"alik-pago-{id_pago}-checkout"
        assert f"/pago/resultado?pago={id_pago}" in params["success_url"]
        assert db.get(Pago, id_pago).referencia_externa == "cs_test_123"

        # Un segundo intento mientras el primero sigue abierto: 409.
        r = client.post(f"/api/reservas/{reserva.id_reserva}/pagar/pasarela", json={}, headers=escenario["h"])
        assert r.status_code == 409

    def test_error_de_stripe_responde_502_sin_dejar_pago(self, client, db, escenario, monkeypatch, stripe_activo):
        falso = StripeFalso(sesion=RuntimeError("red caída"))
        monkeypatch.setattr(StripePasarela, "_crear_cliente", lambda self: falso)
        r = client.post(
            f"/api/reservas/{escenario['reserva'].id_reserva}/pagar/pasarela", json={}, headers=escenario["h"]
        )
        assert r.status_code == 502
        assert db.query(Pago).count() == 0

    def test_otro_cliente_no_puede_pagar_la_reserva(self, client, escenario, crear_usuario, stripe_activo):
        _, h_otro = crear_usuario()
        r = client.post(f"/api/reservas/{escenario['reserva'].id_reserva}/pagar/pasarela", json={}, headers=h_otro)
        assert r.status_code == 403


# ---------------------------------------------------------------------------
# Webhook de Stripe
# ---------------------------------------------------------------------------


class TestWebhookStripe:
    def test_firma_invalida_rechazada(self, client, db, escenario, stripe_activo, oyentes):
        pago = _pago_stripe(db, escenario["reserva"])
        evento = _evento_sesion(pago)
        cuerpo = json.dumps(evento)
        r = _enviar_webhook(client, evento, firma=_firmar(cuerpo, secreto="whsec_otro"))
        assert r.status_code == 400
        r = client.post("/api/pagos/webhook/stripe", content=cuerpo)  # sin cabecera
        assert r.status_code == 400
        viejo = _firmar(cuerpo, t=int(time.time()) - 3600)  # fuera de la tolerancia de 5 min
        assert _enviar_webhook(client, evento, firma=viejo).status_code == 400
        db.refresh(pago)
        assert pago.estado == "procesando"
        assert oyentes[0] == []

    def test_sin_secreto_configurado_responde_503(self, client, monkeypatch, stripe_activo):
        monkeypatch.delenv("STRIPE_WEBHOOK_SECRET")
        r = client.post("/api/pagos/webhook/stripe", content="{}", headers={"Stripe-Signature": "t=1,v1=x"})
        assert r.status_code == 503

    def test_cuerpo_demasiado_grande_responde_413(self, client, stripe_activo):
        r = client.post("/api/pagos/webhook/stripe", content="x" * (256 * 1024 + 1), headers={"Stripe-Signature": "x"})
        assert r.status_code == 413

    def test_sesion_pagada_aprueba_el_pago_y_confirma_la_reserva(self, client, db, escenario, stripe_activo, oyentes):
        pago = _pago_stripe(db, escenario["reserva"])
        r = _enviar_webhook(client, _evento_sesion(pago))
        assert r.status_code == 200, r.text
        assert r.json()["resultado"] == "aprobado"
        db.expire_all()
        pago = db.get(Pago, pago.id_pago)
        assert pago.estado == "pagado"
        assert pago.intento_externo == "pi_test_1"
        assert pago.numero_factura
        assert db.get(Reserva, pago.id_reserva).estado == "confirmada"
        assert oyentes[0] == [pago.id_pago]

    def test_evento_repetido_se_ignora(self, client, db, escenario, stripe_activo, oyentes):
        pago = _pago_stripe(db, escenario["reserva"])
        evento = _evento_sesion(pago)
        assert _enviar_webhook(client, evento).json()["resultado"] == "aprobado"
        r = _enviar_webhook(client, evento)
        assert r.status_code == 200
        assert r.json()["resultado"] == "duplicado"
        assert oyentes[0] == [pago.id_pago]
        assert db.query(EventoPasarela).count() == 1

    def test_payment_intent_despues_de_la_sesion_converge(self, client, db, escenario, stripe_activo, oyentes):
        pago = _pago_stripe(db, escenario["reserva"])
        _enviar_webhook(client, _evento_sesion(pago))
        intento = {
            "id": "evt_pi",
            "type": "payment_intent.succeeded",
            "data": {
                "object": {
                    "id": "pi_test_1",
                    "amount_received": a_unidad_minima(pago.monto),
                    "currency": "cop",
                    "metadata": {"id_pago": str(pago.id_pago)},
                }
            },
        }
        assert _enviar_webhook(client, intento).json()["resultado"] == "ya_aprobado"
        assert oyentes[0] == [pago.id_pago]

    def test_monto_distinto_no_aprueba(self, client, db, escenario, stripe_activo):
        pago = _pago_stripe(db, escenario["reserva"])
        r = _enviar_webhook(client, _evento_sesion(pago, monto=100))
        assert r.json()["resultado"] == "monto_no_coincide"
        db.refresh(pago)
        assert pago.estado == "procesando"

    def test_metodo_asincrono_sin_pagar_espera(self, client, db, escenario, stripe_activo):
        pago = _pago_stripe(db, escenario["reserva"])
        r = _enviar_webhook(client, _evento_sesion(pago, estado_pago="unpaid"))
        assert r.json()["resultado"] == "ignorado"
        r = _enviar_webhook(
            client, _evento_sesion(pago, tipo="checkout.session.async_payment_succeeded", id_evento="evt_2")
        )
        assert r.json()["resultado"] == "aprobado"

    def test_sesion_vencida_cancela_y_pago_fallido_rechaza(self, client, db, escenario, stripe_activo):
        pago = _pago_stripe(db, escenario["reserva"])
        r = _enviar_webhook(client, _evento_sesion(pago, tipo="checkout.session.expired", estado_pago="unpaid"))
        assert r.json()["resultado"] == "expirado"
        db.refresh(pago)
        assert pago.estado == "cancelado"

        otro = _pago_stripe(db, escenario["reserva"])
        otro.referencia_externa = "cs_test_otro"
        db.commit()
        evento = _evento_sesion(otro, tipo="checkout.session.async_payment_failed", id_evento="evt_f")
        assert _enviar_webhook(client, evento).json()["resultado"] == "rechazado"

    def test_intento_fallido_deja_el_pago_en_proceso(self, client, db, escenario, stripe_activo):
        pago = _pago_stripe(db, escenario["reserva"])
        evento = {
            "id": "evt_pf",
            "type": "payment_intent.payment_failed",
            "data": {"object": {"id": "pi_x", "currency": "cop", "metadata": {"id_pago": str(pago.id_pago)}}},
        }
        assert _enviar_webhook(client, evento).json()["resultado"] == "intento_fallido"
        db.refresh(pago)
        assert pago.estado == "procesando"

    def test_pago_desconocido_y_evento_ajeno(self, client, stripe_activo):
        evento = {"id": "evt_x", "type": "checkout.session.completed", "data": {"object": {"id": "cs_nadie"}}}
        assert (
            _enviar_webhook(
                client, {**evento, "data": {"object": {"id": "cs_nadie", "payment_status": "paid"}}}
            ).json()["resultado"]
            == "pago_desconocido"
        )
        assert (
            _enviar_webhook(client, {"id": "evt_y", "type": "customer.created", "data": {"object": {}}}).json()[
                "resultado"
            ]
            == "ignorado"
        )

    def test_pago_que_llega_con_la_reserva_cancelada_queda_para_reembolso(
        self, client, db, escenario, stripe_activo, oyentes
    ):
        reserva = escenario["reserva"]
        pago = _pago_stripe(db, reserva)
        pago.estado = "cancelado"
        reserva.estado = "cancelada"
        db.commit()
        r = _enviar_webhook(client, _evento_sesion(pago))
        assert r.json()["resultado"] == "reembolso_por_reserva_inactiva"
        assert db.query(Reembolso).filter(Reembolso.id_pago == pago.id_pago).count() == 1
        assert oyentes[0] == []

    def test_reembolso_desde_stripe_completa_el_pendiente(self, client, db, escenario, stripe_activo, oyentes):
        reserva = escenario["reserva"]
        pago = _pago_stripe(db, reserva)
        _enviar_webhook(client, _evento_sesion(pago))
        # Cancelación: reembolso pendiente + pago_reversado.
        r = client.put(
            f"/api/reservas/{reserva.id_reserva}", json={"estado": "cancelada"}, headers=escenario["h_admin"]
        )
        assert r.status_code == 200
        assert len(oyentes[1]) == 1
        reembolso = db.query(Reembolso).one()

        # El admin lo ejecuta en Stripe (doble) con clave de idempotencia.
        r = client.post(f"/api/reembolsos/{reembolso.id_reembolso}/ejecutar", json={}, headers=escenario["h_admin"])
        assert r.status_code == 200, r.text
        assert r.json()["estado"] == "completado"
        llamada = stripe_activo.reembolsos.llamadas[0]
        assert llamada["params"]["payment_intent"] == "pi_test_1"
        assert llamada["params"]["amount"] == a_unidad_minima(pago.monto)
        assert llamada["options"]["idempotency_key"] == f"alik-reembolso-{reembolso.id_reembolso}"

        # charge.refunded posterior: no duplica el reembolso ni el evento.
        cargo = {
            "id": "evt_ref",
            "type": "charge.refunded",
            "data": {
                "object": {
                    "id": "ch_1",
                    "payment_intent": "pi_test_1",
                    "amount": a_unidad_minima(pago.monto),
                    "amount_refunded": a_unidad_minima(pago.monto),
                    "currency": "cop",
                    "metadata": {},
                    "refunds": {"data": [{"id": "re_test_1"}]},
                }
            },
        }
        assert _enviar_webhook(client, cargo).json()["resultado"] == "sin_cambios"
        assert db.query(Reembolso).count() == 1
        assert len(oyentes[1]) == 1

    def test_reembolso_hecho_en_el_panel_de_stripe_se_registra(self, client, db, escenario, stripe_activo, oyentes):
        pago = _pago_stripe(db, escenario["reserva"])
        _enviar_webhook(client, _evento_sesion(pago))
        cargo = {
            "id": "evt_ref2",
            "type": "charge.refunded",
            "data": {
                "object": {
                    "id": "ch_2",
                    "payment_intent": "pi_test_1",
                    "amount": a_unidad_minima(pago.monto),
                    "amount_refunded": 5_000_000,
                    "currency": "cop",
                    "refunds": {"data": [{"id": "re_2"}]},
                }
            },
        }
        assert _enviar_webhook(client, cargo).json()["resultado"] == "reembolso_registrado"
        reembolso = db.query(Reembolso).one()
        assert reembolso.estado == "completado" and float(reembolso.monto) == 50000
        assert len(oyentes[1]) == 1

    def test_webhook_no_tiene_limite_de_envios(self):
        from app.middlewares.security_middleware import _rate_limit_config_for

        assert _rate_limit_config_for("/api/pagos/webhook/stripe", "POST") is None
        assert _rate_limit_config_for("/api/reservas/1/pagar/pasarela", "POST")[0] == "/pagar"


class TestCancelarSesion:
    def test_volver_sin_pagar_cierra_la_sesion_y_permite_reintentar(self, client, db, escenario, stripe_activo):
        pago = _pago_stripe(db, escenario["reserva"])
        r = client.post(f"/api/pagos/{pago.id_pago}/cancelar-sesion", headers=escenario["h"])
        assert r.status_code == 200, r.text
        assert r.json()["estado"] == "cancelado"
        assert stripe_activo.sesiones.llamadas[-1] == {"expire": pago.referencia_externa}
        r = client.post(
            f"/api/reservas/{escenario['reserva'].id_reserva}/pagar/pasarela", json={}, headers=escenario["h"]
        )
        assert r.status_code == 200

    def test_si_stripe_no_la_cierra_el_pago_sigue_en_proceso(self, client, db, escenario, monkeypatch, stripe_activo):
        pago = _pago_stripe(db, escenario["reserva"])
        monkeypatch.setattr(StripePasarela, "cancelar_sesion", lambda self, ref: False)
        r = client.post(f"/api/pagos/{pago.id_pago}/cancelar-sesion", headers=escenario["h"])
        assert r.status_code == 409
        db.refresh(pago)
        assert pago.estado == "procesando"

    def test_pago_ya_resuelto_no_cambia_y_otro_cliente_no_puede(
        self, client, db, escenario, crear_usuario, stripe_activo
    ):
        pago = _pago_stripe(db, escenario["reserva"], estado="pagado")
        assert (
            client.post(f"/api/pagos/{pago.id_pago}/cancelar-sesion", headers=escenario["h"]).json()["estado"]
            == "pagado"
        )
        _, h_otro = crear_usuario()
        assert client.post(f"/api/pagos/{pago.id_pago}/cancelar-sesion", headers=h_otro).status_code == 403
        assert client.post("/api/pagos/9999/cancelar-sesion", headers=escenario["h"]).status_code == 404
