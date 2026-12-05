"""Catálogo de planes: la migración siembra lo mismo que el código y las
claves de límites se validan con tipos estrictos."""

import importlib.util
from pathlib import Path

import pytest
from pydantic import ValidationError

from app.services.planes_catalogo import (
    CLAVES_FUNCIONES,
    CLAVES_LIMITES,
    PLANES_BASE,
    validar_limites,
    validar_limites_personalizados,
)

MIGRACION = Path(__file__).parents[2] / "alembic" / "versions" / "b7d3e9f1a2c4_saas_planes_suscripciones.py"


def _planes_de_la_migracion():
    spec = importlib.util.spec_from_file_location("migracion_saas", MIGRACION)
    modulo = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(modulo)
    return modulo.PLANES


def test_la_migracion_siembra_el_mismo_catalogo():
    assert _planes_de_la_migracion() == PLANES_BASE


@pytest.mark.parametrize("plan", PLANES_BASE, ids=lambda p: p["clave"])
def test_cada_plan_trae_todas_las_claves_validas(plan):
    assert set(validar_limites(plan["limites"])) == set(CLAVES_LIMITES)


def test_precios_y_reglas_del_producto():
    por_clave = {p["clave"]: p for p in PLANES_BASE}
    assert por_clave["inicial"]["precios"][:2] == (129000, 1290000)
    assert por_clave["profesional"]["precios"][:2] == (299000, 2990000)
    assert por_clave["empresarial"]["precios"][:2] == (699000, 6990000)
    for p in PLANES_BASE:
        mensual, anual = p["precios"][:2]
        assert anual == mensual * 10  # anual = 10 meses
        assert p["limites"]["exportar_datos"] is True
        if p["clave"] != "fundador":
            assert p["limites"]["modulo_iot"] is False
    assert not por_clave["prueba"]["visible"] and not por_clave["fundador"]["visible"]
    assert "modulo_vuelos" in CLAVES_FUNCIONES and "max_productos" not in CLAVES_FUNCIONES


@pytest.mark.parametrize(
    "cambio",
    [
        {"max_productos": "30"},
        {"max_productos": -1},
        {"modulo_vuelos": "si"},
        {"modulo_vuelos": 1},
        {"exportar_datos": False},
        {"soporte": "telefono"},
        {"clave_inventada": True},
    ],
)
def test_limites_invalidos_se_rechazan(cambio):
    with pytest.raises(ValidationError):
        validar_limites({**PLANES_BASE[1]["limites"], **cambio})


def test_falta_una_clave():
    limites = dict(PLANES_BASE[1]["limites"])
    limites.pop("max_paginas")
    with pytest.raises(ValidationError):
        validar_limites(limites)


def test_personalizados_parciales():
    assert validar_limites_personalizados(None) is None
    assert validar_limites_personalizados({"max_productos": None, "precio_especial_mensual_cop": 1000}) == {
        "max_productos": None,
        "precio_especial_mensual_cop": 1000,
    }
    with pytest.raises(ValidationError):
        validar_limites_personalizados({"max_productos": True})
