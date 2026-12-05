"""Constructor avanzado: borrador/publicado, versiones, programación,
papelera, slugs con redirección, diseño por sección, bloques nuevos, menús,
vista previa privada y biblioteca de medios.
"""

from datetime import UTC, datetime, timedelta

import pytest

from app.models.sitio_model import Pagina, PaginaVersion, Seccion
from app.repositories.sitio_repository import MAX_VERSIONES, PaginaRepository
from app.routes import medios_route


@pytest.fixture
def admin(crear_usuario):
    return crear_usuario(roles=("admin",), con_cliente=False)[1]


@pytest.fixture
def cliente(crear_usuario):
    return crear_usuario(roles=("cliente",))[1]


@pytest.fixture
def inicio(db):
    pagina = Pagina(slug="inicio", titulo="Inicio", estado="publicada", es_inicio=True)
    db.add(pagina)
    db.flush()
    db.add(Seccion(id_pagina=pagina.id, tipo="inicio_hero", orden=0, visible=True, datos={}, estilo={}))
    db.commit()
    return PaginaRepository.publicar(db, pagina.id)


def _crear(client, h, **extra):
    r = client.post("/api/admin/paginas", json={"titulo": "Nosotros", **extra}, headers=h)
    assert r.status_code == 201, r.text
    return r.json()


def _agregar(client, h, id_pagina, tipo, datos=None, **extra):
    r = client.post(
        f"/api/admin/paginas/{id_pagina}/secciones", json={"tipo": tipo, "datos": datos, **extra}, headers=h
    )
    assert r.status_code == 201, r.text
    return r.json()


def _publicar(client, h, id_pagina, **cuerpo):
    r = client.post(f"/api/admin/paginas/{id_pagina}/publicar", json=cuerpo or None, headers=h)
    assert r.status_code == 200, r.text
    return r.json()


def _publica(client, slug):
    return client.get(f"/api/paginas/{slug}")


# ─── Permisos ──────────────────────────────────────────────────────────────

RUTAS_NUEVAS = [
    ("get", "/api/admin/paginas?papelera=true", None),
    ("post", "/api/admin/paginas/1/publicar", None),
    ("post", "/api/admin/paginas/1/programar", {"publicar_en": "2030-01-01T00:00:00Z"}),
    ("delete", "/api/admin/paginas/1/programar", None),
    ("post", "/api/admin/paginas/1/vista-previa", None),
    ("get", "/api/admin/paginas/1/versiones", None),
    ("post", "/api/admin/paginas/1/versiones/1/restaurar", None),
    ("post", "/api/admin/paginas/1/restaurar", None),
    ("delete", "/api/admin/paginas/1/definitivo", None),
    ("post", "/api/admin/paginas/acciones", {"ids": [1], "accion": "publicar"}),
    ("post", "/api/admin/paginas/1/secciones/1/duplicar", None),
    ("get", "/api/admin/sitio/menus", None),
    ("put", "/api/admin/sitio/menus", {"principal": []}),
    ("get", "/api/admin/medios", None),
    ("put", "/api/admin/medios/1", {"alt": "x"}),
    ("delete", "/api/admin/medios/1", None),
]


@pytest.mark.parametrize("metodo,ruta,cuerpo", RUTAS_NUEVAS)
def test_rutas_nuevas_solo_admin(client, cliente, metodo, ruta, cuerpo):
    kwargs = {"json": cuerpo} if cuerpo is not None else {}
    assert getattr(client, metodo)(ruta, **kwargs).status_code == 401
    assert getattr(client, metodo)(ruta, headers=cliente, **kwargs).status_code == 403


def test_subir_medio_exige_admin(client, cliente):
    archivos = {"archivo": ("a.png", b"\x89PNG\r\n\x1a\n" + b"0" * 10, "image/png")}
    assert client.post("/api/admin/medios", files=archivos).status_code == 401
    assert client.post("/api/admin/medios", files=archivos, headers=cliente).status_code == 403


# ─── Borrador y publicado ──────────────────────────────────────────────────


def test_editar_no_cambia_lo_publicado_hasta_publicar(client, admin):
    pagina = _crear(client, admin)
    texto = _agregar(client, admin, pagina["id"], "texto", {"titulo": "Versión 1"})
    assert _publica(client, pagina["slug"]).status_code == 404  # borrador

    publicada = _publicar(client, admin, pagina["id"])
    assert publicada["estado"] == "publicada"
    assert publicada["tiene_publicacion"] is True and publicada["cambios_sin_publicar"] is False
    assert _publica(client, pagina["slug"]).json()["secciones"][0]["datos"]["titulo"] == "Versión 1"

    r = client.put(
        f"/api/admin/paginas/{pagina['id']}/secciones/{texto['id']}",
        json={"datos": {"titulo": "Versión 2"}},
        headers=admin,
    )
    assert r.status_code == 200
    client.put(f"/api/admin/paginas/{pagina['id']}", json={"titulo": "Otro título"}, headers=admin)
    detalle = client.get(f"/api/admin/paginas/{pagina['id']}", headers=admin).json()
    assert detalle["cambios_sin_publicar"] is True
    publica = _publica(client, pagina["slug"]).json()
    assert publica["titulo"] == "Nosotros"
    assert publica["secciones"][0]["datos"]["titulo"] == "Versión 1"

    _publicar(client, admin, pagina["id"], nota="Cambio de título")
    publica = _publica(client, pagina["slug"]).json()
    assert publica["titulo"] == "Otro título"
    assert publica["secciones"][0]["datos"]["titulo"] == "Versión 2"


