"""Multi-agencia de punta a punta por la API (docs/MULTI-AGENCIA.md).

Agencia 1 (A, la de siempre) y agencia 2 (B, slug "viajes-b"): cada una ve,
edita y borra solo lo suyo; una sesión de una agencia no sirve en otra; la
agencia se resuelve por cabecera, dominio, subdominio o por defecto; una
agencia suspendida responde 403; el superadmin gestiona todas."""

from datetime import date

import pytest

from app.core.agencia import usar_agencia
from app.core.security import create_access_token
from app.models.agencia_model import Agencia
from app.models.auth_model import Rol, UsuarioRol
from app.models.cliente_model import Cliente
from app.models.facturacion_model import FacturaElectronica
from app.models.hotel_model import Hotel
from app.models.reserva_model import HistorialReserva, MetodoPago, Pago, Reserva
from app.models.sitio_model import Pagina, SitioConfig
from app.models.user_model import Usuario
from app.repositories.sitio_repository import PaginaRepository

B = {"X-Agencia": "viajes-b"}


def _rol(db, nombre):
    rol = db.query(Rol).filter(Rol.nombre_rol == nombre).first()
    if rol is None:
        rol = Rol(nombre_rol=nombre)
        rol._sin_agencia = True
        db.add(rol)
        db.flush()
    return rol


def _usuario(db, agencia, correo, roles, sin_agencia=False):
    u = Usuario(
        username=correo.split("@")[0],
        correo_electronico=correo,
        password_hash="x",
        activo=True,
        verificado=True,
        id_agencia=agencia,
    )
    if sin_agencia:
        u._sin_agencia = True
    db.add(u)
    db.flush()
    for nombre in roles:
        db.add(UsuarioRol(id_usuario=u.id_usuario, id_rol=_rol(db, nombre).id_rol))
    db.commit()
    datos = {"sub": str(u.id_usuario), "roles": list(roles)}
    if agencia is not None:
        datos["agencia"] = agencia
    return u, {"Authorization": f"Bearer {create_access_token(data=datos)}"}


@pytest.fixture
def mundo(db):
    """Dos agencias con un hotel, un cliente, una reserva, un pago, una
    factura y su sitio cada una, más un admin por agencia y un superadmin."""
    db.add(Agencia(id_agencia=2, slug="viajes-b", nombre="Viajes B", dominio_personalizado="reservas.viajesb.co"))
    db.commit()
    metodo = MetodoPago(nombre_metodo="Efectivo", codigo="efectivo")
    db.add(metodo)
    db.commit()
    datos = {}
    for ag in (1, 2):
        with usar_agencia(ag):
            hotel = Hotel(nombre_hotel=f"Hotel de {ag}", ciudad="Cartagena", publicado=True)
            cliente = Cliente(nombre="Ana", apellido=f"Ag{ag}", cedula="123", correo="ana@correo.co")
            db.add_all([hotel, cliente])
            db.flush()
            reserva = Reserva(
                id_cliente=cliente.id_cliente,
                numero_personas=2,
                estado="pendiente",
                fecha_inicio=date(2027, 1, 10),
                fecha_fin=date(2027, 1, 12),
            )
            db.add(reserva)
            db.flush()
            pago = Pago(id_reserva=reserva.id_reserva, id_metodo_pago=metodo.id_metodo, monto=1000, estado="pendiente")
            factura = FacturaElectronica(tipo="factura", estado="borrador", id_reserva=reserva.id_reserva)
            pagina = Pagina(slug="contacto", titulo=f"Contacto {ag}", estado="publicada")
            db.add_all([pago, factura, SitioConfig(nombre_comercial=f"Sitio {ag}"), pagina])
            db.commit()
            # Lo público sale de la versión publicada (constructor avanzado).
            PaginaRepository.publicar(db, pagina.id)
            datos[ag] = {
                "hotel": hotel.id_hotel,
                "cliente": cliente.id_cliente,
                "reserva": reserva.id_reserva,
                "pago": pago.id_pago,
                "factura": factura.id_factura,
            }
    _, datos["admin_a"] = _usuario(db, 1, "admin@a.co", ["admin"])
    _, datos["admin_b"] = _usuario(db, 2, "admin@b.co", ["admin"])
    _, datos["super"] = _usuario(db, None, "root@plataforma.co", ["superadmin"], sin_agencia=True)
    # Las rutas comparten esta sesión: se vacía el mapa de identidad para que
    # cada petición cargue de la BD (como en producción, sesión nueva).
    db.expunge_all()
    return datos


