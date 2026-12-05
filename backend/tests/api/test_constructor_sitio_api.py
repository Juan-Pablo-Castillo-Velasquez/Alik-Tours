"""Constructor de sitio (fase 1 SaaS): identidad, páginas y secciones.

Cubre permisos (anónimo 401, cliente 403), validación anti-XSS (HTML y
URLs javascript:), reglas de la página de inicio, visibilidad pública
(borradores/ocultas responden 404) y el reordenamiento de secciones.
"""

import pytest

from app.models.sitio_model import Pagina, Seccion
from app.repositories.sitio_repository import PaginaRepository

BLOQUES_INICIO = [
    "inicio_hero",
    "inicio_confianza",
    "inicio_ofertas_vuelos",
    "inicio_banner_combo",
    "inicio_hoteles",
    "inicio_banners",
    "inicio_promociones",
    "inicio_ofertas_hoteles",
    "inicio_videos",
    "inicio_resenas",
    "inicio_blog",
]


@pytest.fixture
def admin(crear_usuario):
    return crear_usuario(roles=("admin",), con_cliente=False)[1]


@pytest.fixture
def cliente(crear_usuario):
    return crear_usuario(roles=("cliente",))[1]


@pytest.fixture
def inicio(db):
    """Misma siembra que las migraciones c3d8e5a1f7b2 (bloques) y
    e5f6a7b8c9d0 (versión 1 publicada)."""
    pagina = Pagina(slug="inicio", titulo="Inicio", estado="publicada", es_inicio=True)
    db.add(pagina)
    db.flush()
    for orden, tipo in enumerate(BLOQUES_INICIO):
        db.add(Seccion(id_pagina=pagina.id, tipo=tipo, orden=orden, visible=True, datos={}, estilo={}))
    db.commit()
    return PaginaRepository.publicar(db, pagina.id)