def test_despublicar_y_volver_a_mostrar(client, admin):
    pagina = _crear(client, admin)
    _publicar(client, admin, pagina["id"])
    r = client.put(f"/api/admin/paginas/{pagina['id']}/estado", json={"estado": "borrador"}, headers=admin)
    assert r.status_code == 200
    assert _publica(client, pagina["slug"]).status_code == 404
    client.put(f"/api/admin/paginas/{pagina['id']}/estado", json={"estado": "publicada"}, headers=admin)
    assert _publica(client, pagina["slug"]).status_code == 200


def test_crear_publicada_crea_version(client, admin):
    pagina = _crear(client, admin, estado="publicada")
    assert pagina["tiene_publicacion"] is True
    assert _publica(client, pagina["slug"]).status_code == 200


def test_oculta_con_y_sin_acceso_por_enlace(client, admin):
    pagina = _crear(client, admin, en_menu=True)
    _publicar(client, admin, pagina["id"], estado="oculta")
    assert _publica(client, pagina["slug"]).status_code == 404
    client.put(f"/api/admin/paginas/{pagina['id']}", json={"acceso_por_enlace": True}, headers=admin)
    r = _publica(client, pagina["slug"])
    assert r.status_code == 200 and r.json()["noindex"] is True
    # Nunca en menús ni sitemap.
    assert client.get("/api/paginas/menu").json() == []
    assert pagina["slug"] not in client.get("/api/paginas/sitemap.xml").text
    # Publicar de nuevo una oculta la mantiene oculta.
    assert _publicar(client, admin, pagina["id"])["estado"] == "oculta"


def test_seo_por_pagina(client, admin):
    pagina = _crear(client, admin)
    r = client.put(
        f"/api/admin/paginas/{pagina['id']}",
        json={"seo_titulo": "Viajes a Cartagena", "seo_imagen_url": "/uploads/sitio/a.jpg", "noindex": True},
        headers=admin,
    )
    assert r.status_code == 200, r.text
    _publicar(client, admin, pagina["id"])
    publica = _publica(client, pagina["slug"]).json()
    assert publica["seo_titulo"] == "Viajes a Cartagena" and publica["noindex"] is True
    assert pagina["slug"] not in client.get("/api/paginas/sitemap.xml").text
    for malo in ({"seo_titulo": "x" * 71}, {"seo_imagen_url": "javascript:alert(1)"}, {"seo_titulo": "<b>x</b>"}):
        assert client.put(f"/api/admin/paginas/{pagina['id']}", json=malo, headers=admin).status_code == 422


def test_sitemap_lista_publicadas_indexables(client, admin):
    pagina = _crear(client, admin)
    _publicar(client, admin, pagina["id"])
    r = client.get("/api/paginas/sitemap.xml")
    assert r.status_code == 200 and r.headers["content-type"].startswith("application/xml")
    assert f"/p/{pagina['slug']}</loc>" in r.text


# ─── Versiones ─────────────────────────────────────────────────────────────


def test_historial_y_restaurar_version(client, admin):
    pagina = _crear(client, admin)
    texto = _agregar(client, admin, pagina["id"], "texto", {"titulo": "Primera"})
    _publicar(client, admin, pagina["id"], nota="Primera")
    client.put(
        f"/api/admin/paginas/{pagina['id']}/secciones/{texto['id']}",
        json={"datos": {"titulo": "Segunda"}},
        headers=admin,
    )
    _agregar(client, admin, pagina["id"], "separador")
    _publicar(client, admin, pagina["id"])

    versiones = client.get(f"/api/admin/paginas/{pagina['id']}/versiones", headers=admin).json()
    assert [v["numero"] for v in versiones] == [2, 1]
    assert versiones[0]["es_publicada"] and not versiones[1]["es_publicada"]
    assert versiones[1]["nota"] == "Primera" and versiones[1]["total_secciones"] == 1

    r = client.post(f"/api/admin/paginas/{pagina['id']}/versiones/{versiones[1]['id']}/restaurar", headers=admin)
    assert r.status_code == 200, r.text
    detalle = r.json()
    assert [s["datos"].get("titulo") for s in detalle["secciones"]] == ["Primera"]
    assert detalle["cambios_sin_publicar"] is True
    # Restaurar no publica.
    assert len(_publica(client, pagina["slug"]).json()["secciones"]) == 2

    otra = _crear(client, admin, titulo="Otra")
    r = client.post(f"/api/admin/paginas/{otra['id']}/versiones/{versiones[1]['id']}/restaurar", headers=admin)
    assert r.status_code == 404


