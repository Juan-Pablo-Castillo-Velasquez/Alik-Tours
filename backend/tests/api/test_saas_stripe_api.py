"""Cobro con Stripe Billing (con doble, sin red): Checkout, Portal y webhook
firmado e idempotente (docs/SAAS-PRODUCTO.md H7, H8)."""

import calendar
from datetime import timedelta

import pytest

from app.core import reloj
from app.models.suscripcion_model import EventoStripeBilling, PagoSuscripcion, Plan, Suscripcion
from app.services import cobro_stripe
from tests.saas_util import AHORA, StripeFalso, agencia_con_plan, cab, enviar_evento, evento, usuario

B = "viajes-b"
FIN = calendar.timegm((AHORA + timedelta(days=30)).timetuple())
INICIO = calendar.timegm(AHORA.timetuple())


def _sus(db) -> Suscripcion:
    db.expire_all()
    return db.query(Suscripcion).execution_options(todas_las_agencias=True).filter_by(id_agencia=2).one()


@pytest.fixture
def stripe(db):
    for clave, mensual, anual in (("profesional", "price_pro_m", "price_pro_a"), ("inicial", "price_ini_m", None)):
        p = db.query(Plan).filter_by(clave=clave).one()
        p.stripe_price_mensual, p.stripe_price_anual = mensual, anual
    db.commit()
    falso = StripeFalso()
    cobro_stripe.usar_proveedor(falso)
    reloj.fijar(AHORA)
    return falso


@pytest.fixture
def admin_b(db):
    agencia_con_plan(db, 2, B, "prueba", "prueba", prueba_fin=AHORA + timedelta(days=10))
    _, h = usuario(db, 2, "admin@b.co", ["admin"])
    return cab(B, h)


def _subscription(status="active", price="price_pro_m", cancelar=False, **extra):
    return {
        "id": "sub_123",
        "customer": "cus_123",
        "status": status,
        "cancel_at_period_end": cancelar,
        "metadata": {"id_agencia": "2"},
        "items": {
            "data": [
                {"price": {"id": price}, "current_period_start": INICIO, "current_period_end": FIN},
            ]
        },
        **extra,
    }


def _factura(id_factura="in_1", **extra):
    return {
        "id": id_factura,
        "customer": "cus_123",
        "subscription": "sub_123",
        "currency": "cop",
        "amount_paid": 29_900_000,
        "number": "ALIK-0001",
        "lines": {"data": [{"price": {"id": "price_pro_m"}, "period": {"start": INICIO, "end": FIN}}]},
        **extra,
    }


def _flujo_completo(client):
    sesion = {
        "id": "cs_1",
        "mode": "subscription",
        "payment_status": "paid",
        "client_reference_id": "2",
        "customer": "cus_123",
        "subscription": "sub_123",
        "metadata": {"id_agencia": "2", "plan": "profesional", "ciclo": "mensual"},
    }
    assert enviar_evento(client, evento("evt_1", "checkout.session.completed", sesion, 100)).status_code == 200
    assert (
        enviar_evento(client, evento("evt_2", "customer.subscription.created", _subscription(), 101)).json()[
            "resultado"
        ]
        == "procesado"
    )
    assert enviar_evento(client, evento("evt_3", "invoice.paid", _factura(), 102)).status_code == 200


# ─── Checkout y portal ────────────────────────────────────────────────────


def test_checkout_crea_sesion_de_suscripcion(client, stripe, admin_b):
    r = client.post("/api/mi-suscripcion/checkout", json={"plan": "profesional", "ciclo": "mensual"}, headers=admin_b)
    assert r.status_code == 200, r.text
    assert r.json() == {"id": "cs_test_123", "url": "https://checkout.stripe.com/c/pay/cs_test_123"}
    nombre, datos = stripe.llamadas[0]
    assert nombre == "checkout" and datos["price_id"] == "price_pro_m" and datos["id_agencia"] == 2
    assert datos["metadata"] == {"id_agencia": "2", "plan": "profesional", "ciclo": "mensual"}
    assert datos["clave_idempotencia"].startswith("alik-suscripcion-ag2-profesional-mensual-")
    assert "modulo=suscripcion" in datos["url_exito"] and "agencia=viajes-b" in datos["url_exito"]


def test_checkout_errores(client, stripe, admin_b):
    r = client.post("/api/mi-suscripcion/checkout", json={"plan": "inicial", "ciclo": "anual"}, headers=admin_b)
    assert r.status_code == 409 and r.json()["codigo"] == "plan_sin_precio_stripe"
    r = client.post("/api/mi-suscripcion/checkout", json={"plan": "fundador"}, headers=admin_b)
    assert r.status_code == 422
    stripe.falla = True
    r = client.post("/api/mi-suscripcion/checkout", json={"plan": "profesional"}, headers=admin_b)
    assert r.status_code == 502 and r.json()["codigo"] == "error_stripe"


