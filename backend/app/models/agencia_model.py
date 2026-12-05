"""Multi-agencia (fase 2 del SaaS, ver docs/MULTI-AGENCIA.md).

- `Agencia`: cada agencia de viajes que usa la plataforma. La agencia 1
  ("Alik Tours", slug "aliktours") la crea la migración con todos los datos
  que ya existían.
- `DeAgencia`: mezcla (mixin) para las tablas cuyos datos pertenecen a UNA
  agencia. Agrega `id_agencia` (FK a agencias, obligatoria) y hace que el
  filtro central de app/core/agencia.py restrinja automáticamente cada
  consulta a la agencia de la petición.
- `DeAgenciaOCompartido`: igual, pero `id_agencia` puede ser NULL para filas
  compartidas por todas las agencias (los roles del sistema: admin,
  cliente, empleado...). Cada agencia ve las compartidas y las suyas.
"""

from sqlalchemy import TIMESTAMP, CheckConstraint, Column, ForeignKey, Integer, String, func
from sqlalchemy.orm import declared_attr

from app.core.database import Base

ESTADOS_AGENCIA = ("activa", "suspendida")
AGENCIA_POR_DEFECTO = 1
# Roles que trae el producto: compartidos por todas las agencias (id_agencia
# NULL en roles). Cada agencia decide sus permisos (roles_permisos).
ROLES_DEL_SISTEMA = ("admin", "empleado", "cliente")
# Roles de empleado de versiones anteriores: la migración d4e5f6a7b8c1 pasó a
# sus usuarios al rol "empleado" y los borró.
ROLES_ANTERIORES = ("supervisor", "gerente", "agente_ventas", "soporte", "guia_turistico", "auditor", "marketing")
ROL_PLATAFORMA = "superadmin"


class Agencia(Base):
    __tablename__ = "agencias"
    __table_args__ = (CheckConstraint("estado IN ('activa', 'suspendida')", name="ck_agencias_estado"),)

    id_agencia = Column(Integer, primary_key=True, index=True)
    slug = Column(String(40), nullable=False, unique=True, index=True)
    nombre = Column(String(120), nullable=False)
    estado = Column(String(12), nullable=False, default="activa", server_default="activa")
    # Dominio propio de la agencia (ej. "reservas.miagencia.com"). Único
    # cuando existe; NULL si la agencia solo usa el subdominio o la cabecera.
    dominio_personalizado = Column(String(253), nullable=True, unique=True)
    # Clave del plan vigente (copia de suscripciones.id_plan -> planes.clave,
    # la mantiene app/services/suscripciones.py). La fuente de verdad es la
    # suscripción; esta columna queda por compatibilidad y para listar rápido.
    plan = Column(String(40), nullable=False, default="fundador", server_default="fundador")
    nombre_contacto = Column(String(120), nullable=True)
    email_contacto = Column(String(150), nullable=True)
    telefono_contacto = Column(String(30), nullable=True)
    pais = Column(String(60), nullable=True)
    motivo_suspension = Column(String(300), nullable=True)
    ciudad = Column(String(80), nullable=True)
    # Evidencia de aceptación en el alta pública (versión, fecha e IP):
    # términos del servicio SaaS y acuerdo de tratamiento de datos.
    terminos_version = Column(String(20), nullable=True)
    tratamiento_datos_version = Column(String(20), nullable=True)
    terminos_aceptados_en = Column(TIMESTAMP, nullable=True)
    terminos_ip = Column(String(64), nullable=True)
    creada_en = Column(TIMESTAMP, server_default=func.now())
    actualizada_en = Column(TIMESTAMP, server_default=func.now(), onupdate=func.now())


class DeAgencia:
    """Mixin: la fila pertenece a una agencia (obligatorio)."""

    # Sin agencia en el contexto (pruebas, scripts, procesos sin petición),
    # las filas nuevas quedan en la agencia por defecto.
    __agencia_por_defecto__ = True

    @declared_attr
    def id_agencia(cls):  # noqa: N805 - firma de declared_attr
        return Column(
            Integer,
            ForeignKey("agencias.id_agencia", ondelete="RESTRICT"),
            nullable=False,
            index=True,
        )


class DeAgenciaOCompartido:
    """Mixin: la fila es de una agencia o, con `id_agencia` NULL, compartida
    por todas (solo lectura para las agencias)."""

    # Sin agencia en el contexto la fila nueva queda compartida (NULL).
    __agencia_por_defecto__ = False

    @declared_attr
    def id_agencia(cls):  # noqa: N805 - firma de declared_attr
        return Column(
            Integer,
            ForeignKey("agencias.id_agencia", ondelete="RESTRICT"),
            nullable=True,
            index=True,
        )
