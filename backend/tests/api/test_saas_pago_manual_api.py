"""Pago manual de la suscripción (transferencia/Nequi) y su verificación
por el superadmin (docs/SAAS-PRODUCTO.md §2.4, H9)."""

from datetime import timedelta

import pytest

from app.core import reloj
from app.models.suscripcion_model import AuditoriaPlataforma, PagoSuscripcion, Suscripcion
from app.services.planes_catalogo import configuracion
from tests.saas_util import AHORA, agencia_con_plan, cab, usuario

B = "viajes-b"
PDF = b"%PDF-1.4\n" + b"0" * 2048


def _sus(db) -> Suscripcion:
    db.expire_all()
    return db.query(Suscripcion).execution_options(todas_las_agencias=True).filter_by(id_agencia=2).one()


def _asuntos(buzon):
    from email.header import decode_header, make_header

    return [str(make_header(decode_header(m["Subject"]))) for m in buzon]


@pytest.fixture
def escenario(db):
    reloj.fijar(AHORA)
    agencia_con_plan(db, 2, B, "prueba", "prueba", prueba_fin=AHORA + timedelta(days=5))
    _, admin = usuario(db, 2, "admin@b.co", ["admin"])
    _, sa = usuario(db, None, "root@plataforma.co", ["superadmin"], sin_agencia=True)
    cfg = configuracion(db)
    cfg.datos_pago_manual = {"banco": "Banco de Ejemplo", "nequi": "3000000000", "titular": "Ejemplo SAS"}
    db.commit()
    return cab(B, admin), sa


def _reportar(client, h, **extra):
    datos = {"plan": "profesional", "ciclo": "mensual", "metodo": "nequi", "referencia": "M123456", **extra}
    archivos = {"comprobante": ("comprobante.pdf", PDF, "application/pdf")}
    return client.post("/api/mi-suscripcion/pagos-manuales", data=datos, files=archivos, headers=h)


def test_datos_de_pago_salen_de_la_configuracion(client, escenario):
    h, _ = escenario
    r = client.get("/api/mi-suscripcion/pago-manual?plan=profesional&ciclo=anual", headers=h)
    assert r.status_code == 200
    assert r.json()["monto_cop"] == 2990000 and r.json()["datos_pago"]["banco"] == "Banco de Ejemplo"


def test_reportar_pago_queda_pendiente_y_lo_ve_el_superadmin(client, db, escenario):
    h, sa = escenario
    r = _reportar(client, h)
    assert r.status_code == 201, r.text
    pago = r.json()
    assert pago["estado"] == "pendiente_verificacion" and pago["monto_cop"] == 299000
    assert pago["tiene_comprobante"] is True and pago["plan"] == "profesional"
    lista = client.get("/api/plataforma/pagos-suscripcion?estado=pendiente_verificacion", headers=sa).json()
    assert [p["id"] for p in lista] == [pago["id"]] and lista[0]["agencia"]["slug"] == B
    r = client.get(f"/api/plataforma/pagos-suscripcion/{pago['id']}/comprobante", headers=sa)
    assert r.status_code == 200 and r.content.startswith(b"%PDF")
    vista = client.get("/api/mi-suscripcion", headers=h).json()
    assert vista["aviso"]["tipo"] == "pago_en_revision" and vista["pago_pendiente"]["id"] == pago["id"]
    # Solo uno pendiente a la vez.
    r = _reportar(client, h)
    assert r.status_code == 409 and r.json()["codigo"] == "pago_pendiente_existente"


def test_comprobante_invalido(client, escenario):
    h, _ = escenario
    datos = {"plan": "profesional", "metodo": "nequi", "referencia": "M1234"}
    exe = {"comprobante": ("virus.exe", b"MZ\x90\x00" * 100, "application/octet-stream")}
    r = client.post("/api/mi-suscripcion/pagos-manuales", data=datos, files=exe, headers=h)
    assert r.status_code == 422 and r.json()["codigo"] == "comprobante_invalido"
    grande = {"comprobante": ("g.pdf", b"%PDF" + b"0" * (8 * 1024 * 1024), "application/pdf")}
    r = client.post("/api/mi-suscripcion/pagos-manuales", data=datos, files=grande, headers=h)
    assert r.status_code == 422 and r.json()["detail"] == "El comprobante debe ser JPG, PNG o PDF de máximo 5 MB."