# ─── Resolución de la agencia ─────────────────────────────────────────────


def test_por_defecto_es_la_agencia_1(client, mundo):
    assert client.get("/api/sitio").json()["nombre_comercial"] == "Sitio 1"


def test_por_cabecera(client, mundo):
    assert client.get("/api/sitio", headers=B).json()["nombre_comercial"] == "Sitio 2"
    # La caché de A no se le sirve a B ni al revés.
    assert client.get("/api/sitio").json()["nombre_comercial"] == "Sitio 1"


def test_cabecera_con_agencia_inexistente_da_404(client, mundo):
    r = client.get("/api/sitio", headers={"X-Agencia": "no-existe"})
    assert r.status_code == 404
    assert "no existe" in r.json()["detail"]


def test_por_dominio_personalizado(client, mundo):
    r = client.get("/api/sitio", headers={"Host": "reservas.viajesb.co"})
    assert r.json()["nombre_comercial"] == "Sitio 2"


def test_por_subdominio_con_dominio_base(client, mundo, monkeypatch):
    from app.core.config import settings

    monkeypatch.setattr(settings, "DOMINIO_BASE", "plataforma.test")
    assert client.get("/api/sitio", headers={"Host": "viajes-b.plataforma.test"}).json()["nombre_comercial"] == (
        "Sitio 2"
    )
    assert client.get("/api/sitio", headers={"Host": "nadie.plataforma.test"}).status_code == 404
    # www y el dominio base solos caen en la agencia por defecto.
    assert client.get("/api/sitio", headers={"Host": "www.plataforma.test"}).json()["nombre_comercial"] == "Sitio 1"


def test_dominio_desconocido_cae_en_la_agencia_1(client, mundo):
    assert client.get("/api/sitio", headers={"Host": "otro.com"}).json()["nombre_comercial"] == "Sitio 1"


# ─── Aislamiento ──────────────────────────────────────────────────────────


def test_hoteles_aislados(client, mundo):
    nombres_a = {h["nombre_hotel"] for h in client.get("/api/hoteles/").json()}
    nombres_b = {h["nombre_hotel"] for h in client.get("/api/hoteles/", headers=B).json()}
    assert nombres_a == {"Hotel de 1"} and nombres_b == {"Hotel de 2"}
    assert client.get(f"/api/hoteles/{mundo[1]['hotel']}", headers=B).status_code == 404
    # El admin de B no puede editar ni borrar el hotel de A.
    h = {**mundo["admin_b"], **B}
    assert client.put(f"/api/hoteles/{mundo[1]['hotel']}", json={"nombre_hotel": "X"}, headers=h).status_code == 404
    assert client.delete(f"/api/hoteles/{mundo[1]['hotel']}", headers=h).status_code == 404
    assert client.get(f"/api/hoteles/{mundo[1]['hotel']}").json()["nombre_hotel"] == "Hotel de 1"


def test_hotel_creado_queda_en_su_agencia(client, mundo, db):
    h = {**mundo["admin_b"], **B}
    r = client.post("/api/hoteles/", json={"nombre_hotel": "Nuevo B", "ciudad": "Cali"}, headers=h)
    assert r.status_code in (200, 201), r.text
    assert db.query(Hotel).filter_by(nombre_hotel="Nuevo B").one().id_agencia == 2
    assert "Nuevo B" not in {x["nombre_hotel"] for x in client.get("/api/hoteles/").json()}


