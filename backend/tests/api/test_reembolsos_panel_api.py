"""Reembolso manual (total o parcial) desde el panel de Pagos.

POST /api/pagos/{id}/reembolsos registra el reembolso con el servicio de
ciclo_pago; pago_reversado (nota crédito en facturación) solo se emite
cuando el pago queda devuelto por completo.
"""

import pytest

from app.models.pago_pasarela_model import Reembolso
from app.models.reserva_model import Pago
from tests.api.test_pagos_pasarela_api import _metodo, escenario, oyentes  # noqa: F401 -- fixtures


@pytest.fixture
def pagado(db, escenario):  # noqa: F811
    metodo = _metodo(db, "efectivo")
    pago = Pago(
        id_reserva=escenario["reserva"].id_reserva, id_metodo_pago=metodo.id_metodo, monto=100000, estado="pagado"
    )
    db.add(pago)
    db.commit()
    return pago


def _reembolsar(client, escenario, pago, **datos):  # noqa: F811
    cuerpo = {"motivo": "El cliente desistió del viaje", **datos}
    return client.post(f"/api/pagos/{pago.id_pago}/reembolsos", json=cuerpo, headers=escenario["h_admin"])


def test_reembolso_total_emite_el_reverso(client, db, escenario, pagado, oyentes):  # noqa: F811
    r = _reembolsar(client, escenario, pagado)
    assert r.status_code == 201, r.text
    assert r.json()["monto"] == 100000
    assert r.json()["estado"] == "pendiente"
    assert "total" in r.json()["motivo"]
    assert [p for p, _ in oyentes[1]] == [pagado.id_pago]
    resumen = client.get(f"/api/pagos/{pagado.id_pago}/reembolsos", headers=escenario["h_admin"]).json()
    assert resumen["reembolsado"] == 100000
    assert resumen["disponible"] == 0
    assert len(resumen["reembolsos"]) == 1


def test_parcial_no_emite_y_al_completar_si(client, db, escenario, pagado, oyentes):  # noqa: F811
    r = _reembolsar(client, escenario, pagado, monto=30000)
    assert r.status_code == 201, r.text
    assert "parcial" in r.json()["motivo"]
    assert oyentes[1] == []
    resumen = client.get(f"/api/pagos/{pagado.id_pago}/reembolsos", headers=escenario["h_admin"]).json()
    assert resumen["disponible"] == 70000

    # Sin monto = lo que queda
    r2 = _reembolsar(client, escenario, pagado)
    assert r2.status_code == 201
    assert r2.json()["monto"] == 70000
    assert len(oyentes[1]) == 1
    assert db.query(Reembolso).filter(Reembolso.id_pago == pagado.id_pago).count() == 2

    # Ya no queda nada
    assert _reembolsar(client, escenario, pagado, monto=1).status_code == 409


def test_monto_mayor_al_disponible(client, escenario, pagado, oyentes):  # noqa: F811
    r = _reembolsar(client, escenario, pagado, monto=100001)
    assert r.status_code == 422
    assert "supera" in r.json()["detail"]
    assert oyentes[1] == []


def test_validaciones_del_cuerpo(client, escenario, pagado):  # noqa: F811
    assert _reembolsar(client, escenario, pagado, monto=0).status_code == 422
    assert _reembolsar(client, escenario, pagado, monto=-5).status_code == 422
    assert _reembolsar(client, escenario, pagado, motivo="no").status_code == 422


def test_solo_pagos_aprobados(client, db, escenario):  # noqa: F811
    metodo = _metodo(db, "efectivo")
    pago = Pago(
        id_reserva=escenario["reserva"].id_reserva, id_metodo_pago=metodo.id_metodo, monto=5000, estado="pendiente"
    )
    db.add(pago)
    db.commit()
    r = _reembolsar(client, escenario, pago)
    assert r.status_code == 409
    resumen = client.get(f"/api/pagos/{pago.id_pago}/reembolsos", headers=escenario["h_admin"]).json()
    assert resumen["disponible"] == 0


def test_pago_inexistente(client, escenario):  # noqa: F811
    h = escenario["h_admin"]
    assert client.post("/api/pagos/999/reembolsos", json={"motivo": "Motivo largo"}, headers=h).status_code == 404
    assert client.get("/api/pagos/999/reembolsos", headers=h).status_code == 404


def test_solo_admin(client, crear_usuario, escenario, pagado):  # noqa: F811
    _, h_empleado = crear_usuario(roles=("empleado",), con_cliente=False)
    url = f"/api/pagos/{pagado.id_pago}/reembolsos"
    cuerpo = {"motivo": "El cliente desistió"}
    assert client.post(url, json=cuerpo, headers=escenario["h"]).status_code == 403
    assert client.post(url, json=cuerpo, headers=h_empleado).status_code == 403
    assert client.get(url, headers=h_empleado).status_code == 403


def test_reembolso_registrado_se_ejecuta_con_referencia(client, escenario, pagado):  # noqa: F811
    creado = _reembolsar(client, escenario, pagado, monto=10000).json()
    r = client.post(
        f"/api/reembolsos/{creado['id_reembolso']}/ejecutar", json={"referencia": "TRF-9"}, headers=escenario["h_admin"]
    )
    assert r.status_code == 200
    assert r.json()["estado"] == "completado"
