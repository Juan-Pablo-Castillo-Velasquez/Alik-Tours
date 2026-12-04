"""Ciclo de la suscripción y proceso periódico (docs/SAAS-PRODUCTO.md §2, H6, H8, H10)."""

from datetime import timedelta

import pytest

from app.core import reloj
from app.core.errores_negocio import ErrorNegocio
from app.models.agencia_model import Agencia
from app.models.suscripcion_model import AuditoriaPlataforma, PagoSuscripcion, Suscripcion
from app.services import suscripciones
from app.services.suscripciones import SISTEMA, procesar_vencimientos
from tests.saas_util import AHORA, agencia_con_plan, cab, plan, usuario

B = "viajes-b"


def _sus(db) -> Suscripcion:
    db.expire_all()
    return db.query(Suscripcion).execution_options(todas_las_agencias=True).filter_by(id_agencia=2).one()


@pytest.fixture
def en_prueba(db):
    reloj.fijar(AHORA)
    agencia_con_plan(db, 2, B, "prueba", "prueba", prueba_fin=AHORA + timedelta(days=14), verificada_en=AHORA)
    _, h = usuario(db, 2, "admin@b.co", ["admin"])
    return cab(B, h)


def _correos(buzon):
    from email.header import decode_header, make_header

    return [str(make_header(decode_header(m["Subject"]))) for m in buzon]


# ─── Tabla de transiciones ────────────────────────────────────────────────


def test_transicion_invalida_lanza_409(db, en_prueba):
    sus = _sus(db)
    with pytest.raises(ErrorNegocio) as e:
        suscripciones.transicionar(db, sus, "vencida", SISTEMA)
    assert e.value.status_code == 409 and e.value.codigo == "transicion_invalida"
    assert suscripciones.transicionar(db, sus, "prueba", SISTEMA) is False


def test_transicion_sincroniza_agencia_y_audita(db, en_prueba, buzon):
    sus = _sus(db)
    suscripciones.transicionar(db, sus, "suspendida", SISTEMA, "Terminó la prueba gratis")
    db.commit()
    agencia = db.get(Agencia, 2)
    assert agencia.estado == "suspendida" and agencia.motivo_suspension == "Terminó la prueba gratis"
    fila = db.query(AuditoriaPlataforma).filter_by(accion="suscripcion.transicion").one()
    assert fila.actor_tipo == "sistema" and fila.datos_antes["estado"] == "prueba"
    assert fila.datos_despues["estado"] == "suspendida"
    assert "Tu agencia quedó suspendida" in _correos(buzon)


def test_correo_no_sale_si_la_transaccion_se_revierte(db, en_prueba, buzon):
    suscripciones.transicionar(db, _sus(db), "suspendida", SISTEMA, "x")
    db.rollback()
    assert buzon == []


# ─── Proceso periódico ────────────────────────────────────────────────────


def test_fin_de_prueba_suspende_y_es_idempotente(db, en_prueba, client):
    reloj.fijar(AHORA + timedelta(days=14, minutes=1))
    assert procesar_vencimientos(db)["transiciones"] == 1
    assert _sus(db).estado == "suspendida"
    assert procesar_vencimientos(db)["transiciones"] == 0
    # El panel no opera, pero Mi suscripción sí (para pagar).
    r = client.get("/api/hoteles/", headers=en_prueba)
    assert r.status_code == 403 and r.json()["codigo"] == "agencia_suspendida"
    r = client.get("/api/mi-suscripcion", headers=en_prueba)
    assert r.status_code == 200 and r.json()["aviso"]["tipo"] == "suspendida"
    assert client.get("/api/planes", headers=cab(B)).status_code == 200


def test_pago_reportado_hace_menos_de_72_h_evita_la_suspension(db, en_prueba):
    sus = _sus(db)
    reloj.fijar(AHORA + timedelta(days=13))
    suscripciones.reportar_pago_manual(
        db,
        sus,
        clave_plan="inicial",
        ciclo="mensual",
        metodo="nequi",
        referencia="M123",
        fecha_pago=None,
        comprobante_ref=None,
        actor=SISTEMA,
    )
    db.commit()
    reloj.fijar(AHORA + timedelta(days=14, hours=1))
    procesar_vencimientos(db)
    assert _sus(db).estado == "prueba"
    reloj.fijar(AHORA + timedelta(days=16, hours=1))
    procesar_vencimientos(db)
    assert _sus(db).estado == "suspendida"


