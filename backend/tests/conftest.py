"""
Fixtures compartidas por toda la suite de tests del backend.

Motor SQLite en memoria + fixture `db` por test, extraído de la
duplicación exacta que tenían test_delete_exceptions.py,
test_destino_servicio_delete.py, test_reservas_pagos.py y
test_verificacion_email.py antes de esta reorganización -- cada uno
definía su propio engine, su propio parche ARRAY->JSON y su propia
fixture `db`, palabra por palabra iguales. Con esto centralizado acá,
cada archivo de test solo necesita importar los modelos/repositorios/
rutas que usa de verdad en sus casos, no copiar 15 líneas de setup.

`from app.models import *` importa (y por lo tanto registra en el mapper
de SQLAlchemy) TODOS los modelos de la app antes de armar las tablas --
sin esto, configurar cualquier mapper revienta con "failed to locate a
name" apenas se toca una relationship() que apunte a una clase que ningún
test individual haya importado (mismo import que usa
app/core/database.py para construir su propio Base.metadata).
"""

import os

import pytest
import sqlalchemy as sa
from fastapi.testclient import TestClient
from sqlalchemy import ARRAY, create_engine, text
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base, get_db
from app.core.security import create_access_token
from app.models import *  # noqa: F401, F403
from app.models.agencia_model import Agencia
from app.models.auth_model import Rol, UsuarioRol
from app.models.cliente_model import Cliente
from app.models.user_model import Usuario
from tests.fakes import RedisEnMemoria, ServidorSMTPFalso

# Pagos simulados con confirmación instantánea (tarjeta/PayPal de prueba se
# aprueban al momento): muchas pruebas del flujo de pago dependen de eso.
# Las pruebas del valor por defecto (todo queda 'procesando' hasta que el
# equipo confirma) quitan la variable con monkeypatch.delenv. Y el ciclo de
# vencimiento en segundo plano nunca corre en las pruebas (usaría la BD real).
os.environ["PAGOS_SIMULADOS"] = "true"
os.environ["VENCER_RESERVAS_EN_SEGUNDO_PLANO"] = "false"
os.environ["SUSCRIPCIONES_EN_SEGUNDO_PLANO"] = "false"
for _llave in ("STRIPE_BILLING_SECRET_KEY", "STRIPE_BILLING_WEBHOOK_SECRET"):
    os.environ.pop(_llave, None)
# Settings ya se cargó al importar app.core.database: se apaga directo.
from app.core.config import settings as _settings  # noqa: E402

_settings.SUSCRIPCIONES_EN_SEGUNDO_PLANO = False
_settings.STRIPE_BILLING_SECRET_KEY = ""
_settings.STRIPE_BILLING_WEBHOOK_SECRET = ""
os.environ.pop("PASARELA_PAGOS", None)
for _llave in ("STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PUBLISHABLE_KEY"):
    os.environ.pop(_llave, None)

