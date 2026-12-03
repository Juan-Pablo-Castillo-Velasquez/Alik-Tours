"""Filtro central multi-agencia (app/core/agencia.py) a nivel de SQLAlchemy:
todas las formas de consultar que usa el código quedan restringidas a la
agencia del contexto, y lo que se crea queda en esa agencia."""

import pytest
from sqlalchemy import delete, func, select, update

from app.core.agencia import TODAS_LAS_AGENCIAS, id_agencia_actual, id_agencia_sql, prefijo_cache, usar_agencia
from app.models.agencia_model import Agencia
from app.models.auth_model import Rol
from app.models.hotel_model import Hotel
from app.models.user_model import Usuario


@pytest.fixture
def dos_agencias(db):
    db.add(Agencia(id_agencia=2, slug="otra", nombre="Otra"))
    db.commit()
    db.add_all(
        [
            Hotel(nombre_hotel="De la 1", id_agencia=1),
            Hotel(nombre_hotel="De la 2 A", id_agencia=2),
            Hotel(nombre_hotel="De la 2 B", id_agencia=2),
        ]
    )
    db.commit()
    return db


def _nombres(db):
    return sorted(h.nombre_hotel for h in db.query(Hotel).all())


def test_sin_contexto_no_filtra(dos_agencias):
    assert id_agencia_actual() is None
    assert len(_nombres(dos_agencias)) == 3


def test_query_y_select_filtran(dos_agencias):
    db = dos_agencias
    with usar_agencia(2):
        assert _nombres(db) == ["De la 2 A", "De la 2 B"]
        assert db.query(func.count(Hotel.id_hotel)).scalar() == 2
        assert db.execute(select(func.count()).select_from(Hotel)).scalar() == 2
        assert sorted(n for (n,) in db.query(Hotel.nombre_hotel).all()) == ["De la 2 A", "De la 2 B"]
        assert db.execute(select(Hotel).where(Hotel.nombre_hotel == "De la 1")).first() is None
    with usar_agencia(1):
        assert _nombres(db) == ["De la 1"]


def test_get_de_otra_agencia_no_aparece(dos_agencias):
    db = dos_agencias
    id_ajeno = db.query(Hotel).filter(Hotel.id_agencia == 2).first().id_hotel
    db.expunge_all()  # sin el mapa de identidad, como en una petición nueva
    with usar_agencia(1):
        assert db.get(Hotel, id_ajeno) is None


def test_update_y_delete_masivos_no_tocan_otra_agencia(dos_agencias):
    db = dos_agencias
    with usar_agencia(1):
        assert db.query(Hotel).update({"ciudad": "X"}, synchronize_session=False) == 1
        assert db.execute(update(Hotel).values(pais="P")).rowcount == 1
        assert db.execute(delete(Hotel).where(Hotel.nombre_hotel == "De la 2 A")).rowcount == 0
        db.commit()
    db.expire_all()
    otros = db.query(Hotel).filter(Hotel.id_agencia == 2).all()
    assert len(otros) == 2 and all(h.ciudad is None and h.pais is None for h in otros)


def test_lo_creado_queda_en_la_agencia_del_contexto(dos_agencias):
    db = dos_agencias
    with usar_agencia(2):
        db.add(Hotel(nombre_hotel="Nuevo"))
        db.commit()
    assert db.query(Hotel).filter_by(nombre_hotel="Nuevo").one().id_agencia == 2
    # Sin contexto: agencia por defecto.
    db.add(Hotel(nombre_hotel="Sin contexto"))
    db.commit()
    assert db.query(Hotel).filter_by(nombre_hotel="Sin contexto").one().id_agencia == 1


def test_no_se_puede_crear_en_otra_agencia_desde_un_contexto(dos_agencias):
    db = dos_agencias
    with usar_agencia(1), pytest.raises(PermissionError):
        db.add(Hotel(nombre_hotel="Colado", id_agencia=2))
        db.flush()
    db.rollback()


def test_opcion_todas_las_agencias(dos_agencias):
    with usar_agencia(1):
        assert dos_agencias.query(Hotel).execution_options(**TODAS_LAS_AGENCIAS).count() == 3


def test_roles_compartidos_y_propios(dos_agencias):
    db = dos_agencias
    db.add(Rol(nombre_rol="admin"))  # sin contexto: compartido (NULL)
    db.commit()
    with usar_agencia(2):
        db.add(Rol(nombre_rol="guia_local"))
        db.commit()
        assert sorted(r.nombre_rol for r in db.query(Rol).all()) == ["admin", "guia_local"]
    with usar_agencia(1):
        assert [r.nombre_rol for r in db.query(Rol).all()] == ["admin"]


def test_cuenta_de_plataforma_queda_sin_agencia(db):
    u = Usuario(username="root", correo_electronico="root@plataforma.test", password_hash="x")
    u._sin_agencia = True
    db.add(u)
    db.commit()
    assert u.id_agencia is None


def test_prefijos_y_sql():
    assert id_agencia_sql() == 1
    with usar_agencia(7):
        assert id_agencia_sql() == 7
        assert prefijo_cache() == "ag7:"