def test_reservas_pagos_y_clientes_aislados(client, mundo):
    h = {**mundo["admin_b"], **B}
    assert {r["id_reserva"] for r in client.get("/api/reservas", headers=h).json()} == {mundo[2]["reserva"]}
    assert client.get(f"/api/reservas/{mundo[1]['reserva']}", headers=h).status_code == 404
    assert {p["id_pago"] for p in client.get("/api/pagos", headers=h).json()} == {mundo[2]["pago"]}
    assert client.get(f"/api/pagos/{mundo[1]['pago']}", headers=h).status_code == 404
    assert client.delete(f"/api/pagos/{mundo[1]['pago']}", headers=h).status_code == 404
    assert {c["id_cliente"] for c in client.get("/api/clientes", headers=h).json()} == {mundo[2]["cliente"]}
    assert client.get(f"/api/clientes/{mundo[1]['cliente']}", headers=h).status_code == 404
    assert client.delete(f"/api/clientes/{mundo[1]['cliente']}", headers=h).status_code == 404


def test_facturas_aisladas(client, mundo):
    h = {**mundo["admin_b"], **B}
    r = client.get("/api/facturacion/documentos", headers=h)
    assert r.status_code == 200, r.text
    cuerpo = r.json()
    items = cuerpo["items"] if isinstance(cuerpo, dict) else cuerpo
    assert {f["id_factura"] for f in items} == {mundo[2]["factura"]}
    assert client.get(f"/api/facturacion/documentos/{mundo[1]['factura']}", headers=h).status_code == 404


def test_sitio_y_paginas_aislados(client, mundo):
    h = {**mundo["admin_b"], **B}
    r = client.put("/api/admin/sitio", json={"nombre_comercial": "B renovada"}, headers=h)
    assert r.status_code == 200, r.text
    assert client.get("/api/sitio", headers=B).json()["nombre_comercial"] == "B renovada"
    assert client.get("/api/sitio").json()["nombre_comercial"] == "Sitio 1"
    # Mismo slug en las dos agencias, cada una ve la suya.
    assert client.get("/api/paginas/contacto").json()["titulo"] == "Contacto 1"
    assert client.get("/api/paginas/contacto", headers=B).json()["titulo"] == "Contacto 2"


def test_token_de_una_agencia_no_sirve_en_otra(client, mundo):
    r = client.get("/api/reservas", headers={**mundo["admin_a"], **B})
    assert r.status_code == 403
    assert "otra agencia" in r.json()["detail"]
    assert client.get("/api/usuarios/me", headers={**mundo["admin_a"], **B}).status_code == 403
    assert client.put(
        "/api/admin/sitio", json={"nombre_comercial": "X"}, headers={**mundo["admin_a"], **B}
    ).status_code in (
        403,
        422,
    )
    # En su propia agencia sí funciona.
    assert client.get("/api/reservas", headers=mundo["admin_a"]).status_code == 200


def test_token_sin_claim_de_agencia_lo_decide_la_bd(client, mundo, db):
    u = db.query(Usuario).filter_by(correo_electronico="admin@a.co").one()
    viejo = {"Authorization": f"Bearer {create_access_token(data={'sub': str(u.id_usuario), 'roles': ['admin']})}"}
    assert client.get("/api/reservas", headers=viejo).status_code == 200
    assert client.get("/api/reservas", headers={**viejo, **B}).status_code == 403


def test_mismo_correo_en_dos_agencias(client, mundo):
    cuerpo = {"username": "laura", "correo_electronico": "laura@correo.co", "password": "Segura123"}
    assert client.post("/auth/register", json=cuerpo).status_code in (200, 201)
    r = client.post("/auth/register", json=cuerpo, headers=B)
    assert r.status_code in (200, 201), r.text
    assert client.post("/auth/register", json=cuerpo, headers=B).status_code in (400, 409)


