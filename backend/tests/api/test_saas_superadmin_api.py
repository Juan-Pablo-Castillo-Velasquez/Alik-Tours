"""Consola superadmin, auditoría, modo soporte y aislamiento entre agencias
(docs/SAAS-PRODUCTO.md §4, H11-H14)."""

from datetime import timedelta

import pytest

from app.core import reloj
from app.core.agencia import usar_agencia
from app.models.hotel_model import Hotel
from app.models.suscripcion_model import AuditoriaPlataforma, Suscripcion
from app.services.auditoria import AuditoriaInmutable, enmascarar
from tests.saas_util import AHORA, agencia_con_plan, cab, usuario


def _sus(db, id_agencia) -> Suscripcion:
    db.expire_all()
    return db.query(Suscripcion).execution_options(todas_las_agencias=True).filter_by(id_agencia=id_agencia).one()


@pytest.fixture
def mundo(db):
    """3 en prueba (una vence en 2 días), 2 activas (Profesional mensual y
    Empresarial anual) y 1 suspendida (escenario H11)."""
    reloj.fijar(AHORA)
    for i, dias in ((2, 2), (3, 10), (4, 12)):
        agencia_con_plan(db, i, f"prueba-{i}", "prueba", "prueba", prueba_fin=AHORA + timedelta(days=dias))
    agencia_con_plan(
        db,
        5,
        "activa-pro",
        "profesional",
        "activa",
        ciclo="mensual",
        metodo_cobro="manual",
        periodo_fin=AHORA + timedelta(days=20),
    )
    agencia_con_plan(
        db,
        6,
        "activa-emp",
        "empresarial",
        "activa",
        ciclo="anual",
        metodo_cobro="stripe",
        periodo_fin=AHORA + timedelta(days=200),
    )
    agencia_con_plan(db, 7, "suspendida", "inicial", "suspendida", suspendida_en=AHORA)
    _, sa = usuario(db, None, "root@plataforma.co", ["superadmin"], sin_agencia=True)
    _, admin5 = usuario(db, 5, "admin@pro.co", ["admin"])
    _, admin2 = usuario(db, 2, "admin@p2.co", ["admin"])
    db.expunge_all()
    return {"sa": sa, "admin5": cab("activa-pro", admin5), "admin2": cab("prueba-2", admin2)}


# ─── Permisos ─────────────────────────────────────────────────────────────


@pytest.mark.parametrize(
    "metodo,ruta",
    [
        ("get", "/api/plataforma/metricas"),
        ("get", "/api/plataforma/auditoria"),
        ("get", "/api/plataforma/pagos-suscripcion"),
        ("get", "/api/plataforma/planes"),
        ("get", "/api/plataforma/configuracion"),
        ("get", "/api/plataforma/agencias/5/detalle"),
        ("post", "/api/plataforma/agencias/5/suspender"),
        ("post", "/api/plataforma/agencias/5/soporte"),
        ("post", "/api/plataforma/suscripciones/procesar"),
    ],
)
def test_admin_de_agencia_recibe_403(client, mundo, metodo, ruta):
    r = getattr(client, metodo)(
        ruta, headers=mundo["admin5"], **({"json": {"motivo": "xxx"}} if metodo == "post" else {})
    )
    assert r.status_code == 403
    assert getattr(client, metodo)(ruta).status_code == 401


# ─── Métricas y lista ─────────────────────────────────────────────────────


def test_metricas_del_tablero(client, mundo):
    m = client.get("/api/plataforma/metricas", headers=mundo["sa"]).json()
    assert m["agencias_por_estado"]["prueba"] == 3 and m["agencias_por_estado"]["activa"] == 2
    assert m["agencias_por_estado"]["suspendida"] == 1
    assert m["mrr_cop"] == 881500
    assert m["mrr_usd_ref"] == round(881500 / 4000, 2)
    assert [p["slug"] for p in m["pruebas_por_vencer"]] == ["prueba-2"]
    m3 = client.get("/api/plataforma/metricas?dias_por_vencer=3", headers=mundo["sa"]).json()
    assert len(m3["pruebas_por_vencer"]) == 1
    assert len(m["altas_por_mes"]) == 12 and m["pagos_por_verificar"]["total"] == 0