def test_avisos_de_prueba_dias_7_12_y_14_un_correo_cada_uno(db, en_prueba, buzon):
    asunto = "Tu prueba gratis está por terminar"
    for dia, esperados in ((6, 0), (7, 1), (7, 1), (8, 1), (12, 2), (13, 3), (13, 3)):
        reloj.fijar(AHORA + timedelta(days=dia, hours=1))
        procesar_vencimientos(db)
        assert _correos(buzon).count(asunto) == esperados, dia


def test_activa_manual_vence_tiene_gracia_y_luego_se_suspende(db, buzon):
    reloj.fijar(AHORA)
    agencia_con_plan(
        db, 2, B, "inicial", "activa", metodo_cobro="manual", ciclo="mensual", periodo_fin=AHORA + timedelta(days=7)
    )
    procesar_vencimientos(db)
    assert "Tu plan está por vencer" in _correos(buzon)
    reloj.fijar(AHORA + timedelta(days=7, minutes=1))
    procesar_vencimientos(db)
    sus = _sus(db)
    assert sus.estado == "vencida" and sus.gracia_hasta == AHORA + timedelta(days=14, minutes=1)
    assert db.get(Agencia, 2).estado == "activa"  # vencida opera
    reloj.fijar(AHORA + timedelta(days=14, minutes=2))
    procesar_vencimientos(db)
    assert _sus(db).estado == "suspendida"


def test_cancelacion_programada_cancela_al_fin_del_periodo(db):
    reloj.fijar(AHORA)
    agencia_con_plan(
        db,
        2,
        B,
        "inicial",
        "activa",
        metodo_cobro="manual",
        periodo_fin=AHORA + timedelta(days=2),
        cancelar_al_final_periodo=True,
    )
    reloj.fijar(AHORA + timedelta(days=3))
    procesar_vencimientos(db)
    assert _sus(db).estado == "cancelada"


def test_suspendida_30_dias_se_cancela_salvo_suspension_manual(db, client):
    reloj.fijar(AHORA)
    agencia_con_plan(db, 2, B, "inicial", "suspendida", suspendida_en=AHORA - timedelta(days=31))
    agencia_con_plan(
        db, 3, "viajes-c", "inicial", "suspendida", suspendida_en=AHORA - timedelta(days=31), suspension_manual=True
    )
    procesar_vencimientos(db)
    assert _sus(db).estado == "cancelada"
    db.expire_all()
    c = db.query(Suscripcion).execution_options(todas_las_agencias=True).filter_by(id_agencia=3).one()
    assert c.estado == "suspendida"
    r = client.get("/api/hoteles/", headers=cab(B))
    assert r.status_code == 403 and r.json()["codigo"] == "agencia_cancelada"


def test_sin_verificar_7_dias_se_cancela(db):
    reloj.fijar(AHORA)
    agencia_con_plan(db, 2, B, "prueba", "pendiente_verificacion", creado_en=AHORA - timedelta(days=8))
    procesar_vencimientos(db)
    assert _sus(db).estado == "cancelada"


def test_la_agencia_1_nunca_la_toca_el_proceso(db):
    reloj.fijar(AHORA)
    agencia_con_plan(
        db, 1, "aliktours", "fundador", "activa", metodo_cobro="manual", periodo_fin=AHORA - timedelta(days=90)
    )
    procesar_vencimientos(db)
    db.expire_all()
    assert db.query(Suscripcion).filter_by(id_agencia=1).one().estado == "activa"


def test_proceso_manual_por_la_consola(client, db, en_prueba):
    _, sa = usuario(db, None, "root@plataforma.co", ["superadmin"], sin_agencia=True)
    reloj.fijar(AHORA + timedelta(days=15))
    r = client.post("/api/plataforma/suscripciones/procesar", headers=sa)
    assert r.status_code == 200 and r.json()["transiciones"] == 1
    assert r.json()["eventos_reprocesados"] == 0


# ─── Vista de la agencia ──────────────────────────────────────────────────


def test_mi_suscripcion_en_prueba(client, db, en_prueba):
    reloj.fijar(AHORA + timedelta(days=4))
    datos = client.get("/api/mi-suscripcion", headers=en_prueba).json()
    assert datos["estado"] == "prueba" and datos["dias_restantes"] == 10
    assert datos["aviso"] == {"tipo": "prueba", "nivel": "info", "mensaje": "Te quedan 10 días de prueba."}
    assert datos["plan"]["clave"] == "prueba" and datos["es_fundador"] is False
    assert datos["proximo_cobro"] is None and datos["stripe_disponible"] is False