# ─── Agencia suspendida ───────────────────────────────────────────────────


def test_agencia_suspendida_responde_403(client, mundo, db):
    db.get(Agencia, 2).estado = "suspendida"
    db.commit()
    r = client.get("/api/hoteles/", headers=B)
    assert r.status_code == 403
    assert "suspendida" in r.json()["detail"]
    assert client.get("/api/hoteles/").status_code == 200
    # La plataforma sigue respondiendo aunque la cabecera apunte a la suspendida.
    assert client.get("/api/plataforma/agencias", headers={**mundo["super"], **B}).status_code == 200


# ─── Superadmin y plataforma ──────────────────────────────────────────────


def test_plataforma_exige_superadmin(client, mundo):
    assert client.get("/api/plataforma/agencias").status_code == 401
    assert client.get("/api/plataforma/agencias", headers=mundo["admin_a"]).status_code == 403


def test_superadmin_lista_suspende_y_reactiva(client, mundo):
    h = mundo["super"]
    assert [a["slug"] for a in client.get("/api/plataforma/agencias", headers=h).json()] == ["aliktours", "viajes-b"]
    r = client.post("/api/plataforma/agencias/2/suspender", json={"motivo": "Pago vencido"}, headers=h)
    assert r.status_code == 200 and r.json()["estado"] == "suspendida"
    assert r.json()["motivo_suspension"] == "Pago vencido"
    assert client.get("/api/sitio", headers=B).status_code == 403
    # SaaS: reactivar (como suspender) exige motivo para la auditoría.
    assert client.post("/api/plataforma/agencias/2/reactivar", headers=h).status_code == 422
    r = client.post("/api/plataforma/agencias/2/reactivar", json={"motivo": "Pago recibido"}, headers=h)
    assert r.json()["estado"] == "activa" and r.json()["motivo_suspension"] is None
    assert client.get("/api/sitio", headers=B).status_code == 200
    assert client.get("/api/plataforma/agencias/99", headers=h).status_code == 404


def test_superadmin_no_administra_agencias_sin_sesion_de_soporte(client, mundo):
    # El superadmin tiene su propia consola (/api/plataforma); en una agencia
    # no actúa como admin salvo con un token de "entrar como soporte".
    assert client.get("/api/reservas", headers={**mundo["super"], **B}).status_code == 403
    assert client.get("/api/plataforma/agencias", headers=mundo["super"]).status_code == 200


def test_superadmin_crea_agencia_con_sitio_y_admin(client, mundo, db):
    cuerpo = {
        "slug": "Viajes-Sol",
        "nombre": "Viajes Sol",
        "email_contacto": "hola@viajessol.co",
        "admin": {"correo_electronico": "jefe@viajessol.co", "password": "Segura123"},
    }
    r = client.post("/api/plataforma/agencias", json=cuerpo, headers=mundo["super"])
    assert r.status_code == 201, r.text
    nueva = r.json()
    assert nueva["slug"] == "viajes-sol" and nueva["plan"] == "fundador" and nueva["estado"] == "activa"
    hs = {"X-Agencia": "viajes-sol"}
    assert client.get("/api/sitio", headers=hs).json()["nombre_comercial"] == "Viajes Sol"
    assert client.get("/api/paginas/inicio", headers=hs).status_code == 200
    assert client.get("/api/hoteles/", headers=hs).json() == []
    admin = db.get(Usuario, nueva["id_usuario_admin"])
    assert admin.id_agencia == nueva["id_agencia"]
    # El admin nuevo inicia sesión en SU agencia, no en la 1.
    login = {"username": "jefe@viajessol.co", "password": "Segura123"}
    assert client.post("/auth/login", json=login).status_code == 401
    r = client.post("/auth/login", json=login, headers=hs)
    assert r.status_code == 200, r.text
    assert "admin" in r.json()["roles"]
    token = {"Authorization": f"Bearer {r.json()['access_token']}"}
    assert client.get("/api/reservas", headers={**token, **hs}).status_code == 200
    assert client.get("/api/reservas", headers=token).status_code == 403
    # Slug repetido o reservado.
    assert client.post("/api/plataforma/agencias", json=cuerpo, headers=mundo["super"]).status_code == 409
    cuerpo["slug"] = "www"
    assert client.post("/api/plataforma/agencias", json=cuerpo, headers=mundo["super"]).status_code == 422


