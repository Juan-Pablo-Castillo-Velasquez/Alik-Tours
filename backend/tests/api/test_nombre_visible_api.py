"""El panel saluda con el nombre registrado, no con el usuario sacado del
correo (hallazgo QA): el login, el código de verificación y /usuarios/me
devuelven `nombre`."""

import re

import pytest

from app.core import reloj
from tests.saas_util import AHORA

HS = {"X-Agencia": "viajes-sol"}


@pytest.fixture(autouse=True)
def _reloj():
    reloj.fijar(AHORA)


def _alta(client):
    cuerpo = {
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
    assert client.post("/api/registro-agencia", json=cuerpo).status_code == 201


def test_admin_del_alta_recibe_su_nombre_en_la_sesion_y_en_me(client, buzon):
    _alta(client)
    texto = buzon[0].get_payload()[0].get_payload(decode=True).decode()
    codigo = re.search(r"\b(\d{6})\b", texto).group(1)
    r = client.post(
        "/auth/verify-email-code", json={"correo_electronico": "ana@viajessol.co", "codigo": codigo}, headers=HS
    )
    assert r.status_code == 200, r.text
    assert r.json()["nombre"] == "Ana Pérez" and r.json()["username"] != "Ana Pérez"

    login = client.post("/auth/login", json={"username": "ana@viajessol.co", "password": "Segura123"}, headers=HS)
    assert login.status_code == 200, login.text
    assert login.json()["nombre"] == "Ana Pérez"

    me = client.get("/api/usuarios/me", headers={**HS, "Authorization": f"Bearer {login.json()['access_token']}"})
    assert me.status_code == 200 and me.json()["nombre"] == "Ana Pérez"


def test_cliente_usa_el_nombre_de_su_perfil(client, crear_usuario):
    _, headers = crear_usuario()
    assert client.get("/api/usuarios/me", headers=headers).json()["nombre"] == "Cliente"


def test_cuenta_sin_perfil_ni_alta_no_inventa_nombre(client, crear_usuario):
    _, headers = crear_usuario(roles=("admin",), con_cliente=False)
    assert client.get("/api/usuarios/me", headers=headers).json()["nombre"] is None