def test_lista_con_filtros(client, mundo):
    h = mundo["sa"]
    todas = client.get("/api/plataforma/agencias", headers=h).json()
    assert len(todas) == 7 and todas[1]["suscripcion"]["estado"] == "prueba"
    assert [a["slug"] for a in client.get("/api/plataforma/agencias?estado=suspendida", headers=h).json()] == [
        "suspendida"
    ]
    assert [a["slug"] for a in client.get("/api/plataforma/agencias?plan=empresarial", headers=h).json()] == [
        "activa-emp"
    ]
    assert [a["slug"] for a in client.get("/api/plataforma/agencias?metodo=manual", headers=h).json()] == ["activa-pro"]
    assert [a["slug"] for a in client.get("/api/plataforma/agencias?q=PRO", headers=h).json()] == ["activa-pro"]
    assert client.get("/api/plataforma/agencias?estado=vencida", headers=h).json() == []


def test_detalle_con_uso(client, db, mundo):
    with usar_agencia(5):
        db.add(Hotel(nombre_hotel="H", ciudad="Cali"))
        db.commit()
    d = client.get("/api/plataforma/agencias/5/detalle", headers=mundo["sa"]).json()
    assert d["suscripcion"]["uso"]["max_productos"] == {"uso": 1, "limite": 200}
    assert d["admins"][0]["correo"] == "admin@pro.co" and d["agencia"]["suscripcion"]["plan"] == "profesional"
    assert client.get("/api/plataforma/agencias/99/detalle", headers=mundo["sa"]).status_code == 404


# ─── Acciones auditadas ───────────────────────────────────────────────────


def test_extender_prueba_maximo_dos_veces(client, db, mundo):
    h = mundo["sa"]
    r = client.post("/api/plataforma/agencias/2/extender-prueba", json={"dias": 10, "motivo": "Feria"}, headers=h)
    assert r.status_code == 200
    assert _sus(db, 2).prueba_fin == AHORA + timedelta(days=12)
    fila = db.query(AuditoriaPlataforma).filter_by(accion="prueba.extender").one()
    assert fila.actor_tipo == "superadmin" and fila.motivo == "Feria"
    assert fila.datos_antes["prueba_fin"] != fila.datos_despues["prueba_fin"]
    assert (
        client.post(
            "/api/plataforma/agencias/2/extender-prueba", json={"dias": 1, "motivo": "Otra"}, headers=h
        ).status_code
        == 200
    )
    r = client.post("/api/plataforma/agencias/2/extender-prueba", json={"dias": 1, "motivo": "Otra"}, headers=h)
    assert r.status_code == 409 and r.json()["codigo"] == "limite_extensiones"
    assert (
        client.post(
            "/api/plataforma/agencias/2/extender-prueba", json={"dias": 31, "motivo": "x x"}, headers=h
        ).status_code
        == 422
    )
    r = client.post("/api/plataforma/agencias/5/extender-prueba", json={"dias": 3, "motivo": "No aplica"}, headers=h)
    assert r.status_code == 409


def test_extender_una_prueba_ya_suspendida_la_revive(client, db, mundo):
    reloj.fijar(AHORA + timedelta(days=3))
    client.post("/api/plataforma/suscripciones/procesar", headers=mundo["sa"])
    assert _sus(db, 2).estado == "suspendida"
    r = client.post(
        "/api/plataforma/agencias/2/extender-prueba", json={"dias": 5, "motivo": "Demo"}, headers=mundo["sa"]
    )
    assert r.status_code == 200 and r.json()["suscripcion"]["estado"] == "prueba"
    assert _sus(db, 2).prueba_fin == AHORA + timedelta(days=8)