def test_versiones_se_podan_sin_perder_la_publicada(client, admin, db):
    pagina = _crear(client, admin)
    for _ in range(MAX_VERSIONES + 3):
        _publicar(client, admin, pagina["id"])
    total = db.query(PaginaVersion).filter(PaginaVersion.id_pagina == pagina["id"]).count()
    assert total == MAX_VERSIONES
    fila = db.get(Pagina, pagina["id"])
    assert db.get(PaginaVersion, fila.id_version_publicada) is not None


# ─── Programación ──────────────────────────────────────────────────────────


def test_programar_publicacion(client, admin, db):
    pagina = _crear(client, admin)
    _agregar(client, admin, pagina["id"], "texto", {"titulo": "Promo"})
    cuando = (datetime.now(UTC) + timedelta(days=1)).isoformat()
    r = client.post(f"/api/admin/paginas/{pagina['id']}/programar", json={"publicar_en": cuando}, headers=admin)
    assert r.status_code == 200, r.text
    assert r.json()["publicar_en"] is not None
    assert _publica(client, pagina["slug"]).status_code == 404

    # Llega la hora (se simula moviendo la fecha al pasado).
    fila = db.get(Pagina, pagina["id"])
    fila.publicar_en = datetime.now(UTC).replace(tzinfo=None) - timedelta(minutes=1)
    db.commit()
    r = _publica(client, pagina["slug"])
    assert r.status_code == 200 and r.json()["secciones"][0]["datos"]["titulo"] == "Promo"
    detalle = client.get(f"/api/admin/paginas/{pagina['id']}", headers=admin).json()
    assert detalle["estado"] == "publicada" and detalle["publicar_en"] is None


def test_programar_valida_fecha_y_se_puede_cancelar(client, admin):
    pagina = _crear(client, admin)
    pasado = (datetime.now(UTC) - timedelta(hours=1)).isoformat()
    lejos = (datetime.now(UTC) + timedelta(days=400)).isoformat()
    for fecha in (pasado, lejos):
        r = client.post(f"/api/admin/paginas/{pagina['id']}/programar", json={"publicar_en": fecha}, headers=admin)
        assert r.status_code == 422
    manana = (datetime.now(UTC) + timedelta(days=1)).isoformat()
    client.post(f"/api/admin/paginas/{pagina['id']}/programar", json={"publicar_en": manana}, headers=admin)
    r = client.delete(f"/api/admin/paginas/{pagina['id']}/programar", headers=admin)
    assert r.status_code == 200 and r.json()["publicar_en"] is None


# ─── Papelera ──────────────────────────────────────────────────────────────


def test_papelera_restaurar_y_borrar_definitivo(client, admin, db):
    pagina = _crear(client, admin)
    _agregar(client, admin, pagina["id"], "texto", {"titulo": "Hola"})
    _publicar(client, admin, pagina["id"])

    # Borrar definitivo sin pasar por la papelera no se permite.
    assert client.delete(f"/api/admin/paginas/{pagina['id']}/definitivo", headers=admin).status_code == 409
    assert client.delete(f"/api/admin/paginas/{pagina['id']}", headers=admin).status_code == 204
    assert _publica(client, pagina["slug"]).status_code == 404
    assert pagina["id"] not in [p["id"] for p in client.get("/api/admin/paginas", headers=admin).json()]
    papelera = client.get("/api/admin/paginas?papelera=true", headers=admin).json()
    assert [p["id"] for p in papelera] == [pagina["id"]]
    # En la papelera no se edita.
    r = client.post(f"/api/admin/paginas/{pagina['id']}/secciones", json={"tipo": "texto"}, headers=admin)
    assert r.status_code == 409

    r = client.post(f"/api/admin/paginas/{pagina['id']}/restaurar", headers=admin)
    assert r.status_code == 200 and r.json()["estado"] == "borrador"
    assert _publica(client, pagina["slug"]).status_code == 404  # vuelve como borrador
    assert client.post(f"/api/admin/paginas/{pagina['id']}/restaurar", headers=admin).status_code == 409

    client.delete(f"/api/admin/paginas/{pagina['id']}", headers=admin)
    assert client.delete(f"/api/admin/paginas/{pagina['id']}/definitivo", headers=admin).status_code == 204
    assert db.query(PaginaVersion).filter(PaginaVersion.id_pagina == pagina["id"]).count() == 0


