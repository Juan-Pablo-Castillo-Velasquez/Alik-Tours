"""Vuelo + hotel opcional: el cliente puede reservar un vuelo y agregarle un
hotel en el destino, o reservar un hotel y agregarle el vuelo. Nada es
obligatorio: cada producto se sigue vendiendo solo."""

from datetime import timedelta

import pytest

from app.models.hotel_model import Habitacion, Hotel, TipoHabitacion
from tests.api.test_ecosistema_reservas_api import SALIDA, _oferta, _viajero


@pytest.fixture
def admin(crear_usuario):
    return crear_usuario(roles=("admin",), con_cliente=False)[1]


@pytest.fixture
def habitacion(db):
    tipo = TipoHabitacion(nombre_tipo="Doble", capacidad_personas=2)
    hotel = Hotel(nombre_hotel="Hotel Muralla", ciudad="Cartagena", pais="Colombia")
    db.add_all([tipo, hotel])
    db.commit()
    hab = Habitacion(
        id_hotel=hotel.id_hotel,
        id_tipo_habitacion=tipo.id_tipo_habitacion,
        numero_habitacion="201",
        precio_noche=200000,
        estado="disponible",
    )
    db.add(hab)
    db.commit()
    return hab


def _hab(hab, entrada, noches):
    return {
        "id_habitacion": hab.id_habitacion,
        "fecha_checkin": str(entrada),
        "fecha_checkout": str(entrada + timedelta(days=noches)),
    }


def test_vuelo_con_hotel_suma_las_dos_cosas_y_se_reserva(client, crear_usuario, admin, habitacion, db):
    oferta = _oferta(client, admin, venta_independiente=True)
    usuario, h = crear_usuario()
    sel = {
        "tipo_producto": "vuelo",
        "id_oferta_vuelo": oferta["id_oferta"],
        "adultos": 2,
        "habitaciones": [_hab(habitacion, SALIDA, 3)],
    }
    cot = client.post("/api/reservas/cotizar", json=sel)
    assert cot.status_code == 200, cot.text
    datos = cot.json()
    assert datos["total"] == 2 * 450000 + 3 * 200000
    assert {c["tipo"] for c in datos["conceptos"]} >= {"vuelo", "habitacion"}

    r = client.post(
        "/api/reservas",
        json={
            "id_cliente": usuario.id_cliente,
            **sel,
            "viajeros": [_viajero(n=1, es_titular=True), _viajero(n=2)],
            "precio_esperado": datos["total"],
        },
        headers=h,
    )
    assert r.status_code == 201, r.text
    reserva = r.json()
    assert reserva["tipo_producto"] == "vuelo"
    detalle = client.get(f"/api/reservas/{reserva['id_reserva']}", headers=h).json()
    assert detalle["id_oferta_vuelo"] == oferta["id_oferta"]
    assert len(detalle["habitaciones"]) == 1


def test_el_vuelo_sigue_vendiendose_solo(client, admin):
    oferta = _oferta(client, admin, venta_independiente=True)
    cot = client.post(
        "/api/reservas/cotizar", json={"tipo_producto": "vuelo", "id_oferta_vuelo": oferta["id_oferta"], "adultos": 1}
    )
    assert cot.status_code == 200
    assert {c["tipo"] for c in cot.json()["conceptos"]} == {"vuelo"}


def test_hotel_con_vuelo_opcional(client, admin, habitacion):
    oferta = _oferta(client, admin, venta_independiente=True)
    sin_vuelo = {"tipo_producto": "hotel", "adultos": 2, "habitaciones": [_hab(habitacion, SALIDA, 2)]}
    assert client.post("/api/reservas/cotizar", json=sin_vuelo).json()["total"] == 400000
    con_vuelo = {**sin_vuelo, "id_oferta_vuelo": oferta["id_oferta"]}
    cot = client.post("/api/reservas/cotizar", json=con_vuelo)
    assert cot.status_code == 200, cot.text
    assert cot.json()["total"] == 400000 + 2 * 450000
    assert cot.json()["estado_vuelo"] == "independiente"


def test_hotel_antes_de_que_llegue_el_vuelo_responde_422(client, admin, habitacion):
    oferta = _oferta(client, admin, venta_independiente=True)
    sel = {
        "tipo_producto": "vuelo",
        "id_oferta_vuelo": oferta["id_oferta"],
        "adultos": 1,
        "habitaciones": [_hab(habitacion, SALIDA - timedelta(days=1), 2)],
    }
    r = client.post("/api/reservas/cotizar", json=sel)
    assert r.status_code == 422
    assert "antes de que llegue el vuelo" in r.json()["detail"]


def test_hotel_despues_del_regreso_responde_422(client, admin, habitacion):
    oferta = _oferta(client, admin, venta_independiente=True)  # regresa a los 3 días
    sel = {
        "tipo_producto": "vuelo",
        "id_oferta_vuelo": oferta["id_oferta"],
        "adultos": 1,
        "habitaciones": [_hab(habitacion, SALIDA, 5)],
    }
    r = client.post("/api/reservas/cotizar", json=sel)
    assert r.status_code == 422
    assert "después del vuelo de regreso" in r.json()["detail"]


def test_vuelo_que_solo_va_en_paquete_no_se_suma_a_un_hotel(client, admin, habitacion):
    oferta = _oferta(client, admin, venta_independiente=False)
    sel = {
        "tipo_producto": "hotel",
        "adultos": 1,
        "id_oferta_vuelo": oferta["id_oferta"],
        "habitaciones": [_hab(habitacion, SALIDA, 2)],
    }
    assert client.post("/api/reservas/cotizar", json=sel).status_code == 422


def test_hotel_en_otra_ciudad_avisa(client, admin, habitacion, db):
    habitacion.hotel.ciudad = "Santa Marta"
    db.commit()
    oferta = _oferta(client, admin, venta_independiente=True)
    sel = {
        "tipo_producto": "vuelo",
        "id_oferta_vuelo": oferta["id_oferta"],
        "adultos": 1,
        "habitaciones": [_hab(habitacion, SALIDA, 2)],
    }
    cot = client.post("/api/reservas/cotizar", json=sel).json()
    assert any("Santa Marta" in a for a in cot["advertencias"])


def test_hoteles_disponibles_en_la_ciudad_del_vuelo(client, habitacion):
    r = client.get(
        "/api/hoteles/disponibilidad-ciudad",
        params={
            "ciudad": "cartagena",
            "fecha_checkin": str(SALIDA),
            "fecha_checkout": str(SALIDA + timedelta(days=3)),
            "personas": 2,
        },
    )
    assert r.status_code == 200, r.text
    hoteles = r.json()
    assert hoteles[0]["nombre_hotel"] == "Hotel Muralla"
    assert hoteles[0]["noches"] == 3
    assert hoteles[0]["habitaciones"][0]["total_estadia"] == 600000
    # más personas de las que caben: no aparece
    r = client.get(
        "/api/hoteles/disponibilidad-ciudad",
        params={
            "ciudad": "cartagena",
            "fecha_checkin": str(SALIDA),
            "fecha_checkout": str(SALIDA + timedelta(days=3)),
            "personas": 5,
        },
    )
    assert r.json() == []
