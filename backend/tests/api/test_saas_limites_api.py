"""Límites por plan aplicados en las rutas de creación (docs/API-SAAS.md §2.2).

Agencia 1 = fundador (Alik Tours); agencia 2 "viajes-b" en el plan que cada
prueba necesite."""

from datetime import date, timedelta

import pytest

from app.core.agencia import usar_agencia
from app.models.banner_model import Banner
from app.models.hotel_model import Hotel
from app.models.sitio_model import Pagina
from app.models.suscripcion_model import Suscripcion
from app.services import limites
from tests.saas_util import agencia_con_plan, cab, rol, usuario

B = "viajes-b"
SALIDA = date.today() + timedelta(days=40)


@pytest.fixture
def agencia_b(db):
    """Fábrica: agencia 2 en el plan pedido, con su admin."""

    def _crear(clave_plan="inicial", estado="activa", **campos):
        sus = agencia_con_plan(db, 2, B, clave_plan, estado, **campos)
        _, h = usuario(db, 2, "admin@b.co", ["admin"])
        db.expunge_all()
        return sus, cab(B, h)

    return _crear


def _hoteles(db, n, agencia=2):
    with usar_agencia(agencia):
        db.add_all([Hotel(nombre_hotel=f"Hotel {i}", ciudad="Cali", publicado=True) for i in range(n)])
        db.commit()


def _personalizar(db, **valores):
    sus = db.query(Suscripcion).filter(Suscripcion.id_agencia == 2).execution_options(todas_las_agencias=True).one()
    sus.limites_personalizados = valores
    db.commit()
    db.expunge_all()


def _oferta():
    return {
        "titulo": "Bogotá - Cartagena",
        "origen_ciudad": "Bogotá",
        "destino_ciudad": "Cartagena",
        "fecha_salida": str(SALIDA),
        "fecha_regreso": str(SALIDA + timedelta(days=3)),
        "precio_adulto": 450000,
    }


# ─── max_productos ────────────────────────────────────────────────────────


def test_inicial_con_30_productos_no_crea_el_31(client, db, agencia_b):
    _, h = agencia_b("inicial")
    _hoteles(db, 30)
    r = client.post("/api/hoteles/", json={"nombre_hotel": "Uno más", "ciudad": "Cali"}, headers=h)
    assert r.status_code == 403
    cuerpo = r.json()
    assert cuerpo == {
        "detail": "Tu plan Inicial permite 30 productos. Mejora tu plan para agregar más.",
        "codigo": "limite_plan",
        "clave": "max_productos",
        "limite": 30,
        "uso": 30,
        "plan": "inicial",
    }
    paquete = {"nombre_paquete": "Cartagena", "duracion_dias": 4, "noches": 3, "precio_base": 100}
    assert client.post("/api/paquetes", json=paquete, headers=h).json()["codigo"] == "limite_plan"


def test_hoteles_paquetes_y_vuelos_cuentan_juntos(client, db, agencia_b):
    _, h = agencia_b("profesional")
    _personalizar(db, max_productos=2)
    assert client.post("/api/hoteles/", json={"nombre_hotel": "H", "ciudad": "Cali"}, headers=h).status_code == 201
    paquete = {"nombre_paquete": "Cartagena", "duracion_dias": 4, "noches": 3, "precio_base": 100}
    assert client.post("/api/paquetes", json=paquete, headers=h).status_code == 201
    r = client.post("/api/vuelos", json=_oferta(), headers=h)
    assert r.status_code == 403 and r.json()["uso"] == 2 and r.json()["limite"] == 2


def test_limite_personalizado_permite_pasar_el_del_plan(client, db, agencia_b):
    _, h = agencia_b("inicial")
    _hoteles(db, 30)
    _personalizar(db, max_productos=50)
    assert client.post("/api/hoteles/", json={"nombre_hotel": "31", "ciudad": "Cali"}, headers=h).status_code == 201


def test_fundador_nunca_se_limita(client, db, crear_usuario):
    agencia_con_plan(db, 1, "aliktours", "fundador", limites_personalizados={"max_productos": 0})
    _, admin = crear_usuario(roles=("admin",), con_cliente=False)
    _hoteles(db, 3, agencia=1)
    assert client.post("/api/hoteles/", json={"nombre_hotel": "X", "ciudad": "Cali"}, headers=admin).status_code == 201
    assert client.get("/api/iot/dispositivos", headers=admin).status_code != 403