def test_inicio_no_va_a_la_papelera(client, admin, inicio):
    assert client.delete(f"/api/admin/paginas/{inicio.id}", headers=admin).status_code == 409
    assert client.delete(f"/api/admin/paginas/{inicio.id}/definitivo", headers=admin).status_code == 409


# ─── Slug y redirecciones ──────────────────────────────────────────────────


def test_cambiar_slug_deja_redireccion(client, admin):
    pagina = _crear(client, admin, titulo="Ofertas")
    _publicar(client, admin, pagina["id"])
    r = client.put(f"/api/admin/paginas/{pagina['id']}", json={"slug": "ofertas-2027"}, headers=admin)
    assert r.status_code == 200
    viejo = _publica(client, "ofertas")
    assert viejo.status_code == 200 and viejo.json()["slug"] == "ofertas-2027"
    # Otro cambio: el primer slug sigue funcionando (sin cadenas).
    client.put(f"/api/admin/paginas/{pagina['id']}", json={"slug": "ofertas-final"}, headers=admin)
    assert _publica(client, "ofertas").json()["slug"] == "ofertas-final"
    assert _publica(client, "ofertas-2027").json()["slug"] == "ofertas-final"
    # Una página nueva puede reclamar un slug viejo.
    nueva = _crear(client, admin, titulo="Nueva", slug="ofertas")
    _publicar(client, admin, nueva["id"])
    assert _publica(client, "ofertas").json()["titulo"] == "Nueva"


@pytest.mark.parametrize("slug", ["menu", "vista-previa", "Con Espacios", "con_guion_bajo", "-x", "a" * 81])
def test_slug_invalido_o_reservado(client, admin, slug):
    pagina = _crear(client, admin)
    assert client.put(f"/api/admin/paginas/{pagina['id']}", json={"slug": slug}, headers=admin).status_code == 422
    assert client.post("/api/admin/paginas", json={"titulo": "X", "slug": slug}, headers=admin).status_code == 422


def test_slug_generado_evita_reservados(client, admin):
    assert _crear(client, admin, titulo="Menú")["slug"] == "menu-pagina"


# ─── Vista previa privada ──────────────────────────────────────────────────


def test_vista_previa_muestra_el_borrador_con_token(client, admin):
    from app.core.security import create_access_token

    pagina = _crear(client, admin)
    _agregar(client, admin, pagina["id"], "texto", {"titulo": "Borrador secreto"})
    r = client.post(f"/api/admin/paginas/{pagina['id']}/vista-previa", headers=admin)
    assert r.status_code == 200
    token = r.json()["token"]
    previa = client.get(f"/api/paginas/vista-previa/{token}")
    assert previa.status_code == 200
    assert previa.headers["cache-control"] == "no-store"
    cuerpo = previa.json()
    assert cuerpo["vista_previa"] is True and cuerpo["noindex"] is True
    assert cuerpo["secciones"][0]["datos"]["titulo"] == "Borrador secreto"
    # Token inválido o de otro tipo (uno de sesión) no sirve.
    assert client.get("/api/paginas/vista-previa/no-es-un-token").status_code == 404
    sesion = create_access_token({"sub": "1", "pagina": pagina["id"]})
    assert client.get(f"/api/paginas/vista-previa/{sesion}").status_code == 404
    # Ni con la página en la papelera.
    client.delete(f"/api/admin/paginas/{pagina['id']}", headers=admin)
    assert client.get(f"/api/paginas/vista-previa/{token}").status_code == 404


# ─── Secciones: insertar, duplicar, estilo ─────────────────────────────────


def test_insertar_en_posicion_y_duplicar(client, admin):
    pagina = _crear(client, admin)
    a = _agregar(client, admin, pagina["id"], "texto", {"titulo": "A"})
    _agregar(client, admin, pagina["id"], "texto", {"titulo": "C"})
    _agregar(client, admin, pagina["id"], "texto", {"titulo": "B"}, posicion=1)
    r = client.post(f"/api/admin/paginas/{pagina['id']}/secciones/{a['id']}/duplicar", headers=admin)
    assert r.status_code == 201 and r.json()["orden"] == 1
    secciones = client.get(f"/api/admin/paginas/{pagina['id']}", headers=admin).json()["secciones"]
    assert [s["datos"]["titulo"] for s in secciones] == ["A", "A", "B", "C"]
    assert [s["orden"] for s in secciones] == [0, 1, 2, 3]


def test_estilo_se_guarda_normalizado(client, admin):
    pagina = _crear(client, admin)
    hero = _agregar(
        client,
        admin,
        pagina["id"],
        "hero",
        {"titulo": "Hola"},
        estilo={"fondo": "imagen", "fondo_imagen_url": "/uploads/sitio/a.jpg", "variante": "fondo"},
    )
    assert hero["estilo"]["fondo"] == "imagen" and hero["estilo"]["espaciado"] == "normal"
    r = client.put(
        f"/api/admin/paginas/{pagina['id']}/secciones/{hero['id']}",
        json={"estilo": {"espaciado": "amplio", "animacion": "suave", "ocultar_movil": True}},
        headers=admin,
    )
    assert r.status_code == 200
    assert r.json()["estilo"]["espaciado"] == "amplio" and r.json()["datos"]["titulo"] == "Hola"
    _publicar(client, admin, pagina["id"])
    assert _publica(client, pagina["slug"]).json()["secciones"][0]["estilo"]["ocultar_movil"] is True


