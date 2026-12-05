"""Correos con la marca de la agencia del usuario (hallazgo QA): el de
verificación de una agencia nueva salía con "Alik Tours" porque se armaba en
un hilo, fuera del contexto de la agencia, y el remitente era MAIL_FROM_NAME
fijo. Los correos de la PLATAFORMA a la agencia llevan la marca "AlikTours"."""

import re
from email.header import decode_header, make_header

import pytest

from app.core import reloj
from app.core.agencia import usar_agencia
from app.core.mail import _enlace
from app.services import marca
from tests.saas_util import AHORA

HS = {"X-Agencia": "viajes-sol"}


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


@pytest.fixture(autouse=True)
def _entorno(monkeypatch):
    reloj.fijar(AHORA)
    monkeypatch.setattr(marca, "ESPERAR_ENVIOS", True)
    monkeypatch.setenv("FRONTEND_URL", "http://sitio.test")


def _h(msg, clave):
    return str(make_header(decode_header(msg[clave])))


def _html(msg):
    return msg.get_payload()[1].get_payload(decode=True).decode()


def _alta(client, buzon):
    r = client.post("/api/registro-agencia", json=_cuerpo())
    assert r.status_code == 201, r.text
    return buzon[0]


def test_verificacion_de_agencia_nueva_sale_con_su_marca_y_enlace(client, buzon):
    correo = _alta(client, buzon)
    assert "Viajes Sol" in _h(correo, "Subject") and "Alik Tours" not in _h(correo, "Subject")
    assert _h(correo, "From").startswith("Viajes Sol <")
    html = _html(correo)
    assert "Viajes Sol" in html and "Alik Tours" not in html
    enlace = re.search(r'href="([^"]*/verify\?[^"]*)"', html).group(1)
    assert enlace.startswith("http://sitio.test/verify?token=") and enlace.endswith("&agencia=viajes-sol")


def test_reenvio_y_recuperacion_salen_con_la_marca_de_la_agencia_del_usuario(client, buzon):
    _alta(client, buzon)
    buzon.clear()
    r = client.post("/auth/resend-verification", json={"correo_electronico": "ana@viajessol.co"}, headers=HS)
    assert r.status_code == 200
    assert "Viajes Sol" in _h(buzon[-1], "Subject")
    assert "agencia=viajes-sol" in _html(buzon[-1])

    buzon.clear()
    r = client.post("/auth/forgot-password", json={"correo_electronico": "ana@viajessol.co"}, headers=HS)
    assert r.status_code == 200
    assert _h(buzon[-1], "Subject") == "Restablecer contraseña - Viajes Sol"
    assert _h(buzon[-1], "From").startswith("Viajes Sol <")
    html = _html(buzon[-1])
    assert re.search(
        r'href="http://sitio\.test/reset-password\?token=[^"&]+&amp;agencia=viajes-sol"', html
    ) or re.search(r'href="http://sitio\.test/reset-password\?token=[^"&]+&agencia=viajes-sol"', html)
    assert "Alik Tours" not in html


def test_la_agencia_1_sigue_con_su_marca_y_enlaces_sin_agencia(client, buzon, crear_usuario):
    usuario, _ = crear_usuario()
    r = client.post("/auth/forgot-password", json={"correo_electronico": usuario.correo_electronico})
    assert r.status_code == 200
    assert _h(buzon[-1], "Subject") == "Restablecer contraseña - Alik Tours"
    assert "agencia=" not in _html(buzon[-1])


def test_correos_de_la_plataforma_a_la_agencia_llevan_la_marca_aliktours(client, buzon):
    texto = _alta(client, buzon).get_payload()[0].get_payload(decode=True).decode()
    codigo = re.search(r"\b(\d{6})\b", texto).group(1)
    buzon.clear()
    r = client.post(
        "/auth/verify-email-code", json={"correo_electronico": "ana@viajessol.co", "codigo": codigo}, headers=HS
    )
    assert r.status_code == 200, r.text
    # Inicio de la prueba: correo de la plataforma (correo_suscripcion).
    aviso = next(m for m in buzon if "prueba" in _h(m, "Subject").lower())
    assert _h(aviso, "From").startswith("AlikTours <")
    html = _html(aviso)
    assert "el equipo de <strong" in html and ">AlikTours</strong>" in html
    assert ">Viajes Sol</div>" not in html and "Alik Tours" not in html


def test_enlace_respeta_la_base_de_la_agencia():
    assert _enlace("https://viajessol.co", "/verify", token="abc") == "https://viajessol.co/verify?token=abc"
    assert _enlace("http://x.test?agencia=sol", "/verify", token="t") == "http://x.test/verify?token=t&agencia=sol"
    assert _enlace("http://x.test/", "/profile") == "http://x.test/profile"


def test_marca_de_agencia_sin_sitio_config_usa_el_nombre_de_la_agencia(db):
    from app.models.agencia_model import Agencia

    ag = Agencia(slug="sin-sitio", nombre="Viajes Luna", plan="prueba", estado="activa")
    db.add(ag)
    db.commit()
    m = marca.marca_de_agencia(db, ag.id_agencia)
    assert m.nombre == "Viajes Luna"
    assert m.url_sitio.endswith("?agencia=sin-sitio")
    with usar_agencia(ag.id_agencia), marca.usar_marca(m):
        assert marca.obtener_marca().nombre == "Viajes Luna"
    # Desde un objeto de la base (p. ej. la reserva en el webhook de pagos):
    # la marca de SU agencia aunque la petición sea de la agencia 1.
    with usar_agencia(1):
        assert marca.marca_de_objeto(ag).nombre == "Viajes Luna"
    assert marca.marca_de_objeto(object()) is None
