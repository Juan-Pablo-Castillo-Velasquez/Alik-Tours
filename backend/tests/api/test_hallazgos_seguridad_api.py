"""Hallazgos de la auditoría de seguridad (diciembre 2026).

- El flujo antiguo de POST /reservas (sin tipo_producto) ya no deja a un
  cliente reservar hoteles ocultos, cientos de noches o fechas pasadas.
- A un empleado al que le quitan el rol deja de tratarse como equipo en la
  siguiente petición, no cuando vence su token.
"""

from datetime import date, timedelta

import pytest
from sqlalchemy import text

from app.models.hotel_model import Habitacion, Hotel, TipoHabitacion

HOY = date.today()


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


def _antigua(usuario, hab, entrada, noches, **extra):
    salida = entrada + timedelta(days=noches)
    return {
        "id_cliente": usuario.id_cliente,
        "fecha_inicio": str(entrada),
        "fecha_fin": str(salida),
        "numero_personas": 1,
        "habitaciones": [
            {"id_habitacion": hab.id_habitacion, "fecha_checkin": str(entrada), "fecha_checkout": str(salida)}
        ],
        **extra,
    }


class TestFlujoAntiguoDeReservas:
    def test_un_cliente_no_reserva_cientos_de_noches(self, client, crear_usuario, habitacion):
        usuario, h = crear_usuario()

        r = client.post("/api/reservas", json=_antigua(usuario, habitacion, HOY + timedelta(days=5), 290), headers=h)

        assert r.status_code == 422

    def test_un_cliente_no_reserva_un_hotel_oculto(self, client, crear_usuario, habitacion, db):
        usuario, h = crear_usuario()
        db.query(Hotel).filter(Hotel.id_hotel == habitacion.id_hotel).update({"publicado": False})
        db.commit()

        r = client.post("/api/reservas", json=_antigua(usuario, habitacion, HOY + timedelta(days=5), 2), headers=h)

        assert r.status_code == 404

    def test_un_cliente_no_elige_el_asesor_responsable(self, client, crear_usuario, habitacion):
        usuario, h = crear_usuario()

        r = client.post(
            "/api/reservas", json=_antigua(usuario, habitacion, HOY + timedelta(days=5), 2, id_empleado=1), headers=h
        )

        assert r.status_code == 201, r.text
        assert r.json().get("id_empleado") is None

    def test_una_reserva_normal_sigue_funcionando(self, client, crear_usuario, habitacion):
        usuario, h = crear_usuario()

        r = client.post("/api/reservas", json=_antigua(usuario, habitacion, HOY + timedelta(days=5), 3), headers=h)

        assert r.status_code == 201, r.text


def test_un_empleado_sin_rol_ya_no_reserva_a_nombre_de_otros(client, crear_usuario, habitacion, db):
    cliente, _ = crear_usuario()
    empleado, h = crear_usuario(roles=("empleado",), con_cliente=False)
    # Le quitan el rol; su token (con "empleado" adentro) sigue vigente.
    db.execute(text("DELETE FROM usuarios_roles WHERE id_usuario = :u"), {"u": empleado.id_usuario})
    db.commit()

    r = client.post("/api/reservas", json=_antigua(cliente, habitacion, HOY + timedelta(days=5), 2), headers=h)

    assert r.status_code == 403


def test_no_se_resena_una_reserva_pendiente_sin_viajar(client, crear_usuario, db):
    # Antes 3 reservas pendientes daban 3 reseñas públicas de 5 estrellas.
    from app.models.reserva_model import Reserva

    usuario, h = crear_usuario()
    reserva = Reserva(
        id_cliente=usuario.id_cliente,
        numero_personas=1,
        estado="pendiente",
        fecha_inicio=HOY + timedelta(days=10),
        fecha_fin=HOY + timedelta(days=12),
    )
    db.add(reserva)
    db.commit()

    r = client.post(
        "/api/resenas",
        json={"id_reserva": reserva.id_reserva, "calificacion": 5, "comentario": "Excelente hotel, todo perfecto."},
        headers=h,
    )

    assert r.status_code == 422