@pytest.mark.parametrize(
    "tipo,estilo",
    [
        ("texto", {"fondo": "rojo"}),
        ("texto", {"fondo": "imagen"}),  # sin imagen
        ("texto", {"fondo": "imagen", "fondo_imagen_url": "javascript:alert(1)"}),
        ("texto", {"espaciado": "gigante"}),
        ("texto", {"ancho": "100vw"}),
        ("texto", {"variante": "dividido"}),  # variante de otro tipo
        ("tarjetas", {"variante": "5"}),
        ("texto", {"ocultar_movil": True, "ocultar_escritorio": True}),
        ("texto", {"css": "color:red"}),
        ("texto", {"animacion": "rebote"}),
        ("inicio_hero", {"fondo": "oscuro"}),  # bloques del inicio: solo visibilidad/animación
    ],
)
def test_estilo_rechaza_valores_fuera_de_la_lista_blanca(client, admin, inicio, tipo, estilo):
    r = client.post(f"/api/admin/paginas/{inicio.id}/secciones", json={"tipo": tipo, "estilo": estilo}, headers=admin)
    assert r.status_code == 422, r.text


def test_bloque_del_inicio_admite_visibilidad_por_dispositivo(client, admin, inicio):
    hero = client.get(f"/api/admin/paginas/{inicio.id}", headers=admin).json()["secciones"][0]
    r = client.put(
        f"/api/admin/paginas/{inicio.id}/secciones/{hero['id']}",
        json={"estilo": {"ocultar_movil": True, "animacion": "suave"}},
        headers=admin,
    )
    assert r.status_code == 200, r.text


def test_actualizar_seccion_sin_nada_falla(client, admin):
    pagina = _crear(client, admin)
    s = _agregar(client, admin, pagina["id"], "texto")
    assert (
        client.put(f"/api/admin/paginas/{pagina['id']}/secciones/{s['id']}", json={}, headers=admin).status_code == 422
    )


# ─── Bloques nuevos ────────────────────────────────────────────────────────

BLOQUES_VALIDOS = [
    (
        "hero",
        {"titulo": "Viaja", "boton_texto": "Ver", "boton_url": "/packages", "imagen_url": "https://cdn.x.co/a.jpg"},
    ),
    ("texto_enriquecido", {"contenido": "**Hola** *mundo*\n\n- uno\n- [dos](https://x.co)\n\n1. tres\n\n## Sub"}),
    (
        "testimonios",
        {"items": [{"nombre": "Ana", "texto": "Gran viaje", "detalle": "Cartagena"}], "permiso_confirmado": True},
    ),
    ("destacados", {"fuente": "hoteles", "modo": "seleccion", "ids": [1, 2], "limite": 4}),
    ("destacados", {"fuente": "paquetes", "modo": "filtro", "destino": "Cartagena"}),
    ("contacto", {"titulo": "Escríbenos", "asunto": "Cotización"}),
    ("mapa", {"url": "https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3!2d-75.5!3d10.4"}),
    ("mapa", {"url": "https://www.openstreetmap.org/export/embed.html?bbox=-75.6,10.3,-75.4,10.5&layer=mapnik"}),
    ("video", {"url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ"}),
    ("video", {"url": "https://youtu.be/dQw4w9WgXcQ"}),
    ("video", {"url": "https://vimeo.com/76979871"}),
    ("separador", {"forma": "espacio", "tamano": "grande"}),
    ("columnas", {"columnas": [{"titulo": "A", "contenido": "**x**"}, {"titulo": "B", "contenido": "y"}]}),
    ("tarjetas", {"items": [{"titulo": "Seguro", "icono": "escudo"}]}),
]


@pytest.mark.parametrize("tipo,datos", BLOQUES_VALIDOS)
def test_bloques_nuevos_validos(client, admin, tipo, datos):
    pagina = _crear(client, admin)
    assert _agregar(client, admin, pagina["id"], tipo, datos)["tipo"] == tipo