def test_suspender_y_reactivar_con_motivo(client, db, mundo, buzon):
    h = mundo["sa"]
    assert client.post("/api/plataforma/agencias/5/suspender", json={}, headers=h).status_code == 422
    r = client.post("/api/plataforma/agencias/5/suspender", json={"motivo": "Uso indebido"}, headers=h)
    assert r.status_code == 200 and r.json()["estado"] == "suspendida"
    assert r.json()["suscripcion"]["estado"] == "suspendida"
    assert db.query(AuditoriaPlataforma).filter_by(accion="agencia.suspender").one().motivo == "Uso indebido"
    assert buzon, "la agencia recibe un correo"
    assert client.get("/api/hoteles/", headers=mundo["admin5"]).json()["codigo"] == "agencia_suspendida"
    # Con periodo vigente vuelve a activa.
    r = client.post("/api/plataforma/agencias/5/reactivar", json={"motivo": "Aclarado"}, headers=h)
    assert r.status_code == 200 and r.json()["suscripcion"]["estado"] == "activa"
    assert db.query(AuditoriaPlataforma).filter_by(accion="agencia.reactivar").count() == 1
    # Sin periodo ni prueba vigente no hay a qué volver.
    r = client.post("/api/plataforma/agencias/7/reactivar", json={"motivo": "Probar"}, headers=h)
    assert r.status_code == 409 and r.json()["codigo"] == "transicion_invalida"


def test_cambiar_plan_y_ajustar_limites(client, db, mundo):
    h = mundo["sa"]
    r = client.post(
        "/api/plataforma/agencias/5/plan",
        json={"plan": "empresarial", "motivo": "Negociación", "aplicar_ya": True},
        headers=h,
    )
    assert (
        r.status_code == 200 and r.json()["suscripcion"]["plan"] == "empresarial" and r.json()["plan"] == "empresarial"
    )
    r = client.post("/api/plataforma/agencias/5/plan", json={"plan": "inicial", "motivo": "Programado"}, headers=h)
    assert r.status_code == 200 and _sus(db, 5).plan_siguiente.clave == "inicial"
    r = client.put(
        "/api/plataforma/agencias/5/limites",
        json={
            "limites_personalizados": {"max_productos": 500, "precio_especial_mensual_cop": 250000},
            "motivo": "Cliente grande",
        },
        headers=h,
    )
    assert r.status_code == 200
    assert _sus(db, 5).limites_personalizados == {"max_productos": 500, "precio_especial_mensual_cop": 250000}
    r = client.put(
        "/api/plataforma/agencias/5/limites",
        json={"limites_personalizados": {"max_productos": "mucho"}, "motivo": "x x x"},
        headers=h,
    )
    assert r.status_code == 422 and r.json()["codigo"] == "limites_invalidos"
    r = client.put(
        "/api/plataforma/agencias/5/limites",
        json={"limites_personalizados": {"inventada": 1}, "motivo": "x x x"},
        headers=h,
    )
    assert r.status_code == 422
    fila = db.query(AuditoriaPlataforma).filter_by(accion="limites.ajustar").one()
    assert fila.datos_despues["limites_personalizados"]["max_productos"] == 500


def test_editar_plan_y_configuracion(client, db, mundo):
    h = mundo["sa"]
    r = client.put(
        "/api/plataforma/planes/inicial",
        json={"precio_mensual_cop": 139000, "stripe_price_mensual": "price_ABC", "motivo": "Ajuste"},
        headers=h,
    )
    assert r.status_code == 200 and r.json()["stripe_price_mensual"] == "price_ABC"
    publico = client.get("/api/planes").json()
    assert [p["clave"] for p in publico["planes"]] == ["inicial", "profesional", "empresarial"]
    assert publico["planes"][0]["precio_mensual_cop"] == 139000 and "stripe_price_mensual" not in publico["planes"][0]
    malo = client.put(
        "/api/plataforma/planes/inicial", json={"limites": {"max_usuarios": 1}, "motivo": "x x x"}, headers=h
    )
    assert malo.status_code == 422
    assert client.put("/api/plataforma/planes/nada", json={"motivo": "x x x"}, headers=h).status_code == 404
    r = client.put(
        "/api/plataforma/configuracion",
        json={"trm_referencia": 4100, "datos_pago_manual": {"nequi": "3000000000"}, "motivo": "TRM"},
        headers=h,
    )
    assert r.status_code == 200 and r.json()["trm_referencia"] == 4100
    assert client.get("/api/plataforma/configuracion", headers=h).json()["datos_pago_manual"] == {"nequi": "3000000000"}


