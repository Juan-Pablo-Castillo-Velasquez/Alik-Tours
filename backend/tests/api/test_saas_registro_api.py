"""Alta pública de agencias (docs/SAAS-PRODUCTO.md §3.2-3.3, H2, H3)."""

import re
from datetime import timedelta

import pytest

from app.core import reloj
from app.models.agencia_model import Agencia
from app.models.sitio_model import SitioConfig
from app.models.suscripcion_model import Suscripcion
from app.models.user_model import Usuario
from tests.saas_util import AHORA


def _cuerpo(**extra):
    datos = {
        "nombre_agencia": "Viajes Sol",
        "slug": "viajes-sol",
        "nombre_admin": "Ana Pérez",
        "correo": "ana@viajessol.co",
        "password": "Segura123",
        "telefono": "300 123 4567",
        "pais": "Colombia",
        "ciudad": "Cartagena",
        "plan_interes": "profesional",
        "acepta_terminos": True,
        "acepta_tratamiento_datos": True,
        "terminos_version": "2026-12-02",
        "tratamiento_datos_version": "2026-12-02",
        "sitio_web": "",
    }
    datos.update(extra)
    return datos


def _todas(db, modelo):
    db.expire_all()
    return db.query(modelo).execution_options(todas_las_agencias=True)


@pytest.fixture(autouse=True)
def _reloj():
    reloj.fijar(AHORA)


def test_slug_disponible(client, db):
    r = client.get("/api/registro-agencia/slug-disponible?slug=viajes-sol").json()
    assert r == {"slug": "viajes-sol", "disponible": True, "motivo": None, "mensaje": None, "sugerencias": []}
    r = client.get("/api/registro-agencia/slug-disponible?slug=admin").json()
    assert r["disponible"] is False and r["motivo"] == "reservado"
    assert r["mensaje"] == "Este subdominio no está disponible" and r["sugerencias"]
    r = client.get("/api/registro-agencia/slug-disponible?slug=aliktours").json()
    assert r["motivo"] == "en_uso" and "aliktours-viajes" in r["sugerencias"]
    for malo in ("ab", "-abc", "abc-", "a--b", "con espacio", "x" * 31):
        assert client.get(f"/api/registro-agencia/slug-disponible?slug={malo}").json()["disponible"] is False, malo


def test_versiones_legales(client):
    assert client.get("/api/registro-agencia/legal").json()["terminos_version"] == "2026-12-02"


def test_registro_crea_agencia_suscripcion_admin_y_sitio(client, db, buzon):
    r = client.post("/api/registro-agencia", json=_cuerpo(), headers={"X-Forwarded-For": "181.1.2.3"})
    assert r.status_code == 201, r.text
    assert r.json()["slug"] == "viajes-sol" and r.json()["estado"] == "pendiente_verificacion"
    assert r.json()["url_panel"].endswith("/admin?agencia=viajes-sol")
    agencia = _todas(db, Agencia).filter_by(slug="viajes-sol").one()
    assert agencia.terminos_version == "2026-12-02" and agencia.terminos_ip == "181.1.2.3"
    assert agencia.telefono_contacto == "+573001234567" and agencia.ciudad == "Cartagena"
    assert agencia.estado == "activa" and agencia.plan == "prueba"
    sus = _todas(db, Suscripcion).filter_by(id_agencia=agencia.id_agencia).one()
    assert sus.estado == "pendiente_verificacion" and sus.prueba_fin is None
    admin = _todas(db, Usuario).filter_by(correo_electronico="ana@viajessol.co").one()
    assert admin.id_agencia == agencia.id_agencia and admin.verificado is False
    assert _todas(db, SitioConfig).filter_by(id_agencia=agencia.id_agencia).one().nombre_comercial == "Viajes Sol"
    # Correo de verificación con el enlace a la agencia y el código.
    assert len(buzon) == 1
    html = buzon[0].get_payload()[1].get_payload(decode=True).decode()
    assert "/verify?token=" in html and "agencia=viajes-sol" in html


def test_verificar_con_codigo_arranca_la_prueba_de_14_dias(client, db, buzon):
    client.post("/api/registro-agencia", json=_cuerpo())
    texto = buzon[0].get_payload()[0].get_payload(decode=True).decode()
    codigo = re.search(r"\b(\d{6})\b", texto).group(1)
    hs = {"X-Agencia": "viajes-sol"}
    # Sin verificar no inicia sesión.
    login = {"username": "ana@viajessol.co", "password": "Segura123"}
    assert client.post("/auth/login", json=login, headers=hs).status_code == 403
    r = client.post("/auth/verify-email-code", json={"correo_electronico": "ana@viajessol.co", "codigo": codigo},
                    headers=hs)
    assert r.status_code == 200, r.text
    sus = _todas(db, Suscripcion).one()
    assert sus.estado == "prueba" and sus.prueba_fin == AHORA + timedelta(days=14)
    token = {"Authorization": f"Bearer {r.json()['access_token']}", **hs}
    vista = client.get("/api/mi-suscripcion", headers=token).json()
    assert vista["estado"] == "prueba" and vista["dias_restantes"] == 14
    f = client.get("/api/agencia/funciones", headers=hs).json()
    assert f["sitio_en_prueba"] is True and f["funciones"]["modulo_vuelos"] is True