BLOQUES_INVALIDOS = [
    ("texto_enriquecido", {"contenido": "<script>alert(1)</script>"}),
    ("texto_enriquecido", {"contenido": "[clic](javascript:alert(1))"}),
    ("texto_enriquecido", {"contenido": "[clic](//evil.com)"}),
    ("texto_enriquecido", {"contenido": "![img](https://x.co/a.png)"}),
    ("texto_enriquecido", {"contenido": "[](https://x.co)"}),
    ("texto_enriquecido", {"contenido": "x" * 10001}),
    ("hero", {"boton_url": "data:text/html,hola"}),
    ("testimonios", {"items": [{"nombre": "", "texto": "x"}]}),
    ("testimonios", {"items": [{"nombre": "A", "texto": "x", "foto_url": "javascript:1"}]}),
    ("destacados", {"fuente": "usuarios"}),
    ("destacados", {"ids": [0]}),
    ("destacados", {"ids": list(range(1, 14))}),
    ("destacados", {"limite": 50}),
    ("mapa", {"url": "https://evil.com/maps/embed?pb=1"}),
    ("mapa", {"url": "https://www.google.com/maps/embed?pb=<script>"}),
    ("mapa", {"url": "javascript:alert(1)"}),
    ("video", {"url": "https://evil.com/watch?v=dQw4w9WgXcQ"}),
    ("video", {"url": "https://www.youtube.com/watch?v=corto"}),
    ("separador", {"forma": "zigzag"}),
    ("columnas", {"columnas": [{"titulo": str(i)} for i in range(4)]}),
    ("columnas", {"columnas": [{"contenido": "<iframe src=x>"}]}),
    ("tarjetas", {"items": [{"titulo": "X", "icono": "bomba"}]}),
    ("contacto", {"asunto": "<b>x</b>"}),
]


@pytest.mark.parametrize("tipo,datos", BLOQUES_INVALIDOS)
def test_bloques_nuevos_rechazan_datos_peligrosos(client, admin, tipo, datos):
    pagina = _crear(client, admin)
    r = client.post(f"/api/admin/paginas/{pagina['id']}/secciones", json={"tipo": tipo, "datos": datos}, headers=admin)
    assert r.status_code == 422, r.text


# ─── Plantillas y acciones masivas ─────────────────────────────────────────


@pytest.mark.parametrize("plantilla", ["sobre_nosotros", "destino", "promocion", "contacto", "preguntas"])
def test_plantillas_crean_secciones_de_ejemplo_sin_testimonios_inventados(client, admin, plantilla):
    pagina = _crear(client, admin, titulo=f"P {plantilla}", plantilla=plantilla)
    assert pagina["estado"] == "borrador" and len(pagina["secciones"]) >= 2
    assert "Ejemplo" in str(pagina["secciones"])
    for s in pagina["secciones"]:
        if s["tipo"] == "testimonios":
            assert s["datos"]["items"] == [] and s["datos"]["permiso_confirmado"] is False


def test_plantilla_desconocida(client, admin):
    assert (
        client.post("/api/admin/paginas", json={"titulo": "X", "plantilla": "tienda"}, headers=admin).status_code == 422
    )


def test_acciones_masivas(client, admin, inicio):
    a = _crear(client, admin, titulo="Página A")
    b = _crear(client, admin, titulo="Página B")
    r = client.post(
        "/api/admin/paginas/acciones", json={"ids": [a["id"], b["id"]], "accion": "publicar"}, headers=admin
    )
    assert r.json()["aplicadas"] == [a["id"], b["id"]]
    assert _publica(client, a["slug"]).status_code == 200

    r = client.post(
        "/api/admin/paginas/acciones", json={"ids": [a["id"], inicio.id, 999], "accion": "ocultar"}, headers=admin
    )
    cuerpo = r.json()
    assert cuerpo["aplicadas"] == [a["id"]]
    assert {o["id"] for o in cuerpo["omitidas"]} == {inicio.id, 999}

    r = client.post(
        "/api/admin/paginas/acciones", json={"ids": [a["id"], b["id"], inicio.id], "accion": "papelera"}, headers=admin
    )
    assert r.json()["aplicadas"] == [a["id"], b["id"]]
    r = client.post("/api/admin/paginas/acciones", json={"ids": [a["id"]], "accion": "restaurar"}, headers=admin)
    assert r.json()["aplicadas"] == [a["id"]]
    r = client.post(
        "/api/admin/paginas/acciones", json={"ids": [a["id"], b["id"]], "accion": "eliminar_definitivo"}, headers=admin
    )
    assert r.json()["aplicadas"] == [b["id"]]  # A ya no está en la papelera
    r = client.post("/api/admin/paginas/acciones", json={"ids": [a["id"]], "accion": "borrador"}, headers=admin)
    assert r.json()["aplicadas"] == [a["id"]]
    assert (
        client.post("/api/admin/paginas/acciones", json={"ids": [], "accion": "publicar"}, headers=admin).status_code
        == 422
    )
    assert (
        client.post("/api/admin/paginas/acciones", json={"ids": [1], "accion": "volar"}, headers=admin).status_code
        == 422
    )


# ─── Menús ─────────────────────────────────────────────────────────────────