# ─── Auditoría ────────────────────────────────────────────────────────────


def test_auditoria_filtros_csv_y_sin_edicion(client, db, mundo):
    h = mundo["sa"]
    client.post("/api/plataforma/agencias/5/suspender", json={"motivo": "Uno"}, headers=h)
    client.post("/api/plataforma/agencias/6/suspender", json={"motivo": "=HYPERLINK(1)"}, headers=h)
    r = client.get("/api/plataforma/auditoria?id_agencia=5", headers=h).json()
    assert r["total"] == 1 and r["items"][0]["accion"] == "agencia.suspender"
    assert client.get("/api/plataforma/auditoria?accion=agencia.suspender", headers=h).json()["total"] == 2
    hoy = AHORA.date().isoformat()
    assert client.get(f"/api/plataforma/auditoria?desde={hoy}&hasta={hoy}", headers=h).json()["total"] >= 2
    manana = (AHORA + timedelta(days=1)).date().isoformat()
    assert client.get(f"/api/plataforma/auditoria?desde={manana}", headers=h).json()["total"] == 0
    csv = client.get("/api/plataforma/auditoria/csv?id_agencia=6", headers=h)
    assert csv.status_code == 200 and csv.headers["content-type"].startswith("text/csv")
    assert "'=HYPERLINK(1)" in csv.text and "Uno" not in csv.text
    id_fila = r["items"][0]["id"]
    assert client.put(f"/api/plataforma/auditoria/{id_fila}", json={}, headers=h).status_code in (404, 405)
    assert client.delete(f"/api/plataforma/auditoria/{id_fila}", headers=h).status_code in (404, 405)


def test_auditoria_es_de_solo_insercion_en_el_orm(db, mundo):
    from app.services import auditoria

    fila = auditoria.registrar(db, accion="x.prueba", actor_tipo="sistema")
    db.commit()
    fila.motivo = "cambiado"
    with pytest.raises(AuditoriaInmutable):
        db.commit()
    db.rollback()
    db.delete(db.query(AuditoriaPlataforma).first())
    with pytest.raises(AuditoriaInmutable):
        db.commit()
    db.rollback()


def test_auditoria_enmascara_secretos():
    datos = enmascarar({"stripe_secret_key": "sk_live_x", "password": "x", "nombre": "ok", "lista": [{"token": "t"}]})
    assert datos == {"stripe_secret_key": "***", "password": "***", "nombre": "ok", "lista": [{"token": "***"}]}


# ─── Modo soporte ─────────────────────────────────────────────────────────


