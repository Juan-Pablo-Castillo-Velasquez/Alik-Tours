# Importar todos los modelos aquí para asegurar que SQLAlchemy los registre
from app.models.agencia_model import Agencia
from app.models.auth_model import Permiso, RecuperacionPassword, Rol, RolPermiso, SesionUsuario, UsuarioRol
from app.models.banner_model import Banner
from app.models.cliente_model import Cliente, Empleado, PreferenciaCliente
from app.models.comunidad_model import ComentarioComunidad, ImagenPublicacion, PublicacionComunidad, VideoAgencia
from app.models.configuracion_model import ConfiguracionSistema
from app.models.empresa_model import SolicitudCorporativa
from app.models.facturacion_model import ConfigFacturacion, FacturaElectronica
from app.models.favorito_model import Favorito
from app.models.hotel_model import (
    Caracteristica,
    Habitacion,
    Hotel,
    HotelCaracteristica,
    ImagenHabitacion,
    ImagenHotel,
    TipoHabitacion,
)
from app.models.iot_model import DispositivoIoT, LecturaIoT
from app.models.mensaje_chat_model import MensajeChat
from app.models.metodo_pago_guardado_model import MetodoPagoGuardado
from app.models.notificacion_model import Notificacion
from app.models.pago_pasarela_model import EventoPasarela, Reembolso
from app.models.pqr_model import Pqr, PqrActuacion
from app.models.resena_model import Resena
from app.models.reserva_model import (
    HistorialReserva,
    ImagenPaquete,
    ItinerarioDia,
    MetodoPago,
    Pago,
    Paquete,
    PaqueteHotel,
    PaqueteInclusion,
    PaqueteServicio,
    Reserva,
    ReservaConcepto,
    ReservaHabitacion,
    ReservaServicio,
    SalidaPaquete,
    ViajeroReserva,
)
from app.models.servicio_model import CategoriaServicio, Destino, Proveedor, Servicio, ServicioProveedor
from app.models.sitio_model import Medio, Pagina, PaginaRedireccion, PaginaVersion, Seccion, SitioConfig, SitioMenu
from app.models.suscripcion_model import (
    AuditoriaPlataforma,
    ConfiguracionPlataforma,
    EventoStripeBilling,
    PagoSuscripcion,
    Plan,
    SesionSoporte,
    Suscripcion,
)
from app.models.tema_model import Tema
from app.models.user_model import Usuario
from app.models.vuelo_model import OfertaVuelo, PaqueteVuelo

# Semana 7 del bootcamp: faltaban aquí 9 modelos (banners, configuración,
# solicitudes corporativas, métodos de pago guardados, notificaciones,
# temas, permisos). Sin importarlos, Base.metadata no tenía sus tablas
# hasta que alguna ruta los importaba: la suite de pruebas las creaba o no
# según el ORDEN de los tests, y el autogenerate de Alembic no las veía.
__all__ = [
    "Agencia",
    "EventoPasarela",
    "Reembolso",
    "DispositivoIoT",
    "LecturaIoT",
    "Permiso",
    "RolPermiso",
    "Banner",
    "ConfiguracionSistema",
    "SolicitudCorporativa",
    "ConfigFacturacion",
    "FacturaElectronica",
    "MetodoPagoGuardado",
    "Notificacion",
    "Tema",
    "SitioConfig",
    "Pagina",
    "Seccion",
    "PaginaVersion",
    "PaginaRedireccion",
    "SitioMenu",
    "Medio",
    "Usuario",
    "Cliente",
    "Empleado",
    "PreferenciaCliente",
    "Hotel",
    "Habitacion",
    "Caracteristica",
    "HotelCaracteristica",
    "TipoHabitacion",
    "Resena",
    "Servicio",
    "Destino",
    "CategoriaServicio",
    "Proveedor",
    "ServicioProveedor",
    "Reserva",
    "Paquete",
    "Pago",
    "MetodoPago",
    "HistorialReserva",
    "ReservaHabitacion",
    "ReservaServicio",
    "PaqueteServicio",
    "PaqueteHotel",
    "Rol",
    "UsuarioRol",
    "SesionUsuario",
    "RecuperacionPassword",
    "Favorito",
    "MensajeChat",
    "ImagenHotel",
    "ImagenHabitacion",
    "ImagenPaquete",
    "PublicacionComunidad",
    "ImagenPublicacion",
    "ComentarioComunidad",
    "VideoAgencia",
    "OfertaVuelo",
    "PaqueteVuelo",
    "ItinerarioDia",
    "PaqueteInclusion",
    "SalidaPaquete",
    "ReservaConcepto",
    "ViajeroReserva",
    "Pqr",
    "PqrActuacion",
    "Plan",
    "Suscripcion",
    "PagoSuscripcion",
    "EventoStripeBilling",
    "AuditoriaPlataforma",
    "SesionSoporte",
    "ConfiguracionPlataforma",
]