def test_agencia_sin_suscripcion_no_se_limita(client, db, crear_usuario):
    _, admin = crear_usuario(roles=("admin",), con_cliente=False)
    assert limites.estado_plan(db, 1).sin_limites
    assert client.post("/api/hoteles/", json={"nombre_hotel": "X", "ciudad": "Cali"}, headers=admin).status_code == 201


# ─── Módulos (bool) ───────────────────────────────────────────────────────


@pytest.mark.parametrize(
    "ruta,clave",
    [
        ("/api/vuelos", "modulo_vuelos"),
        ("/api/comunidad/publicaciones", "modulo_comunidad"),
        ("/api/solicitudes-corporativas", "modulo_empresas"),
    ],
)
def test_inicial_no_incluye_vuelos_comunidad_ni_empresas(client, agencia_b, ruta, clave):
    _, h = agencia_b("inicial")
    r = client.get(ruta, headers=h)
    assert r.status_code == 403
    assert r.json()["codigo"] == "modulo_no_incluido" and r.json()["clave"] == clave
    assert "Inicial" in r.json()["detail"]


def test_profesional_si_incluye_vuelos_pero_no_iot(client, agencia_b):
    _, h = agencia_b("profesional")
    assert client.get("/api/vuelos", headers=h).status_code == 200
    r = client.get("/api/iot/dispositivos", headers=h)
    assert r.status_code == 403 and r.json()["clave"] == "modulo_iot"


def test_roles_personalizados(client, agencia_b):
    _, h = agencia_b("inicial")
    r = client.post("/api/roles", json={"nombre_rol": "guia_b"}, headers=h)
    assert r.status_code == 403 and r.json()["clave"] == "roles_personalizados"


def test_roles_personalizados_en_profesional(client, agencia_b):
    _, h = agencia_b("profesional")
    assert client.post("/api/roles", json={"nombre_rol": "guia_b"}, headers=h).status_code == 201


def test_dominio_propio(client, db, agencia_b):
    _, h = agencia_b("inicial")
    r = client.put("/api/mi-suscripcion/dominio", json={"dominio": "reservas.viajesb.co"}, headers=h)
    assert r.status_code == 403 and r.json()["clave"] == "dominio_propio"
    db.expunge_all()
    sus = db.query(Suscripcion).execution_options(todas_las_agencias=True).filter_by(id_agencia=2).one()
    sus.limites_personalizados = {"dominio_propio": True}
    db.commit()
    r = client.put("/api/mi-suscripcion/dominio", json={"dominio": "reservas.viajesb.co"}, headers=h)
    assert r.status_code == 200 and r.json()["dominio_personalizado"] == "reservas.viajesb.co"
    assert client.put("/api/mi-suscripcion/dominio", json={"dominio": "no valido"}, headers=h).status_code == 422


def test_facturacion_electronica_no_incluida_en_inicial(client, agencia_b):
    _, h = agencia_b("inicial")
    r = client.put("/api/facturacion/config", json={}, headers=h)
    assert r.status_code == 403 and r.json()["clave"] == "facturacion_electronica"
    assert client.post("/api/facturacion/emitir", json={"id_reserva": 9}, headers=h).status_code == 403


def test_prueba_solo_factura_en_modo_simulado(client, agencia_b):
    _, h = agencia_b("prueba", estado="prueba")
    assert client.put("/api/facturacion/config", json={"proveedor": "simulado"}, headers=h).status_code == 200
    r = client.put("/api/facturacion/config", json={"proveedor": "carvajal"}, headers=h)
    assert r.status_code == 403 and r.json()["codigo"] == "modulo_no_incluido"


def test_max_documentos_dian_mes(client, db, agencia_b):
    _, h = agencia_b("profesional")
    _personalizar(db, max_documentos_dian_mes=0)
    r = client.post("/api/facturacion/emitir", json={"id_reserva": 9}, headers=h)
    assert r.status_code == 403 and r.json()["clave"] == "max_documentos_dian_mes"
    r = client.post("/api/facturacion/documentos/1/nota-credito", json={"motivo": "Error en el valor"}, headers=h)
    assert r.status_code == 403


def test_pasarela_stripe_no_incluida(client, monkeypatch, agencia_b):
    _, h = agencia_b("inicial")
    monkeypatch.setattr("app.routes.pago_pasarela_route.stripe_activo", lambda: True)
    assert client.get("/api/pagos/configuracion", headers=h).json()["pasarela"] == "simulada"
    r = client.post("/api/reservas/1/pagar/pasarela", json={"tipo_pago": "completo"}, headers=h)
    assert r.status_code == 403 and r.json()["clave"] == "pasarela_stripe"