def test_modo_soporte_solo_lectura_escritura_y_vencimiento(client, db, mundo):
    h = mundo["sa"]
    assert client.post("/api/plataforma/agencias/5/soporte", json={}, headers=h).status_code == 422
    r = client.post("/api/plataforma/agencias/5/soporte", json={"motivo": "Ticket 42"}, headers=h)
    assert r.status_code == 201 and r.json()["sesion"]["solo_lectura"] is True
    sesion = r.json()["sesion"]["id"]
    soporte = cab("activa-pro", {"Authorization": f"Bearer {r.json()['token']}"})
    assert db.query(AuditoriaPlataforma).filter_by(accion="soporte.iniciar").count() == 1
    # Lee como admin de la agencia.
    assert client.get("/api/hoteles/", headers=soporte).status_code == 200
    assert client.get("/api/mi-suscripcion", headers=soporte).status_code == 200
    # Escribir está bloqueado.
    r = client.post("/api/hoteles/", json={"nombre_hotel": "X", "ciudad": "Cali"}, headers=soporte)
    assert r.status_code == 403 and r.json()["codigo"] == "soporte_solo_lectura"
    # En otra agencia o en la consola no sirve.
    r = client.get("/api/hoteles/", headers=cab("activa-emp", {"Authorization": soporte["Authorization"]}))
    assert r.status_code == 403
    assert client.get("/api/plataforma/metricas", headers=soporte).status_code == 403
    # Segundo motivo habilita escritura; cada escritura queda auditada.
    r = client.post(f"/api/plataforma/soporte/{sesion}/escritura", json={"motivo": "Corregir precio"}, headers=h)
    assert r.json()["solo_lectura"] is False
    r = client.post("/api/hoteles/", json={"nombre_hotel": "X", "ciudad": "Cali"}, headers=soporte)
    assert r.status_code == 201
    accion = db.query(AuditoriaPlataforma).filter_by(accion="soporte.accion").one()
    assert accion.sesion_soporte_id == sesion and accion.datos_despues["metodo"] == "POST"
    # La agencia ve el acceso.
    accesos = client.get("/api/mi-suscripcion/accesos-soporte", headers=mundo["admin5"]).json()
    assert accesos[0]["motivo"] == "Ticket 42" and accesos[0]["escritura_habilitada_en"] is not None
    # A los 60 minutos deja de servir.
    reloj.fijar(AHORA + timedelta(minutes=61))
    r = client.get("/api/mi-suscripcion", headers=soporte)
    assert r.status_code == 403 and r.json()["codigo"] == "soporte_invalido"


def test_cerrar_sesion_de_soporte(client, db, mundo):
    h = mundo["sa"]
    r = client.post("/api/plataforma/agencias/5/soporte", json={"motivo": "Ticket 7"}, headers=h).json()
    soporte = cab("activa-pro", {"Authorization": f"Bearer {r['token']}"})
    assert client.post(f"/api/plataforma/soporte/{r['sesion']['id']}/cerrar", headers=h).json()["activa"] is False
    assert client.get("/api/hoteles/", headers=soporte).json()["codigo"] == "soporte_invalido"
    assert client.get("/api/plataforma/soporte?activas=true", headers=h).json() == []
    assert len(client.get("/api/plataforma/soporte?id_agencia=5", headers=h).json()) == 1
    r = client.post(f"/api/plataforma/soporte/{r['sesion']['id']}/escritura", json={"motivo": "tarde"}, headers=h)
    assert r.status_code == 409
    assert client.post("/api/plataforma/soporte/999/cerrar", headers=h).status_code == 404


# ─── Aislamiento entre agencias ───────────────────────────────────────────


def test_admin_de_una_agencia_no_ve_la_suscripcion_ni_pagos_de_otra(client, db, mundo):
    # El token de la agencia 5 forzando la cabecera de la 2.
    forzado = cab("prueba-2", {"Authorization": mundo["admin5"]["Authorization"]})
    assert client.get("/api/mi-suscripcion", headers=forzado).status_code == 403
    assert client.get("/api/mi-suscripcion", headers=mundo["admin5"]).json()["agencia"]["id_agencia"] == 5
    assert client.get("/api/mi-suscripcion", headers=mundo["admin2"]).json()["agencia"]["id_agencia"] == 2
    assert client.get("/api/mi-suscripcion/accesos-soporte", headers=forzado).status_code == 403


def test_superadmin_crea_agencia_con_suscripcion(client, db, mundo):
    cuerpo = {
        "slug": "nueva",
        "nombre": "Nueva",
        "plan": "profesional",
        "admin": {"correo_electronico": "jefe@nueva.co", "password": "Segura123"},
    }
    r = client.post("/api/plataforma/agencias", json=cuerpo, headers=mundo["sa"])
    assert r.status_code == 201, r.text
    sus = _sus(db, r.json()["id_agencia"])
    assert sus.estado == "activa" and sus.plan.clave == "profesional"
    cuerpo.update(slug="otra", plan="inexistente")
    assert client.post("/api/plataforma/agencias", json=cuerpo, headers=mundo["sa"]).status_code == 409
