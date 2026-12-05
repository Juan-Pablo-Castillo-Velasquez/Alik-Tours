"""El superadmin no tiene rol dentro de una agencia salvo en modo soporte."""

from app.core.security import roles_en_agencia


def test_superadmin_sin_soporte_no_es_admin_de_agencia():
    assert roles_en_agencia(["superadmin"], {"sub": "1"}) == set()


def test_superadmin_en_soporte_actua_como_admin():
    assert roles_en_agencia(["superadmin"], {"sub": "1", "soporte": 7}) == {"admin"}


def test_roles_de_agencia_no_cambian():
    assert roles_en_agencia(["admin", "empleado"], {}) == {"admin", "empleado"}