def test_admin_de_agencia_no_reparte_superadmin_ni_borra_roles_del_sistema(client, mundo, db):
    h = mundo["admin_a"]
    roles = client.get("/api/roles", headers=h).json()
    assert "superadmin" not in {r["nombre_rol"] for r in roles}
    cuerpo = {"username": "nuevo", "correo_electronico": "n@a.co", "password": "Segura123", "roles": ["superadmin"]}
    assert client.post("/api/usuarios", json=cuerpo, headers=h).status_code == 403
    assert client.post("/api/roles", json={"nombre_rol": "superadmin"}, headers=h).status_code == 409
    _rol(db, "cliente")
    db.commit()
    id_cliente = db.query(Rol).filter_by(nombre_rol="cliente").one().id_rol
    assert client.delete(f"/api/roles/{id_cliente}", headers=h).status_code == 400


def test_roles_creados_son_de_la_agencia(client, mundo, db):
    r = client.post("/api/roles", json={"nombre_rol": "guia_b"}, headers={**mundo["admin_b"], **B})
    assert r.status_code == 201
    assert db.query(Rol).filter_by(nombre_rol="guia_b").one().id_agencia == 2
    assert "guia_b" not in {x["nombre_rol"] for x in client.get("/api/roles", headers=mundo["admin_a"]).json()}


def test_superadmin_inicia_sesion_desde_cualquier_agencia(client, db, mundo):
    from app.services.plataforma_service import crear_superadmin

    crear_superadmin(db, "ops@plataforma.co", "Segura123")
    login = {"username": "ops@plataforma.co", "password": "Segura123"}
    r = client.post("/auth/login", json=login, headers=B)
    assert r.status_code == 200, r.text
    assert r.json()["roles"] == ["superadmin"]


# ─── Procesos sin petición ────────────────────────────────────────────────


def test_webhook_toma_la_agencia_del_pago(db, mundo):
    from app.services.pasarelas.base import EVENTO_APROBADO, EventoPago
    from app.services.webhook_pagos import agencia_del_evento

    pago = db.get(Pago, mundo[2]["pago"])
    pago.pasarela = "stripe"
    pago.referencia_externa = "cs_test_b"
    db.commit()
    evento = EventoPago(id_evento="evt_1", tipo=EVENTO_APROBADO, tipo_original="x", referencia_externa="cs_test_b")
    # Aunque el contexto sea la agencia 1 (Stripe llama sin cabecera).
    with usar_agencia(1):
        assert agencia_del_evento(db, "stripe", evento) == 2


def test_vencimiento_en_segundo_plano_por_agencia(db, mundo):
    from datetime import datetime, timedelta

    from app.services.ciclo_pago import vencer_reservas_todas_las_agencias

    reserva = db.get(Reserva, mundo[2]["reserva"])
    reserva.expira_en = datetime.utcnow() - timedelta(hours=1)
    db.get(Pago, mundo[2]["pago"]).estado = "cancelado"
    db.commit()
    assert vencer_reservas_todas_las_agencias(db) == 2
    db.expire_all()
    assert db.get(Reserva, mundo[2]["reserva"]).estado == "cancelada"
    historial = db.query(HistorialReserva).filter_by(id_reserva=mundo[2]["reserva"]).all()
    assert historial and all(h.id_agencia == 2 for h in historial)
