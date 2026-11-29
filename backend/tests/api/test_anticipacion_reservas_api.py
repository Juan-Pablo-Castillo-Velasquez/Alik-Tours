"""Anticipación máxima para reservar en línea (por defecto ~5 meses).

Un cliente no puede reservar un viaje que empiece dentro de dos o tres
años: ni hoteles ni aerolíneas garantizan precios con tanto tiempo.
"""

from datetime import date, timedelta

import pytest

from app.models.hotel_model import Habitacion, Hotel, TipoHabitacion
from app.services.reglas_reserva import invalidar_cache_reglas

HOY = date.today()


@pytest.fixture(autouse=True)
def _sin_cache():
    invalidar_cache_reglas()
    yield
    invalidar_cache_reglas()


@pytest.fixture
def admin(crear_usuario):
    return crear_usuario(roles=("admin",), con_cliente=False)[1]


@pytest.fixture
def habitacion(db):
    tipo = TipoHabitacion(nombre_tipo="Doble", capacidad_personas=2)
    hotel = Hotel(nombre_hotel="Hotel Caribe", ciudad="Cartagena", pais="Colombia")
    db.add_all([tipo, hotel])
    db.commit()
    hab = Habitacion(
        id_hotel=hotel.id_hotel,
        id_tipo_habitacion=tipo.id_tipo_habitacion,
        numero_habitacion="101",
        precio_noche=200000,
        estado="disponible",
    )
    db.add(hab)
    db.commit()
    return hab


def _seleccion(hab, dias_desde_hoy, noches=3):
    entrada = HOY + timedelta(days=dias_desde_hoy)
    return {
        "tipo_producto": "hotel",
        "adultos": 2,
        "habitaciones": [
            {
                "id_habitacion": hab.id_habitacion,
                "fecha_checkin": str(entrada),
                "fecha_checkout": str(entrada + timedelta(days=noches)),
            }
        ],
    }


def test_reglas_publicas_por_defecto_cinco_meses(client):
    r = client.get("/api/reservas/reglas")
    assert r.status_code == 200
    datos = r.json()
    assert datos["anticipacion_max_dias"] == 150
    assert datos["plazo"] == "5 meses"
    assert datos["fecha_maxima_inicio"] == str(HOY + timedelta(days=150))


def test_dentro_del_plazo_se_cotiza_y_reserva(client, crear_usuario, habitacion):
    usuario, h = crear_usuario()
    assert client.post("/api/reservas/cotizar", json=_seleccion(habitacion, 150)).status_code == 200
    r = client.post("/api/reservas", json={"id_cliente": usuario.id_cliente, **_seleccion(habitacion, 140)}, headers=h)
    assert r.status_code == 201, r.text


def test_un_viaje_a_anos_vista_no_se_puede_reservar(client, crear_usuario, habitacion):
    usuario, h = crear_usuario()
    cot = client.post("/api/reservas/cotizar", json=_seleccion(habitacion, 923))
    assert cot.status_code == 422
    assert "5 meses" in cot.json()["detail"]
    r = client.post("/api/reservas", json={"id_cliente": usuario.id_cliente, **_seleccion(habitacion, 151)}, headers=h)
    assert r.status_code == 422
    assert "anticipación" in r.json()["detail"]


def test_el_flujo_antiguo_tambien_respeta_el_plazo(client, crear_usuario):
    usuario, h = crear_usuario()
    inicio = HOY + timedelta(days=400)
    r = client.post(
        "/api/reservas",
        json={
            "id_cliente": usuario.id_cliente,
            "fecha_inicio": str(inicio),
            "fecha_fin": str(inicio + timedelta(days=2)),
            "numero_personas": 1,
        },
        headers=h,
    )
    assert r.status_code == 422
    assert "anticipación" in r.json()["detail"]


def test_la_agencia_puede_reservar_mas_adelante(client, crear_usuario, admin, habitacion):
    usuario, _ = crear_usuario()
    r = client.post(
        "/api/reservas", json={"id_cliente": usuario.id_cliente, **_seleccion(habitacion, 300)}, headers=admin
    )
    assert r.status_code == 201, r.text


def test_el_admin_cambia_el_plazo_a_tres_meses(client, admin, habitacion):
    r = client.post(
        "/api/configuracion",
        json={"clave": "reservas_anticipacion_max_dias", "valor": "90", "descripcion": "3 meses"},
        headers=admin,
    )
    assert r.status_code in (201, 409), r.text
    if r.status_code == 409:
        fila = next(
            c
            for c in client.get("/api/configuracion", headers=admin).json()
            if c["clave"] == "reservas_anticipacion_max_dias"
        )
        client.put(f"/api/configuracion/{fila['id_config']}", json={"valor": "90"}, headers=admin)
    assert client.get("/api/reservas/reglas").json()["plazo"] == "3 meses"
    assert client.post("/api/reservas/cotizar", json=_seleccion(habitacion, 100)).status_code == 422
    assert client.post("/api/reservas/cotizar", json=_seleccion(habitacion, 80)).status_code == 200


def test_valor_invalido_usa_el_de_por_defecto(client, admin):
    client.post(
        "/api/configuracion",
        json={"clave": "reservas_anticipacion_max_dias", "valor": "muchos"},
        headers=admin,
    )
    assert client.get("/api/reservas/reglas").json()["anticipacion_max_dias"] == 150