def _publicar(client, headers, id_pagina):
    r = client.post(f"/api/admin/paginas/{id_pagina}/publicar", headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


def _crear_pagina(client, headers, **extra):
    cuerpo = {"titulo": "Quiénes somos", "estado": "publicada", **extra}
    r = client.post("/api/admin/paginas", json=cuerpo, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()


def _agregar(client, headers, id_pagina, tipo, datos=None):
    r = client.post(f"/api/admin/paginas/{id_pagina}/secciones", json={"tipo": tipo, "datos": datos}, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()


# ─── Permisos ──────────────────────────────────────────────────────────────

RUTAS_ADMIN = [
    ("get", "/api/admin/sitio", None),
    ("put", "/api/admin/sitio", {"nombre_comercial": "Otra"}),
    ("get", "/api/admin/paginas", None),
    ("post", "/api/admin/paginas", {"titulo": "Nueva"}),
    ("get", "/api/admin/paginas/1", None),
    ("put", "/api/admin/paginas/1", {"titulo": "Otra"}),
    ("put", "/api/admin/paginas/1/estado", {"estado": "oculta"}),
    ("post", "/api/admin/paginas/1/duplicar", None),
    ("delete", "/api/admin/paginas/1", None),
    ("post", "/api/admin/paginas/1/secciones", {"tipo": "texto"}),
    ("put", "/api/admin/paginas/1/secciones/orden", {"ids": []}),
    ("put", "/api/admin/paginas/1/secciones/1", {"datos": {}}),
    ("put", "/api/admin/paginas/1/secciones/1/visible", {"visible": False}),
    ("delete", "/api/admin/paginas/1/secciones/1", None),
]


@pytest.mark.parametrize("metodo,ruta,cuerpo", RUTAS_ADMIN)
def test_admin_exige_sesion(client, inicio, metodo, ruta, cuerpo):
    r = getattr(client, metodo)(ruta, **({"json": cuerpo} if cuerpo is not None else {}))
    assert r.status_code == 401


@pytest.mark.parametrize("metodo,ruta,cuerpo", RUTAS_ADMIN)
def test_admin_rechaza_cliente(client, inicio, cliente, metodo, ruta, cuerpo):
    kwargs = {"headers": cliente}
    if cuerpo is not None:
        kwargs["json"] = cuerpo
    r = getattr(client, metodo)(ruta, **kwargs)
    assert r.status_code == 403


def test_empleado_tampoco_edita_el_sitio(client, crear_usuario):
    _, headers = crear_usuario(roles=("empleado",), con_cliente=False)
    assert client.put("/api/admin/sitio", json={"nombre_comercial": "X Viajes"}, headers=headers).status_code == 403


# ─── Identidad ─────────────────────────────────────────────────────────────


def test_sitio_publico_sin_fila_devuelve_la_identidad_actual(client):
    r = client.get("/api/sitio")
    assert r.status_code == 200
    data = r.json()
    assert data["nombre_comercial"] == "Alik Tours"
    assert data["whatsapp"] == "+57 322 817 4200"
    # No se inventan datos legales que hoy no están publicados.
    assert data["nit"] is None and data["razon_social"] is None


def test_admin_edita_identidad_y_el_publico_la_ve_al_instante(client, admin):
    assert client.get("/api/sitio").json()["nombre_comercial"] == "Alik Tours"  # queda en caché
    cuerpo = {
        "nombre_comercial": "Viajes Caribe",
        "razon_social": "Viajes Caribe S.A.S.",
        "nit": "900.123.456-8",
        "eslogan": "El mar te espera",
        "logo_url": "https://cdn.ejemplo.com/logo.png",
        "favicon_url": "/favicon.png",
        "email_contacto": "hola@viajescaribe.co",
        "telefono": "+57 300 000 0000",
        "whatsapp": "3001234567",
        "direccion": "Calle 1 # 2-3",
        "ciudad": "Cartagena",
        "rnt": "123456",
        "instagram_url": "https://instagram.com/viajescaribe",
        "facebook_url": "",
    }
    r = client.put("/api/admin/sitio", json=cuerpo, headers=admin)
    assert r.status_code == 200, r.text
    assert r.json()["facebook_url"] is None  # "" se guarda como vacío
    publico = client.get("/api/sitio").json()
    assert publico["nombre_comercial"] == "Viajes Caribe"
    assert publico["nit"] == "900.123.456-8"
    assert client.get("/api/admin/sitio", headers=admin).json()["ciudad"] == "Cartagena"


@pytest.mark.parametrize(
    "campo,valor",
    [
        ("nombre_comercial", "<script>alert(1)</script>"),
        ("eslogan", "Hola <img src=x onerror=alert(1)>"),
        ("logo_url", "javascript:alert(1)"),
        ("favicon_url", "data:image/png;base64,AAAA"),
        ("instagram_url", "//evil.example.com/x"),
        ("email_contacto", "no-es-correo"),
        ("whatsapp", "llámame"),
        ("rnt", "abc"),
        ("nombre_comercial", "x" * 81),
    ],
)
def test_identidad_rechaza_html_urls_peligrosas_y_datos_invalidos(client, admin, campo, valor):
    cuerpo = {"nombre_comercial": "Viajes Caribe", campo: valor}
    assert client.put("/api/admin/sitio", json=cuerpo, headers=admin).status_code == 422


def test_identidad_rechaza_campos_desconocidos(client, admin):
    r = client.put("/api/admin/sitio", json={"nombre_comercial": "Ok", "id_agencia": 5}, headers=admin)
    assert r.status_code == 422


# ─── Páginas ───────────────────────────────────────────────────────────────


def test_crear_pagina_genera_slug_y_lista_con_conteo(client, admin, inicio):
    pagina = _crear_pagina(client, admin)
    assert pagina["slug"] == "quienes-somos"
    assert pagina["es_inicio"] is False
    otra = _crear_pagina(client, admin)  # mismo título: slug libre siguiente
    assert otra["slug"] == "quienes-somos-2"
    lista = client.get("/api/admin/paginas", headers=admin).json()
    assert lista[0]["es_inicio"] is True and lista[0]["total_secciones"] == len(BLOQUES_INICIO)
    assert {p["slug"] for p in lista} == {"inicio", "quienes-somos", "quienes-somos-2"}


def test_slug_explicito_duplicado_o_invalido(client, admin, inicio):
    _crear_pagina(client, admin, slug="nosotros")
    r = client.post("/api/admin/paginas", json={"titulo": "Otra", "slug": "nosotros"}, headers=admin)
    assert r.status_code == 409
    for malo in ("con espacios", "Mayús-ok-no/", "../etc", "-guion"):
        r = client.post("/api/admin/paginas", json={"titulo": "Otra", "slug": malo}, headers=admin)
        assert r.status_code == 422, malo


def test_titulo_de_pagina_sin_html(client, admin):
    r = client.post("/api/admin/paginas", json={"titulo": "<b>Hola</b>"}, headers=admin)
    assert r.status_code == 422


def test_actualizar_y_cambiar_estado(client, admin, inicio):
    pagina = _crear_pagina(client, admin, estado="borrador")
    r = client.put(
        f"/api/admin/paginas/{pagina['id']}",
        json={"titulo": "Nosotros", "slug": "nosotros", "descripcion_seo": "Quiénes somos", "en_menu": True},
        headers=admin,
    )
    assert r.status_code == 200, r.text
    assert r.json()["slug"] == "nosotros"
    assert client.get("/api/paginas/nosotros").status_code == 404  # sigue en borrador
    r = client.put(f"/api/admin/paginas/{pagina['id']}/estado", json={"estado": "publicada"}, headers=admin)
    assert r.json()["estado"] == "publicada"
    assert client.get("/api/paginas/nosotros").json()["titulo"] == "Nosotros"
    assert (
        client.put(f"/api/admin/paginas/{pagina['id']}/estado", json={"estado": "x"}, headers=admin).status_code == 422
    )


def test_pagina_oculta_o_borrador_da_404_publico(client, admin, inicio):
    pagina = _crear_pagina(client, admin, slug="ofertas")
    assert client.get("/api/paginas/ofertas").status_code == 200  # queda en caché
    client.put(f"/api/admin/paginas/{pagina['id']}/estado", json={"estado": "oculta"}, headers=admin)
    assert client.get("/api/paginas/ofertas").status_code == 404
    client.put(f"/api/admin/paginas/{pagina['id']}/estado", json={"estado": "borrador"}, headers=admin)
    assert client.get("/api/paginas/ofertas").status_code == 404
    assert client.get("/api/paginas/no-existe").status_code == 404


def test_menu_solo_publicadas_en_menu_y_en_orden(client, admin, inicio):
    _crear_pagina(client, admin, titulo="Blog", en_menu=True, orden_menu=2)
    _crear_pagina(client, admin, titulo="Nosotros", en_menu=True, orden_menu=1)
    _crear_pagina(client, admin, titulo="Fuera de menú", en_menu=False)
    _crear_pagina(client, admin, titulo="Borrador", en_menu=True, estado="borrador")
    assert client.get("/api/paginas/menu").json() == [
        {"slug": "nosotros", "titulo": "Nosotros"},
        {"slug": "blog", "titulo": "Blog"},
    ]


def test_inicio_no_se_puede_borrar_ocultar_ni_cambiar_slug(client, admin, inicio):
    assert client.delete(f"/api/admin/paginas/{inicio.id}", headers=admin).status_code == 409
    r = client.put(f"/api/admin/paginas/{inicio.id}/estado", json={"estado": "oculta"}, headers=admin)
    assert r.status_code == 409
    r = client.put(f"/api/admin/paginas/{inicio.id}", json={"slug": "home"}, headers=admin)
    assert r.status_code == 409
    # El título y la descripción sí se pueden editar.
    r = client.put(f"/api/admin/paginas/{inicio.id}", json={"titulo": "Portada"}, headers=admin)
    assert r.status_code == 200
    _publicar(client, admin, inicio.id)
    assert client.get("/api/paginas/inicio").status_code == 200


def test_eliminar_pagina_borra_sus_secciones(client, admin, db, inicio):
    pagina = _crear_pagina(client, admin)
    _agregar(client, admin, pagina["id"], "texto", {"titulo": "Hola", "parrafos": ["Uno"]})
    # DELETE la manda a la papelera; el borrado definitivo es aparte.
    assert client.delete(f"/api/admin/paginas/{pagina['id']}", headers=admin).status_code == 204
    assert client.get(f"/api/admin/paginas/{pagina['id']}", headers=admin).json()["eliminado_en"] is not None
    assert client.delete(f"/api/admin/paginas/{pagina['id']}/definitivo", headers=admin).status_code == 204
    assert client.get(f"/api/admin/paginas/{pagina['id']}", headers=admin).status_code == 404
    assert db.query(Seccion).filter(Seccion.id_pagina == pagina["id"]).count() == 0
    assert client.delete("/api/admin/paginas/9999", headers=admin).status_code == 404


def test_duplicar_copia_secciones_como_borrador(client, admin, inicio):
    r = client.post(f"/api/admin/paginas/{inicio.id}/duplicar", headers=admin)
    assert r.status_code == 201
    copia = r.json()
    assert copia["slug"] == "inicio-copia"
    assert copia["estado"] == "borrador" and copia["es_inicio"] is False and copia["en_menu"] is False
    assert [s["tipo"] for s in copia["secciones"]] == BLOQUES_INICIO
    # La copia sí se puede borrar.
    assert client.delete(f"/api/admin/paginas/{copia['id']}", headers=admin).status_code == 204


# ─── Secciones ─────────────────────────────────────────────────────────────


def test_publico_devuelve_secciones_visibles_en_orden(client, admin, inicio):
    secciones = client.get(f"/api/admin/paginas/{inicio.id}", headers=admin).json()["secciones"]
    hero = secciones[0]
    r = client.put(
        f"/api/admin/paginas/{inicio.id}/secciones/{hero['id']}/visible", json={"visible": False}, headers=admin
    )
    assert r.status_code == 200 and r.json()["visible"] is False
    _publicar(client, admin, inicio.id)
    publica = client.get("/api/paginas/inicio").json()
    assert publica["es_inicio"] is True
    assert [s["tipo"] for s in publica["secciones"]] == BLOQUES_INICIO[1:]


def test_reordenar_secciones(client, admin, inicio):
    secciones = client.get(f"/api/admin/paginas/{inicio.id}", headers=admin).json()["secciones"]
    ids = [s["id"] for s in secciones]
    nuevo = list(reversed(ids))
    r = client.put(f"/api/admin/paginas/{inicio.id}/secciones/orden", json={"ids": nuevo}, headers=admin)
    assert r.status_code == 200, r.text
    assert [s["id"] for s in r.json()["secciones"]] == nuevo
    assert [s["orden"] for s in r.json()["secciones"]] == list(range(len(ids)))
    _publicar(client, admin, inicio.id)
    assert [s["tipo"] for s in client.get("/api/paginas/inicio").json()["secciones"]] == BLOQUES_INICIO[::-1]


@pytest.mark.parametrize("cambio", ["falta", "sobra", "repetido"])
def test_reordenar_rechaza_listas_que_no_son_una_permutacion(client, admin, inicio, cambio):
    ids = [s["id"] for s in client.get(f"/api/admin/paginas/{inicio.id}", headers=admin).json()["secciones"]]
    if cambio == "falta":
        ids = ids[1:]
    elif cambio == "sobra":
        ids = [*ids, 9999]
    else:
        ids = [ids[0], *ids[:-1]]
    r = client.put(f"/api/admin/paginas/{inicio.id}/secciones/orden", json={"ids": ids}, headers=admin)
    assert r.status_code == 422


def test_reordenar_no_acepta_secciones_de_otra_pagina(client, admin, inicio):
    otra = _crear_pagina(client, admin)
    ajena = _agregar(client, admin, otra["id"], "texto")
    ids = [s["id"] for s in client.get(f"/api/admin/paginas/{inicio.id}", headers=admin).json()["secciones"]]
    ids[0] = ajena["id"]
    assert (
        client.put(f"/api/admin/paginas/{inicio.id}/secciones/orden", json={"ids": ids}, headers=admin).status_code
        == 422
    )
    # Ni editarla por la URL de otra página.
    r = client.put(f"/api/admin/paginas/{inicio.id}/secciones/{ajena['id']}", json={"datos": {}}, headers=admin)
    assert r.status_code == 404


def test_agregar_editar_y_borrar_secciones_genericas(client, admin, inicio):
    pagina = _crear_pagina(client, admin, slug="servicios")
    vacia = _agregar(client, admin, pagina["id"], "llamado_accion")
    assert vacia["datos"] == {"titulo": "", "texto": "", "boton_texto": "", "boton_url": ""}
    assert vacia["orden"] == 0
    tarjetas = _agregar(
        client,
        admin,
        pagina["id"],
        "tarjetas",
        {"titulo": "Por qué viajar", "items": [{"titulo": "Asesoría", "texto": "Humana", "url": "/contact"}]},
    )
    assert tarjetas["orden"] == 1
    r = client.put(
        f"/api/admin/paginas/{pagina['id']}/secciones/{vacia['id']}",
        json={"datos": {"titulo": "¿Listo?", "boton_texto": "Escríbenos", "boton_url": "https://wa.me/573001234567"}},
        headers=admin,
    )
    assert r.status_code == 200, r.text
    assert r.json()["datos"]["titulo"] == "¿Listo?"
    for datos in (
        {"titulo": "Hola", "parrafos": ["Uno", "Dos"]},
        {"items": [{"pregunta": "¿Pago por abonos?", "respuesta": "Sí."}]},
    ):
        tipo = "texto" if "parrafos" in datos else "preguntas"
        _agregar(client, admin, pagina["id"], tipo, datos)
    _agregar(client, admin, pagina["id"], "galeria", {"imagenes": [{"url": "/uploads/a.jpg", "alt": "Playa"}]})
    _agregar(
        client,
        admin,
        pagina["id"],
        "imagen_texto",
        {"imagen_url": "https://cdn.ejemplo.com/a.jpg", "alt": "Mar", "titulo": "T", "texto": "x", "lado": "derecha"},
    )
    r = client.delete(f"/api/admin/paginas/{pagina['id']}/secciones/{tarjetas['id']}", headers=admin)
    assert r.status_code == 204
    detalle = client.get(f"/api/admin/paginas/{pagina['id']}", headers=admin).json()
    assert [s["orden"] for s in detalle["secciones"]] == list(range(5))  # posiciones compactadas
    assert tarjetas["id"] not in [s["id"] for s in detalle["secciones"]]


@pytest.mark.parametrize(
    "tipo,datos",
    [
        ("texto", {"titulo": "<script>alert(1)</script>"}),
        ("texto", {"parrafos": ["Hola <b>mundo</b>"]}),
        ("llamado_accion", {"boton_texto": "Ir", "boton_url": "javascript:alert(1)"}),
        ("llamado_accion", {"boton_url": "JavaScript:alert(1)"}),
        ("imagen_texto", {"imagen_url": "data:text/html;base64,PHNjcmlwdD4="}),
        ("imagen_texto", {"lado": "arriba"}),
        ("tarjetas", {"items": [{"titulo": "A", "url": "//evil.example.com"}]}),
        ("galeria", {"imagenes": [{"url": "javascript:alert(1)"}]}),
        ("preguntas", {"items": [{"pregunta": "", "respuesta": "x"}]}),
        ("texto", {"titulo": "x" * 121}),
        ("texto", {"parrafos": ["p"] * 21}),
        ("texto", {"campo_raro": "x"}),
        ("inicio_hero", {"titulo": "no editable"}),
    ],
)
def test_datos_de_seccion_se_validan_por_tipo(client, admin, inicio, tipo, datos):
    r = client.post(f"/api/admin/paginas/{inicio.id}/secciones", json={"tipo": tipo, "datos": datos}, headers=admin)
    assert r.status_code == 422, r.text


def test_editar_seccion_tambien_valida(client, admin, inicio):
    seccion = _agregar(client, admin, inicio.id, "texto")
    r = client.put(
        f"/api/admin/paginas/{inicio.id}/secciones/{seccion['id']}",
        json={"datos": {"titulo": "<img src=x onerror=alert(1)>"}},
        headers=admin,
    )
    assert r.status_code == 422


def test_tipo_de_seccion_desconocido(client, admin, inicio):
    r = client.post(f"/api/admin/paginas/{inicio.id}/secciones", json={"tipo": "html_libre"}, headers=admin)
    assert r.status_code == 422


def test_seccion_en_pagina_inexistente(client, admin):
    assert client.post("/api/admin/paginas/999/secciones", json={"tipo": "texto"}, headers=admin).status_code == 404


def test_cambios_de_secciones_invalidan_la_cache_publica(client, admin, inicio):
    assert len(client.get("/api/paginas/inicio").json()["secciones"]) == len(BLOQUES_INICIO)
    _agregar(client, admin, inicio.id, "texto", {"titulo": "Nuevo"})
    # Es borrador: lo público no cambia hasta publicar.
    assert len(client.get("/api/paginas/inicio").json()["secciones"]) == len(BLOQUES_INICIO)
    _publicar(client, admin, inicio.id)
    assert len(client.get("/api/paginas/inicio").json()["secciones"]) == len(BLOQUES_INICIO) + 1
