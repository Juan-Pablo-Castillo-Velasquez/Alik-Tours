"""Cuenta de plataforma creada al arrancar desde SUPERADMIN_CORREO/PASSWORD."""

from app.core.config import settings
from app.models.user_model import Usuario
from app.services import superadmin_inicial
from app.services.plataforma_service import _todas


def _fabrica(db):
    class _Sesion:
        def __call__(self):
            return self

        def __getattr__(self, nombre):
            return getattr(db, nombre)

        def close(self):
            pass

    return _Sesion()


def test_sin_config_no_hace_nada(monkeypatch, db):
    monkeypatch.setattr(settings, "SUPERADMIN_CORREO", "")
    monkeypatch.setattr(settings, "SUPERADMIN_PASSWORD", "")
    assert superadmin_inicial.asegurar_superadmin_inicial(_fabrica(db)) == "sin_config"


def test_crea_una_vez_y_no_sobrescribe(monkeypatch, db):
    monkeypatch.setattr(settings, "SUPERADMIN_CORREO", "Plataforma@Ejemplo.com")
    monkeypatch.setattr(settings, "SUPERADMIN_PASSWORD", "Plataforma2026!x")
    fabrica = _fabrica(db)
    assert superadmin_inicial.asegurar_superadmin_inicial(fabrica) == "creado"
    usuario = _todas(db, Usuario).filter_by(correo_electronico="plataforma@ejemplo.com").one()
    hash_original = usuario.password_hash
    assert usuario.id_agencia is None and usuario.verificado
    monkeypatch.setattr(settings, "SUPERADMIN_PASSWORD", "OtraClave2026!y")
    assert superadmin_inicial.asegurar_superadmin_inicial(fabrica) == "ya_existe"
    db.refresh(usuario)
    assert usuario.password_hash == hash_original


def test_password_debil_no_crea(monkeypatch, db):
    monkeypatch.setattr(settings, "SUPERADMIN_CORREO", "debil@ejemplo.com")
    monkeypatch.setattr(settings, "SUPERADMIN_PASSWORD", "123")
    assert superadmin_inicial.asegurar_superadmin_inicial(_fabrica(db)) == "password_invalida"