def test_sin_stripe_configurado_responde_503(client, admin_b):
    r = client.post("/api/mi-suscripcion/checkout", json={"plan": "profesional"}, headers=admin_b)
    assert r.status_code == 503 and r.json()["codigo"] == "stripe_no_configurado"
    assert client.post("/api/mi-suscripcion/portal", headers=admin_b).status_code == 503
    cuerpo = evento("evt_x", "invoice.paid", {})
    assert enviar_evento(client, cuerpo).status_code == 503


def test_portal(client, db, stripe, admin_b):
    r = client.post("/api/mi-suscripcion/portal", headers=admin_b)
    assert r.status_code == 409 and r.json()["codigo"] == "sin_cliente_stripe"
    _flujo_completo(client)
    r = client.post("/api/mi-suscripcion/portal", headers=admin_b)
    assert r.status_code == 200 and r.json()["url"].startswith("https://billing.stripe.com/")
    assert stripe.llamadas[-1][1]["customer_id"] == "cus_123"


# ─── Webhook ──────────────────────────────────────────────────────────────


def test_firma_invalida_400_y_no_cambia_nada(client, db, stripe, admin_b):
    cuerpo = evento("evt_1", "invoice.paid", _factura())
    assert enviar_evento(client, cuerpo, secreto="whsec_otro").status_code == 400
    r = client.post("/api/plataforma/webhook/stripe", content=cuerpo, headers={"Content-Type": "application/json"})
    assert r.status_code == 400
    assert db.query(EventoStripeBilling).count() == 0
    assert _sus(db).estado == "prueba"


def test_flujo_completo_deja_activa_profesional_con_pago(client, db, stripe, admin_b):
    _flujo_completo(client)
    sus = _sus(db)
    assert sus.estado == "activa" and sus.plan.clave == "profesional" and sus.ciclo == "mensual"
    assert sus.metodo_cobro == "stripe"
    assert (sus.stripe_customer_id, sus.stripe_subscription_id) == ("cus_123", "sub_123")
    assert sus.periodo_fin == AHORA + timedelta(days=30)
    pagos = db.query(PagoSuscripcion).execution_options(todas_las_agencias=True).all()
    assert len(pagos) == 1
    assert (pagos[0].estado, pagos[0].monto_cop, pagos[0].monto_unidades_menores) == ("aprobado", 299000, 29_900_000)
    datos = client.get("/api/mi-suscripcion", headers=admin_b).json()
    assert datos["proximo_cobro"]["metodo"] == "stripe" and datos["aviso"] is None


def test_mismo_evento_dos_veces_sin_efectos_duplicados(client, db, stripe, admin_b):
    _flujo_completo(client)
    r = enviar_evento(client, evento("evt_3", "invoice.paid", _factura(), 102))
    assert r.status_code == 200 and r.json()["resultado"] == "duplicado"
    # Otra entrega con id distinto de la misma factura tampoco duplica el pago.
    enviar_evento(client, evento("evt_3b", "invoice.paid", _factura(), 103))
    assert db.query(PagoSuscripcion).execution_options(todas_las_agencias=True).count() == 1


def test_cancelacion_al_final_del_periodo(client, db, stripe, admin_b):
    _flujo_completo(client)
    enviar_evento(client, evento("evt_4", "customer.subscription.updated", _subscription(cancelar=True), 200))
    sus = _sus(db)
    assert sus.estado == "activa" and sus.cancelar_al_final_periodo is True
    datos = client.get("/api/mi-suscripcion", headers=admin_b).json()
    assert datos["aviso"] == {
        "tipo": "cancelacion_programada",
        "nivel": "aviso",
        "mensaje": "Tu plan termina el 09/04.",
    }


def test_pago_fallido_gracia_que_no_se_reinicia_y_recuperacion(client, db, stripe, admin_b, buzon):
    _flujo_completo(client)
    enviar_evento(client, evento("evt_f1", "invoice.payment_failed", _factura("in_2"), 300))
    sus = _sus(db)
    assert sus.estado == "vencida" and sus.gracia_hasta == AHORA + timedelta(days=7)
    reloj.fijar(AHORA + timedelta(days=2))
    enviar_evento(client, evento("evt_f2", "invoice.payment_failed", _factura("in_2"), 301))
    assert _sus(db).gracia_hasta == AHORA + timedelta(days=7)
    enviar_evento(client, evento("evt_p2", "invoice.paid", _factura("in_2"), 302))
    sus = _sus(db)
    assert sus.estado == "activa" and sus.gracia_hasta is None