def test_verificar_con_enlace_tambien_arranca_la_prueba(client, db, buzon):
    client.post("/api/registro-agencia", json=_cuerpo())
    html = buzon[0].get_payload()[1].get_payload(decode=True).decode()
    token = re.search(r"token=([A-Za-z0-9_\-.]+)", html).group(1)
    r = client.post(f"/auth/verify-email?token={token}", headers={"X-Agencia": "viajes-sol"})
    assert r.status_code == 200, r.text
    assert _todas(db, Suscripcion).one().estado == "prueba"


def test_sin_verificar_no_invita_usuarios(client, db):
    from app.core.security import create_access_token

    client.post("/api/registro-agencia", json=_cuerpo())
    admin = _todas(db, Usuario).filter_by(correo_electronico="ana@viajessol.co").one()
    h = {
        "Authorization": "Bearer "
        + create_access_token({"sub": str(admin.id_usuario), "roles": ["admin"], "agencia": admin.id_agencia}),
        "X-Agencia": "viajes-sol",
    }
    nuevo = {"username": "asesor", "correo_electronico": "as@sol.co", "password": "Segura123", "roles": ["admin"]}
    r = client.post("/api/usuarios", json=nuevo, headers=h)
    assert r.status_code == 403 and r.json()["codigo"] == "verificacion_pendiente"


def test_slug_duplicado_o_reservado(client, db):
    assert client.post("/api/registro-agencia", json=_cuerpo()).status_code == 201
    r = client.post("/api/registro-agencia", json=_cuerpo(correo="otra@sol.co"))
    assert r.status_code == 409 and r.json()["codigo"] == "slug_no_disponible" and r.json()["sugerencias"]
    r = client.post("/api/registro-agencia", json=_cuerpo(slug="admin", correo="x@sol.co"))
    assert r.status_code == 409


def test_sin_slug_se_sugiere_uno_unico(client, db):
    assert client.post("/api/registro-agencia", json=_cuerpo()).status_code == 201
    r = client.post("/api/registro-agencia", json=_cuerpo(slug=None, correo="b@sol.co"))
    assert r.status_code == 201 and r.json()["slug"] == "viajes-sol-viajes"


def test_correo_que_ya_administra_una_agencia(client, db):
    client.post("/api/registro-agencia", json=_cuerpo())
    r = client.post("/api/registro-agencia", json=_cuerpo(slug="otra-agencia"))
    assert r.status_code == 409 and r.json()["codigo"] == "correo_en_uso"


def test_terminos_sin_aceptar_no_crea_nada(client, db):
    r = client.post("/api/registro-agencia", json=_cuerpo(acepta_terminos=False))
    assert r.status_code == 422
    r = client.post("/api/registro-agencia", json=_cuerpo(acepta_tratamiento_datos=False))
    assert r.status_code == 422
    r = client.post("/api/registro-agencia", json=_cuerpo(terminos_version="2025-01-01"))
    assert r.status_code == 422 and r.json()["codigo"] == "version_desactualizada"
    assert _todas(db, Agencia).count() == 1


def test_validaciones_de_campos(client):
    assert client.post("/api/registro-agencia", json=_cuerpo(telefono="123")).status_code == 422
    assert client.post("/api/registro-agencia", json=_cuerpo(password="corta")).status_code == 422
    assert client.post("/api/registro-agencia", json=_cuerpo(nombre_agencia="<b>x</b>")).status_code == 422


def test_honeypot_responde_igual_y_no_crea_nada(client, db, buzon):
    r = client.post("/api/registro-agencia", json=_cuerpo(sitio_web="http://spam.example"))
    assert r.status_code == 201 and r.json()["estado"] == "pendiente_verificacion"
    assert _todas(db, Agencia).count() == 1 and buzon == []


def test_limite_por_ip(client):
    for i in range(5):
        r = client.post("/api/registro-agencia", json=_cuerpo(slug=f"agencia-{i}", correo=f"a{i}@sol.co"))
        assert r.status_code == 201, r.text
    r = client.post("/api/registro-agencia", json=_cuerpo(slug="agencia-6", correo="a6@sol.co"))
    assert r.status_code == 429


def test_proceso_periodico_cancela_altas_sin_verificar(client, db):
    from app.services.suscripciones import procesar_vencimientos

    client.post("/api/registro-agencia", json=_cuerpo())
    reloj.fijar(AHORA + timedelta(days=8))
    procesar_vencimientos(db)
    assert _todas(db, Suscripcion).one().estado == "cancelada"
