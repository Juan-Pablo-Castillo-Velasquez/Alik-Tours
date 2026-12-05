"""Módulo "Mi agencia" y componentes nuevos del constructor de páginas.

Campos nuevos de la identidad (colores, tipografía, esquinas, horario,
mapa, representante, NIT con dígito de verificación, redes por dominio),
la dirección web según el plan y la validación por lista blanca de los
bloques carrusel, imagen_con_fotos, banner_imagen, cifras, itinerario,
logos y equipo (incluido el rechazo de URLs peligrosas).
"""

import pytest

from tests.saas_util import agencia_con_plan, cab, usuario


@pytest.fixture
def admin(crear_usuario):
    return crear_usuario(roles=("admin",), con_cliente=False)[1]


def _pagina(client, admin):
    r = client.post("/api/admin/paginas", json={"titulo": "Componentes", "estado": "publicada"}, headers=admin)
    assert r.status_code == 201, r.text
    return r.json()["id"]


def _seccion(client, admin, id_pagina, tipo, datos):
    return client.post(f"/api/admin/paginas/{id_pagina}/secciones", json={"tipo": tipo, "datos": datos}, headers=admin)


# ─── Identidad ampliada ────────────────────────────────────────────────────

MARCA = {
    "nombre_comercial": "Viajes Caribe",
    "descripcion": "Viajes a la medida por el Caribe colombiano.",
    "color_primario": "#0E5A8A",
    "color_secundario": "#F2B33D",
    "tipografia": "lora",
    "esquinas": "suaves",
    "horario": "Lunes a viernes, 8:00 a 18:00",
    "mapa_url": "https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3",
    "representante_legal": "Ana Pérez",
    "nit": "900.123.456-8",
    "logo_oscuro_url": "/uploads/sitio/logo-blanco.png",
    "instagram_url": "https://www.instagram.com/viajescaribe",
    "youtube_url": "https://youtu.be/abc",
}


def test_guarda_y_devuelve_los_campos_nuevos(client, admin):
    r = client.put("/api/admin/sitio", json=MARCA, headers=admin)
    assert r.status_code == 200, r.text
    publico = client.get("/api/sitio").json()
    for campo, valor in MARCA.items():
        assert publico[campo] == valor, campo


def test_vacios_de_los_campos_nuevos_se_guardan_como_nulos(client, admin):
    r = client.put(
        "/api/admin/sitio", json={"nombre_comercial": "Ok", "color_primario": "", "tipografia": ""}, headers=admin
    )
    assert r.status_code == 200
    assert r.json()["color_primario"] is None and r.json()["tipografia"] is None


@pytest.mark.parametrize(
    "campo,valor",
    [
        ("color_primario", "red"),
        ("color_primario", "#12345"),
        ("color_secundario", "#GGGGGG"),
        ("tipografia", "comic-sans"),
        ("esquinas", "redondas"),
        ("horario", "<b>24 horas</b>"),
        ("descripcion", "x" * 301),
        ("representante_legal", "<script>x</script>"),
        ("mapa_url", "https://evil.example.com/maps"),
        ("mapa_url", "javascript:alert(1)"),
        ("logo_oscuro_url", "javascript:alert(1)"),
        ("nit", "900123456-7"),  # dígito de verificación incorrecto
        ("nit", "900123456-77"),
        ("instagram_url", "https://facebook.com/viajes"),
        ("instagram_url", "http://instagram.com/viajes"),
        ("facebook_url", "https://facebook.com.evil.co/x"),
        ("tiktok_url", "javascript:alert(1)"),
        ("youtube_url", "https://vimeo.com/123"),
    ],
)
def test_rechaza_valores_invalidos_de_la_marca(client, admin, campo, valor):
    r = client.put("/api/admin/sitio", json={"nombre_comercial": "Ok", campo: valor}, headers=admin)
    assert r.status_code == 422, (campo, valor)


def test_nit_sin_digito_de_verificacion_se_acepta(client, admin):
    r = client.put("/api/admin/sitio", json={"nombre_comercial": "Ok", "nit": "900123456"}, headers=admin)
    assert r.status_code == 200


def test_sube_el_logo_para_fondo_oscuro(client, admin, monkeypatch):
    import app.routes.sitio_route as ruta

    monkeypatch.setattr(ruta, "guardar_imagen", lambda *a, **k: "/uploads/sitio/oscuro.png")
    png = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
    r = client.post(
        "/api/admin/sitio/imagen/logo_oscuro", files={"archivo": ("l.png", png, "image/png")}, headers=admin
    )
    assert r.status_code == 200, r.text
    assert r.json()["logo_oscuro_url"] == "/uploads/sitio/oscuro.png"


# ─── Dirección web ─────────────────────────────────────────────────────────


def test_direccion_web_de_la_agencia_fundadora(client, admin):
    r = client.get("/api/admin/sitio/direccion", headers=admin)
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["slug"] and d["url_sitio"].startswith("http")
    assert d["permite_dominio_propio"] is True  # sin suscripción: sin límites