def test_menus_configurables(client, admin, db):
    assert client.get("/api/sitio/menus").json() == {"principal": None, "pie": None}
    publicada = _crear(client, admin, titulo="Destinos")
    _publicar(client, admin, publicada["id"])
    borrador = _crear(client, admin, titulo="Borrador")
    cuerpo = {
        "principal": [
            {"tipo": "fijo", "clave": "faq", "etiqueta": ""},
            {"tipo": "pagina", "id_pagina": publicada["id"], "etiqueta": "Nuestros destinos"},
            {"tipo": "pagina", "id_pagina": borrador["id"]},
        ],
        "pie": [{"tipo": "fijo", "clave": "contacto", "etiqueta": "Escríbenos"}],
    }
    r = client.put("/api/admin/sitio/menus", json=cuerpo, headers=admin)
    assert r.status_code == 200, r.text
    menus = client.get("/api/sitio/menus").json()
    assert menus["principal"] == [
        {"etiqueta": "", "url": "/faq", "clave": "faq"},
        {"etiqueta": "Nuestros destinos", "url": f"/p/{publicada['slug']}", "clave": None},
    ]  # el borrador no sale
    assert menus["pie"] == [{"etiqueta": "Escríbenos", "url": "/contact", "clave": "contacto"}]
    # Sincroniza el indicador "en el menú" del menú de siempre.
    assert [p["slug"] for p in client.get("/api/paginas/menu").json()] == [publicada["slug"]]
    # Si la página va a la papelera desaparece del menú público.
    client.delete(f"/api/admin/paginas/{publicada['id']}", headers=admin)
    assert len(client.get("/api/sitio/menus").json()["principal"]) == 1
    # null = volver al menú de siempre.
    client.put("/api/admin/sitio/menus", json={"principal": None, "pie": None}, headers=admin)
    assert client.get("/api/admin/sitio/menus", headers=admin).json() == {"principal": None, "pie": None}


@pytest.mark.parametrize(
    "items",
    [
        [{"tipo": "fijo", "clave": "admin"}],
        [{"tipo": "pagina", "id_pagina": 9999}],
        [{"tipo": "fijo", "clave": "faq", "etiqueta": "<script>"}],
        [{"tipo": "fijo", "clave": "faq", "etiqueta": "x" * 41}],
        [{"tipo": "url", "url": "javascript:alert(1)"}],
        [{"tipo": "fijo", "clave": "faq"}] * 16,
    ],
)
def test_menus_validan(client, admin, items):
    assert client.put("/api/admin/sitio/menus", json={"principal": items}, headers=admin).status_code == 422


def test_menu_no_admite_la_pagina_de_inicio(client, admin, inicio):
    r = client.put("/api/admin/sitio/menus", json={"pie": [{"tipo": "pagina", "id_pagina": inicio.id}]}, headers=admin)
    assert r.status_code == 422


# ─── Medios ────────────────────────────────────────────────────────────────

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
JPG = b"\xff\xd8\xff\xe0" + b"\x00" * 64


@pytest.fixture
def almacen(monkeypatch):
    guardados, borrados = [], []

    def guardar(contenido, extension, **_):
        url = f"/uploads/sitio/archivo{len(guardados)}.{extension}"
        guardados.append(url)
        return url

    monkeypatch.setattr(medios_route, "guardar_imagen", guardar)
    monkeypatch.setattr(medios_route, "borrar_imagen", lambda url, **_: borrados.append(url))
    return guardados, borrados


def test_biblioteca_de_medios(client, admin, almacen):
    guardados, borrados = almacen
    r = client.post(
        "/api/admin/medios",
        files={"archivo": ("playa <x>.png", PNG, "image/png")},
        data={"alt": "Playa al atardecer"},
        headers=admin,
    )
    assert r.status_code == 201, r.text
    medio = r.json()
    assert medio["url"] == guardados[0] and medio["alt"] == "Playa al atardecer"
    assert "<" not in medio["nombre"]
    client.post("/api/admin/medios", files={"archivo": ("b.jpg", JPG, "image/jpeg")}, headers=admin)
    lista = client.get("/api/admin/medios", headers=admin).json()
    assert len(lista) == 2
    r = client.put(f"/api/admin/medios/{medio['id']}", json={"alt": "Otra"}, headers=admin)
    assert r.json()["alt"] == "Otra"
    assert client.put(f"/api/admin/medios/{medio['id']}", json={"alt": "<b>x</b>"}, headers=admin).status_code == 422
    assert client.delete(f"/api/admin/medios/{medio['id']}", headers=admin).status_code == 204
    assert borrados == [medio["url"]]
    assert client.delete(f"/api/admin/medios/{medio['id']}", headers=admin).status_code == 404
    assert client.put("/api/admin/medios/999", json={"alt": "x"}, headers=admin).status_code == 404


