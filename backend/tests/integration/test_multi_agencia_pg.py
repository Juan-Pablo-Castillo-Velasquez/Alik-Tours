"""Multi-agencia contra PostgreSQL real (migración f4a7c2d9e1b3 aplicada
sobre los datos de demo): los datos existentes son de la agencia 1, una
agencia nueva arranca vacía y los únicos son por agencia."""

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from app.core.agencia import usar_agencia
from app.models.agencia_model import Agencia
from app.models.hotel_model import Hotel
from app.models.user_model import Usuario


@pytest.fixture
def agencia_b(db_real):
    agencia = Agencia(slug="pg-b", nombre="PG B")
    db_real.add(agencia)
    db_real.commit()
    return agencia


def test_datos_de_demo_quedaron_en_la_agencia_1(db_real):
    assert db_real.execute(text("SELECT count(*) FROM hoteles WHERE id_agencia IS DISTINCT FROM 1")).scalar() == 0
    assert db_real.execute(text("SELECT slug FROM agencias WHERE id_agencia = 1")).scalar() == "aliktours"
    assert db_real.execute(text("SELECT id_agencia FROM roles WHERE nombre_rol = 'superadmin'")).first() == (None,)


def test_agencia_nueva_arranca_vacia(client_real, agencia_b):
    assert client_real.get("/api/hoteles/").json() != []
    h = {"X-Agencia": "pg-b"}
    assert client_real.get("/api/hoteles/", headers=h).json() == []
    assert client_real.get("/api/paquetes/populares", headers=h).json() == []
    assert client_real.get("/api/paquetes/populares").status_code == 200


def test_correo_unico_por_agencia(db_real, agencia_b):
    correo = db_real.execute(text("SELECT correo_electronico FROM usuarios WHERE id_agencia = 1 LIMIT 1")).scalar()
    with usar_agencia(agencia_b.id_agencia):
        db_real.add(Usuario(username="copia", correo_electronico=correo, password_hash="x"))
        db_real.flush()  # en otra agencia: permitido
    with usar_agencia(1):
        db_real.add(Usuario(username="copia2", correo_electronico=correo, password_hash="x"))
        with pytest.raises(IntegrityError):
            db_real.flush()


def test_filtro_en_postgres(db_real, agencia_b):
    with usar_agencia(agencia_b.id_agencia):
        db_real.add(Hotel(nombre_hotel="Solo B"))
        db_real.flush()
        assert [h.nombre_hotel for h in db_real.query(Hotel).all()] == ["Solo B"]
    with usar_agencia(1):
        assert "Solo B" not in {h.nombre_hotel for h in db_real.query(Hotel).all()}