def test_sin_comprobante_tambien_se_puede(client, escenario):
    h, _ = escenario
    r = client.post(
        "/api/mi-suscripcion/pagos-manuales",
        data={"plan": "inicial", "metodo": "transferencia", "referencia": "TR-998"},
        headers=h,
    )
    assert r.status_code == 201 and r.json()["tiene_comprobante"] is False


def test_aprobar_anual_activa_por_12_meses_audita_y_avisa(client, db, escenario, buzon):
    h, sa = escenario
    id_pago = _reportar(client, h, ciclo="anual").json()["id"]
    r = client.post(f"/api/plataforma/pagos-suscripcion/{id_pago}/aprobar", headers=sa)
    assert r.status_code == 200 and r.json()["estado"] == "aprobado"
    sus = _sus(db)
    assert sus.estado == "activa" and sus.plan.clave == "profesional" and sus.ciclo == "anual"
    assert sus.metodo_cobro == "manual" and sus.periodo_fin == AHORA.replace(year=2028)
    acciones = {a.accion for a in db.query(AuditoriaPlataforma).all()}
    assert {"pago_manual.reportar", "pago_manual.aprobar", "suscripcion.transicion"} <= acciones
    assert "Tu plan Profesional está activo" in _asuntos(buzon)
    r = client.post(f"/api/plataforma/pagos-suscripcion/{id_pago}/aprobar", headers=sa)
    assert r.status_code == 409


def test_renovar_extiende_desde_el_fin_del_periodo(client, db, escenario):
    h, sa = escenario
    id1 = _reportar(client, h).json()["id"]
    client.post(f"/api/plataforma/pagos-suscripcion/{id1}/aprobar", headers=sa)
    reloj.fijar(AHORA + timedelta(days=20))
    id2 = _reportar(client, h).json()["id"]
    client.post(f"/api/plataforma/pagos-suscripcion/{id2}/aprobar", headers=sa)
    assert _sus(db).periodo_fin == AHORA.replace(month=5)


def test_rechazar_exige_motivo_y_lo_envia(client, db, escenario, buzon):
    h, sa = escenario
    id_pago = _reportar(client, h).json()["id"]
    assert client.post(f"/api/plataforma/pagos-suscripcion/{id_pago}/rechazar", headers=sa).status_code == 422
    r = client.post(f"/api/plataforma/pagos-suscripcion/{id_pago}/rechazar", json={"motivo": "  "}, headers=sa)
    assert r.status_code == 422
    r = client.post(
        f"/api/plataforma/pagos-suscripcion/{id_pago}/rechazar",
        json={"motivo": "La referencia no aparece en el extracto"},
        headers=sa,
    )
    assert r.status_code == 200 and r.json()["estado"] == "rechazado"
    assert _sus(db).estado == "prueba"
    assert "No pudimos verificar tu pago" in _asuntos(buzon)
    texto = buzon[-1].get_payload()[0].get_payload(decode=True).decode()
    assert "La referencia no aparece en el extracto" in texto


def test_pago_aprobado_reactiva_una_agencia_suspendida(client, db, escenario):
    h, sa = escenario
    reloj.fijar(AHORA + timedelta(days=9))
    client.post("/api/plataforma/suscripciones/procesar", headers=sa)
    assert _sus(db).estado == "suspendida"
    id_pago = _reportar(client, h).json()["id"]
    client.post(f"/api/plataforma/pagos-suscripcion/{id_pago}/aprobar", headers=sa)
    assert _sus(db).estado == "activa"
    assert client.get("/api/hoteles/", headers=h).status_code == 200


def test_historial_de_pagos_es_de_cada_agencia(client, db, escenario):
    h, sa = escenario
    _reportar(client, h)
    agencia_con_plan(db, 3, "viajes-c", "prueba", "prueba", prueba_fin=AHORA + timedelta(days=5))
    _, admin_c = usuario(db, 3, "admin@c.co", ["admin"])
    assert client.get("/api/mi-suscripcion/pagos", headers=cab("viajes-c", admin_c)).json() == []
    assert len(client.get("/api/mi-suscripcion/pagos", headers=h).json()) == 1
    assert db.query(PagoSuscripcion).execution_options(todas_las_agencias=True).count() == 1