@pytest.mark.parametrize(
    "archivo,datos",
    [
        (("falso.png", b"<html><script>alert(1)</script>", "image/png"), {}),  # tipo real distinto
        (("a.gif", b"GIF89a" + b"0" * 20, "image/gif"), {}),  # tipo no permitido
        (("a.svg", b"<svg onload=alert(1)>", "image/svg+xml"), {}),
        (("grande.png", PNG + b"0" * (2 * 1024 * 1024), "image/png"), {}),  # > 2 MB
        (("a.png", PNG, "image/png"), {"alt": "<img src=x>"}),
    ],
)
def test_medios_validan_tipo_real_tamano_y_alt(client, admin, almacen, archivo, datos):
    r = client.post("/api/admin/medios", files={"archivo": archivo}, data=datos, headers=admin)
    assert r.status_code == 422, r.text
    assert almacen[0] == []


# ─── Aislamiento entre agencias ────────────────────────────────────────────


def test_paginas_versiones_menus_y_medios_aislados_por_agencia(client, db, crear_usuario, almacen):
    from app.core.security import create_access_token
    from app.models.agencia_model import Agencia
    from app.models.auth_model import Rol, UsuarioRol
    from app.models.user_model import Usuario

    db.add(Agencia(id_agencia=2, slug="viajes-b", nombre="Viajes B"))
    db.commit()
    rol = db.query(Rol).filter_by(nombre_rol="admin").first() or Rol(nombre_rol="admin")
    db.add(rol)
    db.flush()
    usuario_b = Usuario(
        username="admin-b",
        correo_electronico="admin@b.co",
        password_hash="x",
        activo=True,
        verificado=True,
        id_agencia=2,
    )
    db.add(usuario_b)
    db.flush()
    db.add(UsuarioRol(id_usuario=usuario_b.id_usuario, id_rol=rol.id_rol))
    db.commit()
    token_b = create_access_token({"sub": str(usuario_b.id_usuario), "roles": ["admin"], "agencia": 2})
    hb = {"Authorization": f"Bearer {token_b}", "X-Agencia": "viajes-b"}
    ha = crear_usuario(roles=("admin",), con_cliente=False)[1]

    # Mismo slug en ambas; cada una publica su contenido.
    a = _crear(client, ha, titulo="Ofertas A", slug="ofertas")
    _agregar(client, ha, a["id"], "texto", {"titulo": "Solo A"})
    _publicar(client, ha, a["id"])
    b = _crear(client, hb, titulo="Ofertas B", slug="ofertas")
    _publicar(client, hb, b["id"])
    assert _publica(client, "ofertas").json()["titulo"] == "Ofertas A"
    assert client.get("/api/paginas/ofertas", headers={"X-Agencia": "viajes-b"}).json()["titulo"] == "Ofertas B"

    # B no ve ni toca páginas, versiones ni secciones de A.
    assert a["id"] not in [p["id"] for p in client.get("/api/admin/paginas", headers=hb).json()]
    assert client.get(f"/api/admin/paginas/{a['id']}", headers=hb).status_code == 404
    assert client.get(f"/api/admin/paginas/{a['id']}/versiones", headers=hb).status_code == 404
    version_a = client.get(f"/api/admin/paginas/{a['id']}/versiones", headers=ha).json()[0]["id"]
    r = client.post(f"/api/admin/paginas/{b['id']}/versiones/{version_a}/restaurar", headers=hb)
    assert r.status_code == 404
    r = client.post("/api/admin/paginas/acciones", json={"ids": [a["id"]], "accion": "papelera"}, headers=hb)
    assert r.json()["aplicadas"] == []

    # Redirección de un slug viejo: solo dentro de su agencia.
    client.put(f"/api/admin/paginas/{a['id']}", json={"slug": "ofertas-a"}, headers=ha)
    client.put(f"/api/admin/paginas/{b['id']}", json={"slug": "ofertas-b"}, headers=hb)
    assert _publica(client, "ofertas").json()["slug"] == "ofertas-a"
    assert client.get("/api/paginas/ofertas", headers={"X-Agencia": "viajes-b"}).json()["slug"] == "ofertas-b"

    # Menús independientes.
    client.put("/api/admin/sitio/menus", json={"pie": [{"tipo": "fijo", "clave": "faq"}]}, headers=ha)
    assert client.get("/api/sitio/menus", headers={"X-Agencia": "viajes-b"}).json()["pie"] is None
    r = client.put("/api/admin/sitio/menus", json={"pie": [{"tipo": "pagina", "id_pagina": a["id"]}]}, headers=hb)
    assert r.status_code == 422  # la página de A no existe para B

    # Medios independientes.
    r = client.post("/api/admin/medios", files={"archivo": ("a.png", PNG, "image/png")}, headers=ha)
    medio = r.json()
    assert client.get("/api/admin/medios", headers=hb).json() == []
    assert client.delete(f"/api/admin/medios/{medio['id']}", headers=hb).status_code == 404
    assert len(client.get("/api/admin/medios", headers=ha).json()) == 1