# ─── Usuarios, páginas, banners ───────────────────────────────────────────


def test_max_usuarios_al_crear_y_al_activar(client, db, agencia_b):
    _, h = agencia_b("inicial")  # 2 usuarios de panel; el admin ya cuenta 1
    rol(db, "empleado")
    rol(db, "cliente")
    db.commit()
    nuevo = {"username": "asesor1", "correo_electronico": "a1@b.co", "password": "Segura123", "roles": ["empleado"]}
    assert client.post("/api/usuarios", json=nuevo, headers=h).status_code == 201
    otro = {**nuevo, "username": "asesor2", "correo_electronico": "a2@b.co"}
    r = client.post("/api/usuarios", json=otro, headers=h)
    assert r.status_code == 403 and r.json()["clave"] == "max_usuarios" and r.json()["uso"] == 2
    # Un cliente no cuenta como usuario de panel.
    cliente = {**otro, "roles": ["cliente"]}
    r = client.post("/api/usuarios", json=cliente, headers=h)
    assert r.status_code == 201
    # Pasarlo a empleado sí cuenta.
    r = client.put(f"/api/usuarios/{r.json()['id_usuario']}", json={"roles": ["empleado"]}, headers=h)
    assert r.status_code == 403 and r.json()["codigo"] == "limite_plan"


def test_max_paginas(client, db, agencia_b):
    _, h = agencia_b("inicial")
    with usar_agencia(2):
        db.add_all([Pagina(slug=f"p{i}", titulo=f"P{i}", estado="borrador") for i in range(5)])
        db.commit()
    db.expunge_all()
    r = client.post("/api/admin/paginas", json={"titulo": "Sexta"}, headers=h)
    assert r.status_code == 403 and r.json()["clave"] == "max_paginas"
    id_pagina = db.query(Pagina).execution_options(todas_las_agencias=True).filter_by(id_agencia=2).first().id
    assert client.post(f"/api/admin/paginas/{id_pagina}/duplicar", headers=h).status_code == 403


def test_max_banners_al_activar(client, db, agencia_b):
    _, h = agencia_b("inicial")
    with usar_agencia(2):
        banners = [Banner(titulo=f"B{i}", imagen_url="/x.png", activo=i < 3, tipo="banner") for i in range(4)]
        db.add_all(banners)
        db.commit()
        inactivo = banners[3].id_banner
    db.expunge_all()
    r = client.patch(f"/api/banners/{inactivo}/activo", json={"activo": True}, headers=h)
    assert r.status_code == 403 and r.json()["clave"] == "max_banners"


# ─── Bajar de plan ────────────────────────────────────────────────────────


def test_bajar_de_plan_con_exceso_se_bloquea_y_dice_que_sobra(client, db, agencia_b):
    _, h = agencia_b("profesional", metodo_cobro="manual", ciclo="mensual")
    _hoteles(db, 40)
    r = client.post("/api/mi-suscripcion/cambiar-plan", json={"plan": "inicial"}, headers=h)
    assert r.status_code == 409
    assert r.json()["codigo"] == "bajada_excede_limites"
    assert r.json()["detail"] == "Tienes 40 productos; Inicial permite 30 productos."
    assert r.json()["excesos"] == [{"clave": "max_productos", "uso": 40, "limite": 30}]
    # Nada se borró.
    assert limites.uso(db, "max_productos", 2) == 40


def test_uso_en_mi_suscripcion(client, db, agencia_b):
    _, h = agencia_b("inicial")
    _hoteles(db, 3)
    datos = client.get("/api/mi-suscripcion", headers=h).json()
    assert datos["uso"]["max_productos"] == {"uso": 3, "limite": 30}
    assert datos["uso"]["max_usuarios"] == {"uso": 1, "limite": 2}
    assert datos["uso"]["almacenamiento_mb"]["uso"] is None
    assert datos["limites"]["modulo_vuelos"] is False


def test_funciones_publicas_de_la_agencia(client, agencia_b):
    agencia_b("inicial")
    f = client.get("/api/agencia/funciones", headers={"X-Agencia": B}).json()
    assert f["plan"] == "inicial" and f["funciones"]["modulo_vuelos"] is False
    assert f["mostrar_marca_plataforma"] is True and f["sitio_en_prueba"] is False
    f1 = client.get("/api/agencia/funciones").json()
    assert all(f1["funciones"].values()) and f1["mostrar_marca_plataforma"] is False