@pytest.mark.parametrize(
    "status,estado",
    [("past_due", "vencida"), ("unpaid", "suspendida"), ("canceled", "cancelada"), ("incomplete", "activa")],
)
def test_mapeo_de_estados_de_stripe(client, db, stripe, admin_b, status, estado):
    _flujo_completo(client)
    enviar_evento(client, evento(f"evt_{status}", "customer.subscription.updated", _subscription(status), 400))
    assert _sus(db).estado == estado


def test_suscripcion_borrada_queda_cancelada(client, db, stripe, admin_b):
    _flujo_completo(client)
    enviar_evento(client, evento("evt_d", "customer.subscription.deleted", _subscription("canceled"), 500))
    sus = _sus(db)
    assert sus.estado == "cancelada" and sus.cancelada_en is not None


def test_evento_viejo_fuera_de_orden_se_ignora(client, db, stripe, admin_b):
    _flujo_completo(client)
    enviar_evento(client, evento("evt_new", "customer.subscription.updated", _subscription("past_due"), 900))
    enviar_evento(client, evento("evt_old", "customer.subscription.updated", _subscription("active"), 800))
    assert _sus(db).estado == "vencida"


def test_cambio_de_plan_en_el_portal_sincroniza_plan(client, db, stripe, admin_b):
    _flujo_completo(client)
    enviar_evento(client, evento("evt_p", "customer.subscription.updated", _subscription(price="price_ini_m"), 600))
    assert _sus(db).plan.clave == "inicial"


def test_suspension_del_superadmin_no_la_levanta_un_pago(client, db, stripe, admin_b):
    _flujo_completo(client)
    _, sa = usuario(db, None, "root@plataforma.co", ["superadmin"], sin_agencia=True)
    client.post("/api/plataforma/agencias/2/suspender", json={"motivo": "Fraude"}, headers=sa)
    enviar_evento(client, evento("evt_px", "invoice.paid", _factura("in_9"), 700))
    assert _sus(db).estado == "suspendida"


def test_evento_desconocido_se_ignora(client, stripe, admin_b):
    r = enviar_evento(client, evento("evt_z", "customer.created", {"id": "cus_9"}))
    assert r.json()["resultado"] == "ignorado"


def test_factura_sin_agencia_queda_pendiente_y_se_reintenta(client, db, stripe, admin_b):
    huerfana = _factura("in_h", customer="cus_nuevo", subscription="sub_nuevo")
    r = enviar_evento(client, evento("evt_h", "invoice.paid", huerfana, 50))
    assert r.status_code == 500
    fila = db.query(EventoStripeBilling).filter_by(stripe_event_id="evt_h").one()
    assert fila.procesado_en is None and fila.intentos == 1 and "sin agencia" in fila.error
    # Llega el vínculo y el proceso periódico reintenta la factura.
    sus = _sus(db)
    sus.stripe_customer_id = "cus_nuevo"
    db.commit()
    assert cobro_stripe.reprocesar_pendientes(db) == 1
    assert _sus(db).estado == "activa"


def test_cambiar_plan_con_stripe_actualiza_el_price(client, db, stripe, admin_b):
    _flujo_completo(client)
    r = client.post("/api/mi-suscripcion/cambiar-plan", json={"plan": "inicial"}, headers=admin_b)
    assert r.status_code == 200 and r.json()["plan"]["clave"] == "inicial"
    nombre, datos = stripe.llamadas[-1]
    assert nombre == "cambiar_precio" and datos["price_id"] == "price_ini_m" and datos["subscription_id"] == "sub_123"


def test_cancelar_con_stripe_avisa_a_stripe(client, db, stripe, admin_b):
    _flujo_completo(client)
    client.post("/api/mi-suscripcion/cancelar", headers=admin_b)
    assert stripe.llamadas[-1] == ("cancelar_al_final", {"subscription_id": "sub_123", "cancelar": True})
    r = client.post(
        "/api/mi-suscripcion/pagos-manuales",
        data={"plan": "inicial", "metodo": "nequi", "referencia": "R123"},
        headers=admin_b,
    )
    assert r.status_code == 409, r.text


def test_webhook_cuerpo_demasiado_grande(client, stripe):
    r = client.post("/api/plataforma/webhook/stripe", content=b"x" * (300 * 1024))
    assert r.status_code == 413


def test_stripe_billing_real_sin_llaves_no_esta_disponible():
    assert cobro_stripe.disponible() is False
    with pytest.raises(cobro_stripe.NoConfigurado):
        cobro_stripe.StripeBilling.desde_settings()