SQLALCHEMY_DATABASE_URL = "sqlite:///:memory:"
# StaticPool (semana 4 del bootcamp): TestClient ejecuta las rutas síncronas
# en OTRO hilo. Con el pool por defecto de SQLite en memoria, cada hilo
# abría su propia conexión, es decir, una BD vacía distinta: la ruta no veía
# lo que el test acababa de insertar. Con StaticPool todos comparten una.
engine = create_engine(
    SQLALCHEMY_DATABASE_URL,
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


# translate() de PostgreSQL (búsqueda sin tildes de /vuelos/buscar): SQLite
# no la trae, se registra una equivalente en cada conexión de prueba.
@sa.event.listens_for(engine, "connect")
def _registrar_translate(dbapi_conn, _registro):
    def _translate(texto, desde, hacia):
        if texto is None:
            return None
        return texto.translate(str.maketrans(desde, hacia))

    dbapi_conn.create_function("translate", 3, _translate)


# SQLite no soporta ARRAY (usado en preferencias_cliente.intereses --
# ARRAY(String) genérico de sqlalchemy, no el de postgresql.dialects). Se
# cambia a JSON solo para este motor de pruebas en memoria.
for table in Base.metadata.tables.values():
    for column in table.columns:
        if isinstance(column.type, ARRAY):
            column.type = sa.JSON()

Base.metadata.create_all(bind=engine)


@pytest.fixture
def db():
    """Base de datos SQLite en memoria fresca para cada test."""
    Base.metadata.create_all(bind=engine)
    session = TestingSessionLocal()
    # Multi-agencia: la agencia 1 existe siempre (en producción la crea la
    # migración f4a7c2d9e1b3). Las pruebas de aislamiento crean más.
    session.add(Agencia(id_agencia=1, slug="aliktours", nombre="Alik Tours"))
    # SaaS: los planes y la configuración de la plataforma los siembra la
    # migración b7d3e9f1a2c4 en producción. La agencia 1 no lleva
    # suscripción aquí (sin suscripción = sin límites, igual que fundador).
    from app.services.planes_catalogo import sembrar_planes

    sembrar_planes(session)
    session.commit()
    yield session
    session.rollback()
    # Hallazgo de la semana 1 (bootcamp): un test de test_mensajes_chat.py
    # activa "PRAGMA foreign_keys=ON" para probar un ON DELETE CASCADE, y
    # como el motor en memoria reutiliza LA MISMA conexión en toda la
    # suite, el PRAGMA quedaba prendido para los tests siguientes:
    # test_reservas_pagos.py fallaba (15 tests) al correr la suite
    # completa, pero pasaba en verde corriendo ese archivo solo. Cada test
    # debe dejar la BD como la encontró (FIRST: Independent).
    session.execute(text("PRAGMA foreign_keys=OFF"))
    session.close()
    Base.metadata.drop_all(bind=engine)


# ─── Pruebas de API (semana 4) ────────────────────────────────────────────
# El API real (app.main.app) con la BD aislada: la dependencia get_db se
# reemplaza por la sesión SQLite en memoria del test. Ningún test de API
# toca PostgreSQL ni necesita datos previos.


@pytest.fixture
def client(db):
    from app.main import app

    def _get_db_de_prueba():
        yield db

    app.dependency_overrides[get_db] = _get_db_de_prueba
    # raise_server_exceptions=False: un error no controlado llega como la
    # respuesta 500 que vería el frontend, no como excepción del test.
    with TestClient(app, raise_server_exceptions=False) as c:
        yield c
    app.dependency_overrides.clear()


@pytest.fixture(autouse=True)
def redis_falso(monkeypatch):
    """Cada test usa un Redis en memoria vacío (ver tests/fakes.py), nunca
    el Redis real del CI o de docker compose. Se reemplaza en los
    módulos que guardan su propia referencia a redis_client."""
    falso = RedisEnMemoria()
    monkeypatch.setattr("app.core.cache.redis_client", falso)
    # El caché local (L1, ver app/core/cache.py) vive en memoria del proceso:
    # se vacía en cada test para que nada se cuele de un test a otro.
    from app.core import cache

    cache.limpiar_cache_local()
    cache.reiniciar_estado_redis()
    from app.middlewares import security_middleware

    security_middleware._contadores_locales.clear()
    monkeypatch.setattr("app.middlewares.security_middleware.redis_client", falso)
    return falso


@pytest.fixture(autouse=True)
def buzon(monkeypatch):
    """Lista de correos "enviados" en el test (objetos email.message). El
    SMTP real se reemplaza siempre por ServidorSMTPFalso (tests/fakes.py)."""
    from app.core import mail
    from app.core.config import settings

    enviados = []
    falso = ServidorSMTPFalso(enviados)
    monkeypatch.setattr(mail.smtplib, "SMTP", falso)
    monkeypatch.setattr(mail.smtplib, "SMTP_SSL", falso)
    monkeypatch.setattr(settings, "BREVO_API_KEY", None, raising=False)
    return enviados


@pytest.fixture
def crear_usuario(db):
    """Crea un usuario (opcionalmente con su perfil de cliente) y devuelve
    (usuario, headers) con un JWT válido con los roles pedidos."""
    contador = {"n": 0}

    def _crear(roles=("cliente",), con_cliente=True, activo=True):
        contador["n"] += 1
        n = contador["n"]
        cliente = None
        if con_cliente:
            cliente = Cliente(
                nombre="Cliente", apellido=f"Prueba{n}", cedula=f"10000000{n:02d}", correo=f"c{n}@test.com"
            )
            db.add(cliente)
            db.commit()
        usuario = Usuario(
            username=f"usuario{n}",
            correo_electronico=f"usuario{n}@test.com",
            password_hash="no-se-usa-en-estos-tests",
            id_cliente=cliente.id_cliente if cliente else None,
            activo=activo,
            verificado=True,
        )
        db.add(usuario)
        db.commit()
        db.refresh(usuario)
        # Los roles quedan también en la BD (usuarios_roles): require_admin y
        # require_empleado los verifican ahí, no solo en el token.
        for nombre_rol in roles:
            rol = db.query(Rol).filter(Rol.nombre_rol == nombre_rol).first()
            if rol is None:
                rol = Rol(nombre_rol=nombre_rol)
                db.add(rol)
                db.flush()
            db.add(UsuarioRol(id_usuario=usuario.id_usuario, id_rol=rol.id_rol))
        db.commit()
        token = create_access_token(data={"sub": str(usuario.id_usuario), "roles": list(roles)})
        return usuario, {"Authorization": f"Bearer {token}"}

    return _crear


@pytest.fixture(autouse=True)
def saas_limpio():
    """Reloj real, sin doble de Stripe Billing y correos de suscripción
    síncronos (para poder revisarlos en `buzon`)."""
    from app.core import reloj
    from app.services import cobro_stripe, correo_suscripcion

    correo_suscripcion.ENVIAR_EN_HILO = False
    yield
    reloj.fijar(None)
    cobro_stripe.usar_proveedor(None)


@pytest.fixture(autouse=True)
def marca_limpia():
    """La identidad recordada por app/services/marca.py es estado del
    proceso: cada test empieza con la de por defecto."""
    from app.services import marca

    marca.olvidar_para_tests()
    yield
    marca.olvidar_para_tests()