def test_direccion_web_solo_lectura_en_plan_inicial(client, db):
    agencia_con_plan(db, 2, "agencia-b", "inicial", "activa")
    _, h = usuario(db, 2, "admin@b.co", ["admin"])
    db.expunge_all()
    d = client.get("/api/admin/sitio/direccion", headers=cab("agencia-b", h)).json()
    assert d["slug"] == "agencia-b"
    assert d["permite_dominio_propio"] is False
    assert d["plan"] == "inicial"


def test_direccion_web_exige_admin(client):
    assert client.get("/api/admin/sitio/direccion").status_code == 401


# ─── Componentes nuevos ────────────────────────────────────────────────────

VALIDOS = {
    "carrusel": {
        "titulo": "Destinos",
        "diapositivas": [
            {
                "imagen_url": "https://cdn.x.co/1.jpg",
                "alt": "Playa",
                "titulo": "Ejemplo",
                "boton_texto": "Ver",
                "boton_url": "/packages",
            },
            {"imagen_url": "/uploads/sitio/2.jpg", "titulo": "Ejemplo dos"},
        ],
        "autoplay": True,
        "intervalo": 5,
    },
    "imagen_con_fotos": {
        "titulo": "Así viajamos",
        "imagen_url": "https://cdn.x.co/g.jpg",
        "fotos": [{"url": "https://cdn.x.co/a.jpg", "alt": "A"}, {"url": "/b.jpg"}],
        "lado": "derecha",
    },
    "banner_imagen": {
        "titulo": "Ejemplo",
        "imagen_url": "https://cdn.x.co/b.jpg",
        "velo": "fuerte",
        "alineacion": "izquierda",
    },
    "cifras": {
        "items": [{"valor": "Ejemplo", "etiqueta": "años de experiencia"}, {"valor": "3.000", "etiqueta": "viajeros"}]
    },
    "itinerario": {
        "dias": [{"titulo": "Día 1: llegada", "descripcion": "Traslado"}, {"titulo": "Día 2", "imagen_url": "/d.jpg"}]
    },
    "logos": {
        "items": [{"imagen_url": "https://cdn.x.co/l.png", "nombre": "Hotel Ejemplo"}],
        "permiso_confirmado": True,
    },
    "equipo": {"items": [{"nombre": "Ejemplo: Ana", "cargo": "Asesora", "foto_url": "https://cdn.x.co/a.jpg"}]},
}


@pytest.mark.parametrize("tipo", list(VALIDOS))
def test_componentes_nuevos_validos(client, admin, tipo):
    id_pagina = _pagina(client, admin)
    r = _seccion(client, admin, id_pagina, tipo, VALIDOS[tipo])
    assert r.status_code == 201, r.text
    assert r.json()["tipo"] == tipo


@pytest.mark.parametrize("tipo", list(VALIDOS))
def test_componentes_nuevos_nacen_vacios(client, admin, tipo):
    id_pagina = _pagina(client, admin)
    assert _seccion(client, admin, id_pagina, tipo, {}).status_code == 201


INVALIDOS = [
    ("carrusel", {"diapositivas": [{"imagen_url": "javascript:alert(1)"}]}),
    ("carrusel", {"diapositivas": [{"boton_url": "//evil.example.com"}]}),
    ("carrusel", {"diapositivas": [{"titulo": "<img src=x onerror=1>"}]}),
    ("carrusel", {"diapositivas": [{}] * 11}),
    ("carrusel", {"intervalo": 1}),
    ("carrusel", {"html": "<b>x</b>"}),
    ("imagen_con_fotos", {"imagen_url": "data:image/png;base64,AAAA"}),
    ("imagen_con_fotos", {"fotos": [{"url": "javascript:alert(1)"}]}),
    ("imagen_con_fotos", {"fotos": [{"url": "/a.jpg"}] * 7}),
    ("imagen_con_fotos", {"lado": "arriba"}),
    ("banner_imagen", {"boton_url": "javascript:alert(1)"}),
    ("banner_imagen", {"velo": "ninguno"}),
    ("cifras", {"items": [{"valor": "1", "etiqueta": "x"}] * 5}),
    ("cifras", {"items": [{"valor": "", "etiqueta": "x"}]}),
    ("itinerario", {"dias": [{"titulo": "D1", "imagen_url": "vbscript:x"}]}),
    ("itinerario", {"dias": [{"descripcion": "sin título"}]}),
    ("logos", {"items": [{"imagen_url": "javascript:alert(1)", "nombre": "X"}]}),
    ("logos", {"items": [{"imagen_url": "/l.png", "nombre": "X", "enlace": "javascript:alert(1)"}]}),
    ("equipo", {"items": [{"nombre": "Ana", "foto_url": "data:text/html,<script>"}]}),
    ("equipo", {"items": [{"nombre": "<script>x</script>"}]}),
]


@pytest.mark.parametrize("tipo,datos", INVALIDOS)
def test_componentes_nuevos_rechazan_datos_peligrosos(client, admin, tipo, datos):
    id_pagina = _pagina(client, admin)
    assert _seccion(client, admin, id_pagina, tipo, datos).status_code == 422