def test_mi_suscripcion_vencida_muestra_banner_rojo(client, db):
    reloj.fijar(AHORA)
    agencia_con_plan(
        db,
        2,
        B,
        "profesional",
        "vencida",
        metodo_cobro="manual",
        ciclo="mensual",
        periodo_fin=AHORA - timedelta(days=1),
        gracia_hasta=AHORA + timedelta(days=6),
    )
    _, h = usuario(db, 2, "admin@b.co", ["admin"])
    datos = client.get("/api/mi-suscripcion", headers=cab(B, h)).json()
    assert datos["aviso"]["nivel"] == "error" and "Actualiza el pago antes del 16/03" in datos["aviso"]["mensaje"]
    assert client.get("/api/hoteles/", headers=cab(B, h)).status_code == 200


def test_mi_suscripcion_exige_admin_y_es_de_la_propia_agencia(client, db, en_prueba):
    assert client.get("/api/mi-suscripcion", headers=cab(B)).status_code == 401
    _, cliente = usuario(db, 2, "cli@b.co", ["cliente"])
    assert client.get("/api/mi-suscripcion", headers=cab(B, cliente)).status_code == 403
    # El token de B no sirve en la agencia 1.
    r = client.get("/api/mi-suscripcion", headers={"Authorization": en_prueba["Authorization"]})
    assert r.status_code == 403


def test_cancelar_en_prueba_es_inmediato(client, db, en_prueba):
    r = client.post("/api/mi-suscripcion/cancelar", json={"motivo": "No la necesito"}, headers=en_prueba)
    assert r.status_code == 200 and r.json()["estado"] == "cancelada"
    assert client.get("/api/mi-suscripcion", headers=en_prueba).status_code == 200


def test_cancelar_y_reanudar_activa_manual(client, db):
    reloj.fijar(AHORA)
    agencia_con_plan(
        db, 2, B, "inicial", "activa", metodo_cobro="manual", ciclo="mensual", periodo_fin=AHORA + timedelta(days=20)
    )
    _, h = usuario(db, 2, "admin@b.co", ["admin"])
    h = cab(B, h)
    r = client.post("/api/mi-suscripcion/cancelar", headers=h)
    assert r.json()["cancelar_al_final_periodo"] is True and r.json()["aviso"]["tipo"] == "cancelacion_programada"
    assert r.json()["proximo_cobro"] is None
    r = client.post("/api/mi-suscripcion/reanudar", headers=h)
    assert r.json()["cancelar_al_final_periodo"] is False
    assert r.json()["proximo_cobro"]["monto_cop"] == 129000
    assert client.post("/api/mi-suscripcion/reanudar", headers=h).json()["codigo"] == "transicion_invalida"


def test_cambiar_plan_manual_queda_programado(client, db):
    reloj.fijar(AHORA)
    agencia_con_plan(
        db, 2, B, "inicial", "activa", metodo_cobro="manual", ciclo="mensual", periodo_fin=AHORA + timedelta(days=20)
    )
    _, h = usuario(db, 2, "admin@b.co", ["admin"])
    r = client.post("/api/mi-suscripcion/cambiar-plan", json={"plan": "profesional"}, headers=cab(B, h))
    assert r.status_code == 200
    assert r.json()["plan"]["clave"] == "inicial" and r.json()["plan_siguiente"] == "profesional"
    assert r.json()["proximo_cobro"]["monto_cop"] == 299000


def test_cambiar_plan_en_prueba_requiere_pago(client, en_prueba):
    r = client.post("/api/mi-suscripcion/cambiar-plan", json={"plan": "profesional"}, headers=en_prueba)
    assert r.status_code == 409 and r.json()["codigo"] == "requiere_pago"
    r = client.post("/api/mi-suscripcion/cambiar-plan", json={"plan": "fundador"}, headers=en_prueba)
    assert r.status_code == 422


def test_sumar_meses():
    from datetime import datetime

    assert suscripciones.sumar_meses(datetime(2027, 1, 31), 1) == datetime(2027, 2, 28)
    assert suscripciones.sumar_meses(datetime(2027, 11, 15), 3) == datetime(2028, 2, 15)
    assert suscripciones.sumar_meses(datetime(2027, 3, 1), -11) == datetime(2026, 4, 1)


def test_precio_especial_y_anual(db):
    inicial = plan(db, "inicial")
    assert suscripciones.precio(inicial, "anual") == 1290000
    sus = Suscripcion(limites_personalizados={"precio_especial_mensual_cop": 100000})
    assert suscripciones.precio(inicial, "mensual", sus) == 100000
    assert suscripciones.precio(inicial, "anual", sus) == 1000000


def test_pagos_de_la_agencia(client, db, en_prueba):
    assert client.get("/api/mi-suscripcion/pagos", headers=en_prueba).json() == []
    assert db.query(PagoSuscripcion).count() == 0
