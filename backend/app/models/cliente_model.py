from sqlalchemy import ARRAY, TIMESTAMP, Boolean, Column, Date, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.core.database import Base
from app.models.agencia_model import DeAgencia


class Cliente(DeAgencia, Base):
    __tablename__ = "clientes"
    # Cédula y correo únicos dentro de cada agencia.
    __table_args__ = (
        UniqueConstraint("id_agencia", "cedula", name="uq_clientes_agencia_cedula"),
        UniqueConstraint("id_agencia", "correo", name="uq_clientes_agencia_correo"),
    )

    id_cliente = Column(Integer, primary_key=True, index=True)
    nombre = Column(String(100), nullable=False)
    apellido = Column(String(100), nullable=False)
    cedula = Column(String(20), nullable=False)
    correo = Column(String(100))
    celular = Column(String(20))
    direccion = Column(String(255))
    # Formato colombiano real de dirección ("Calle 45 #12-34", validado en
    # el frontend, ver RegisterModal.tsx) más los datos que ese formato NO
    # incluye por sí solo: barrio/localidad y departamento. Antes solo
    # existían ciudad/país, así que una misma "Bogotá" no distinguía entre
    # barrios ni permitía filtrar/mostrar el departamento real.
    barrio = Column(String(100))
    departamento = Column(String(100))
    codigo_postal = Column(String(10))
    ciudad = Column(String(100))
    pais = Column(String(100))
    fecha_nacimiento = Column(Date)
    fecha_registro = Column(TIMESTAMP, server_default=func.now())

    reservas = relationship("Reserva", back_populates="cliente")
    usuario = relationship("Usuario", back_populates="cliente", uselist=False, foreign_keys="Usuario.id_cliente")
    preferencias = relationship("PreferenciaCliente", back_populates="cliente", uselist=False)

    @property
    def foto_perfil(self):
        """Foto de perfil real del cliente, tomada de su cuenta de Usuario
        vinculada (Usuario.foto_perfil, subida vía POST /api/usuarios/me/foto).
        No todos los clientes tienen cuenta de usuario (algunos los crea un
        asesor a mano) ni foto subida, así que puede ser None — nunca se
        inventa un avatar acá, el frontend decide el respaldo (iniciales)."""
        return self.usuario.foto_perfil if self.usuario else None


class Empleado(DeAgencia, Base):
    __tablename__ = "empleados"
    __table_args__ = (
        UniqueConstraint("id_agencia", "cedula", name="uq_empleados_agencia_cedula"),
        UniqueConstraint("id_agencia", "correo_electronico", name="uq_empleados_agencia_correo"),
    )

    id_empleado = Column(Integer, primary_key=True, index=True)
    nombre = Column(String(100), nullable=False)
    apellido = Column(String(100), nullable=False)
    cedula = Column(String(20), nullable=False)
    correo_electronico = Column(String(100))
    celular = Column(String(20))
    direccion = Column(String(255))
    ciudad = Column(String(100))
    pais = Column(String(100))
    fecha_nacimiento = Column(Date)
    fecha_contratacion = Column(Date)
    activo = Column(Boolean, default=True)

    reservas = relationship("Reserva", back_populates="empleado")
    usuario = relationship("Usuario", back_populates="empleado", uselist=False, foreign_keys="Usuario.id_empleado")
    historial_reservas = relationship("HistorialReserva", back_populates="empleado_responsable")

    @property
    def foto_perfil(self):
        """Mismo criterio que Cliente.foto_perfil, vía la cuenta de Usuario
        del empleado (asesor) — usado en el panel de admin para mostrar la
        foto real del asesor en Reservas/Cancelaciones en vez de un ícono
        genérico, cuando la tiene subida."""
        return self.usuario.foto_perfil if self.usuario else None


class PreferenciaCliente(DeAgencia, Base):
    __tablename__ = "preferencias_cliente"

    id_preferencia = Column(Integer, primary_key=True, index=True)
    id_cliente = Column(Integer, ForeignKey("clientes.id_cliente"), unique=True, nullable=False)
    intereses = Column(ARRAY(String))
    compania = Column(String(20))
    presupuesto = Column(String(20))
    clima = Column(String(20))
    ritmo = Column(String(20))
    transporte = Column(String(20))
    fecha_creacion = Column(TIMESTAMP, server_default=func.now())
    fecha_actualizacion = Column(TIMESTAMP, server_default=func.now(), onupdate=func.now())

    cliente = relationship("Cliente", back_populates="preferencias")
