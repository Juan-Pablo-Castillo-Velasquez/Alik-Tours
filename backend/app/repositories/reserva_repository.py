from datetime import UTC, datetime

from sqlalchemy import and_, func, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.exceptions import (
    CapacidadInsuficienteError,
    HabitacionNoDisponibleError,
    HabitacionNoEncontradaError,
    NotFoundError,
    PaqueteDependencyError,
    PaqueteNoEncontradoError,
    ReservaDependencyError,
    ValidationError,
)
from app.models.hotel_model import Habitacion, Hotel
from app.models.reserva_model import (
    ImagenPaquete,
    MetodoPago,
    Pago,
    Paquete,
    PaqueteHotel,
    PaqueteServicio,
    Reserva,
    ReservaHabitacion,
    ReservaServicio,
)
from app.models.servicio_model import Servicio


class PaqueteRepository:
    @staticmethod
    def get_all(db: Session, skip: int = 0, limit: int = 10, incluir_inactivos: bool = False):
        # El sitio público solo debe ver paquetes activos (comportamiento
        # original, sin cambios) — incluir_inactivos=True es un opt-in nuevo
        # para el panel de admin, que sí necesita ver/gestionar los paquetes
        # desactivados (delete_paquete solo los desactiva, nunca los borra).
        # paquete_hotel -> hotel precargado: PaqueteResponse expone
        # ciudad_destino (propiedad que recorre esos hoteles) y sin esto era
        # una consulta perezosa por paquete del listado (N+1).
        query = db.query(Paquete).options(selectinload(Paquete.paquete_hotel).joinedload(PaqueteHotel.hotel))
        if not incluir_inactivos:
            query = query.filter(Paquete.activo)
        return query.order_by(Paquete.id_paquete).offset(skip).limit(limit).all()

    @staticmethod
    def get_by_id(db: Session, paquete_id: int):
        return db.query(Paquete).filter(Paquete.id_paquete == paquete_id).first()

    @staticmethod
    def get_similares(db: Session, paquete_id: int, limit: int = 6):
        """Paquetes que comparten ciudad de destino con este (misma ciudad
        de algún hotel real vinculado, vía paquete_hotel) para la sección
        "también te puede interesar" -- antes no existía. Nunca una
        recomendación inventada: si el paquete todavía no tiene ningún
        hotel vinculado (y por lo tanto ningún destino real), devuelve
        vacío en vez de sugerir paquetes al azar."""
        paquete = (
            db.query(Paquete)
            .options(selectinload(Paquete.paquete_hotel).joinedload(PaqueteHotel.hotel))
            .filter(Paquete.id_paquete == paquete_id)
            .first()
        )
        if not paquete:
            return []
        ciudades = {ph.hotel.ciudad for ph in paquete.paquete_hotel if ph.hotel and ph.hotel.ciudad}
        if not ciudades:
            return []
        return (
            db.query(Paquete)
            .join(PaqueteHotel, PaqueteHotel.id_paquete == Paquete.id_paquete)
            .join(Hotel, Hotel.id_hotel == PaqueteHotel.id_hotel)
            .filter(Paquete.activo, Paquete.id_paquete != paquete_id, Hotel.ciudad.in_(ciudades))
            .distinct()
            .order_by(Paquete.id_paquete)
            .limit(limit)
            .all()
        )

    @staticmethod
    def set_imagen_portada(db: Session, paquete_id: int, url: str):
        """Sube/reemplaza la portada del paquete (Paquete.imagen_url) --
        mismo patrón que HotelRepository.update, pero un método propio
        porque esto viaja aparte del PaqueteUpdate normal (el upload es
        multipart, ver POST /paquetes/{id}/imagen en reserva_route.py)."""
        paquete = db.query(Paquete).filter(Paquete.id_paquete == paquete_id).first()
        if paquete:
            paquete.imagen_url = url
            db.commit()
            db.refresh(paquete)
        return paquete

    @staticmethod
    def add_imagen_galeria(db: Session, paquete_id: int, url: str) -> ImagenPaquete:
        siguiente_orden = (
            db.query(func.max(ImagenPaquete.orden)).filter(ImagenPaquete.id_paquete == paquete_id).scalar() or 0
        ) + 1
        imagen = ImagenPaquete(id_paquete=paquete_id, url=url, orden=siguiente_orden)
        db.add(imagen)
        db.commit()
        db.refresh(imagen)
        return imagen

    @staticmethod
    def get_imagen_galeria(db: Session, paquete_id: int, id_imagen: int):
        """Busca por (id_imagen, id_paquete) juntos -- mismo criterio de
        aislamiento que HotelRepository.get_imagen_galeria."""
        return (
            db.query(ImagenPaquete)
            .filter(ImagenPaquete.id_imagen == id_imagen, ImagenPaquete.id_paquete == paquete_id)
            .first()
        )

    @staticmethod
    def delete_imagen_galeria(db: Session, imagen: ImagenPaquete) -> None:
        db.delete(imagen)
        db.commit()

    LISTAS = ("itinerario", "inclusiones", "salidas", "vuelos")
    NO_NULOS = frozenset(
        {"nombre_paquete", "precio_base", "activo", "modalidad_alojamiento", "modalidad_vuelo", "unidad_precio"}
    )

    @staticmethod
    def _sync_ficha(db: Session, paquete: Paquete, listas: dict) -> None:
        """Itinerario, qué incluye/no incluye, salidas y vuelos asociados.
        Una clave ausente no toca lo guardado; una lista vacía lo quita."""
        from app.models.reserva_model import ItinerarioDia, PaqueteInclusion, SalidaPaquete
        from app.models.vuelo_model import OfertaVuelo, PaqueteVuelo
        from app.services.cotizacion_service import cupos_usados_salida

        pid = paquete.id_paquete
        if listas.get("itinerario") is not None:
            db.query(ItinerarioDia).filter(ItinerarioDia.id_paquete == pid).delete()
            for d in sorted(listas["itinerario"], key=lambda x: x["dia"]):
                db.add(ItinerarioDia(id_paquete=pid, **d))
        if listas.get("inclusiones") is not None:
            db.query(PaqueteInclusion).filter(PaqueteInclusion.id_paquete == pid).delete()
            for orden, inc in enumerate(listas["inclusiones"]):
                db.add(PaqueteInclusion(id_paquete=pid, orden=orden, **inc))
        if listas.get("vuelos") is not None:
            ids = list(dict.fromkeys(listas["vuelos"]))
            reales = {r[0] for r in db.query(OfertaVuelo.id_oferta).filter(OfertaVuelo.id_oferta.in_(ids)).all()}
            faltantes = set(ids) - reales
            if faltantes:
                raise NotFoundError(f"Oferta(s) aérea(s) no encontrada(s): {sorted(faltantes)}")
            db.query(PaqueteVuelo).filter(PaqueteVuelo.id_paquete == pid).delete()
            for id_oferta in ids:
                db.add(PaqueteVuelo(id_paquete=pid, id_oferta=id_oferta))
        if listas.get("salidas") is not None:
            existentes = {s.id_salida: s for s in db.query(SalidaPaquete).filter(SalidaPaquete.id_paquete == pid).all()}
            vistos = set()
            for sd in listas["salidas"]:
                id_salida = sd.pop("id_salida", None)
                if id_salida is not None and id_salida in existentes:
                    salida = existentes[id_salida]
                    usados = cupos_usados_salida(db, id_salida)
                    if sd.get("cupos") is not None and sd["cupos"] < usados:
                        raise ValidationError(
                            f"La salida del {salida.fecha_salida} ya tiene {usados} cupo(s) vendidos: "
                            "los cupos no pueden ser menos que eso"
                        )
                    for k, v in sd.items():
                        setattr(salida, k, v)
                    vistos.add(id_salida)
                else:
                    db.add(SalidaPaquete(id_paquete=pid, **sd))
            for id_salida, salida in existentes.items():
                if id_salida in vistos:
                    continue
                tiene_reservas = db.query(Reserva.id_reserva).filter(Reserva.id_salida == id_salida).first()
                if tiene_reservas:
                    salida.estado = "cerrada"  # se conserva: tiene reservas
                else:
                    db.delete(salida)

    @staticmethod
    def _validar_coherencia(paquete: Paquete) -> None:
        """Reglas del modelo comercial (se revisan con todo ya guardado)."""
        if paquete.modalidad_alojamiento == "sin" and paquete.paquete_hotel:
            raise ValidationError(
                "El paquete dice 'sin alojamiento' pero tiene hoteles asociados: quítalos o cambia la modalidad"
            )
        if paquete.modalidad_alojamiento == "opcional" and not paquete.paquete_hotel:
            raise ValidationError("Para ofrecer alojamiento opcional asocia al menos un hotel")
        if paquete.modalidad_vuelo == "sin" and paquete.paquete_vuelos:
            raise ValidationError(
                "El paquete dice 'sin vuelo' pero tiene vuelos asociados: quítalos o cambia la modalidad"
            )
        if paquete.modalidad_vuelo == "opcional" and not paquete.paquete_vuelos:
            raise ValidationError("Para ofrecer el vuelo como opcional asocia al menos una oferta aérea")
        if paquete.modalidad_vuelo == "cotizacion" and paquete.paquete_vuelos:
            raise ValidationError("Un vuelo 'sujeto a cotización' no lleva ofertas aéreas asociadas")
        if paquete.noches is not None and paquete.duracion_dias and paquete.noches > paquete.duracion_dias:
            raise ValidationError("Las noches no pueden ser más que los días del paquete")
        noches = (
            paquete.noches
            if paquete.noches is not None
            else (paquete.duracion_dias - 1 if paquete.duracion_dias else None)
        )
        for s in paquete.salidas:
            if s.fecha_regreso and noches is not None and (s.fecha_regreso - s.fecha_salida).days != noches:
                raise ValidationError(
                    f"La salida del {s.fecha_salida} regresa el {s.fecha_regreso}, pero el paquete es de "
                    f"{noches} noche(s): revisa las fechas"
                )
        if paquete.min_viajeros and paquete.max_viajeros and paquete.max_viajeros < paquete.min_viajeros:
            raise ValidationError("El máximo de viajeros no puede ser menor que el mínimo")

    @staticmethod
    def _sync_hoteles(db: Session, paquete_id: int, hoteles_data: list):
        """Sincroniza paquete_hotel con la lista real recibida — antes esta
        tabla (ya existía en el modelo, la usa GET /paquetes/{id}/detalle)
        no tenía NINGÚN punto de escritura: un paquete nuevo creado desde el
        admin quedaba siempre sin hotel asociado, y nada impedía mezclar un
        paquete de una ciudad con un hotel de otra en Crear Reserva porque
        eran conceptos completamente desconectados. Valida que cada
        id_hotel exista de verdad antes de vincularlo (nunca confiar en el
        ID que manda el frontend sin verificar)."""
        if not hoteles_data:
            db.query(PaqueteHotel).filter(PaqueteHotel.id_paquete == paquete_id).delete()
            return

        ids_pedidos = [h["id_hotel"] for h in hoteles_data]
        hoteles_reales = {row[0] for row in db.query(Hotel.id_hotel).filter(Hotel.id_hotel.in_(ids_pedidos)).all()}
        faltantes = set(ids_pedidos) - hoteles_reales
        if faltantes:
            raise NotFoundError(f"Hotel(es) no encontrado(s): {sorted(faltantes)}")

        existentes = {
            ph.id_hotel: ph for ph in db.query(PaqueteHotel).filter(PaqueteHotel.id_paquete == paquete_id).all()
        }
        ids_nuevos = set(ids_pedidos)
        for id_hotel, ph in existentes.items():
            if id_hotel not in ids_nuevos:
                db.delete(ph)

        for h in hoteles_data:
            id_hotel = h["id_hotel"]
            noches = h.get("noches_incluidas")
            if id_hotel in existentes:
                existentes[id_hotel].noches_incluidas = noches
            else:
                db.add(PaqueteHotel(id_paquete=paquete_id, id_hotel=id_hotel, noches_incluidas=noches))

    @staticmethod
    def _sync_servicios(db: Session, paquete_id: int, servicios_data: list):
        """Igual que _sync_hoteles pero para paquete_servicios ("qué
        incluye" el paquete) — la tabla ya existía y ya la lee GET
        /paquetes/{id}/detalle, pero tampoco tenía ningún punto de
        escritura: un paquete nuevo quedaba siempre sin ningún servicio
        real asociado. Valida cada id_servicio contra la BD antes de
        vincularlo, nunca confiando en lo que manda el frontend."""
        if not servicios_data:
            db.query(PaqueteServicio).filter(PaqueteServicio.id_paquete == paquete_id).delete()
            return

        ids_pedidos = [s["id_servicio"] for s in servicios_data]
        servicios_reales = {
            row[0] for row in db.query(Servicio.id_servicio).filter(Servicio.id_servicio.in_(ids_pedidos)).all()
        }
        faltantes = set(ids_pedidos) - servicios_reales
        if faltantes:
            raise NotFoundError(f"Servicio(s) no encontrado(s): {sorted(faltantes)}")

        existentes = {
            ps.id_servicio: ps
            for ps in db.query(PaqueteServicio).filter(PaqueteServicio.id_paquete == paquete_id).all()
        }
        ids_nuevos = set(ids_pedidos)
        for id_servicio, ps in existentes.items():
            if id_servicio not in ids_nuevos:
                db.delete(ps)

        for s in servicios_data:
            id_servicio = s["id_servicio"]
            dia_actividad = s.get("dia_actividad")
            incluido = s.get("incluido", True)
            if id_servicio in existentes:
                existentes[id_servicio].dia_actividad = dia_actividad
                existentes[id_servicio].incluido = incluido
            else:
                db.add(
                    PaqueteServicio(
                        id_paquete=paquete_id,
                        id_servicio=id_servicio,
                        dia_actividad=dia_actividad,
                        incluido=incluido,
                    )
                )

    @staticmethod
    def create(db: Session, paquete_data: dict):
        # PaqueteCreate.dict() (sin exclude_unset) siempre trae las llaves
        # "hoteles"/"servicios", así que se sacan del dict antes de construir
        # Paquete() (no son columnas reales del modelo) y se sincronizan
        # aparte una vez que el paquete ya tiene id_paquete.
        hoteles_data = paquete_data.pop("hoteles", None) or []
        servicios_data = paquete_data.pop("servicios", None) or []
        listas = {k: paquete_data.pop(k, None) for k in PaqueteRepository.LISTAS}
        # Compatibilidad: si no se dice la modalidad pero vienen hoteles, el
        # alojamiento es incluido (así se mostraban los hoteles hasta hoy).
        if not paquete_data.get("modalidad_alojamiento"):
            paquete_data["modalidad_alojamiento"] = "incluido" if hoteles_data else "sin"
        for campo, defecto in (("modalidad_vuelo", "sin"), ("unidad_precio", "por_persona")):
            if not paquete_data.get(campo):
                paquete_data[campo] = defecto
        paquete = Paquete(**paquete_data)
        db.add(paquete)
        db.flush()
        PaqueteRepository._sync_hoteles(db, paquete.id_paquete, hoteles_data)
        PaqueteRepository._sync_servicios(db, paquete.id_paquete, servicios_data)
        PaqueteRepository._sync_ficha(db, paquete, listas)
        db.flush()
        db.refresh(paquete)
        PaqueteRepository._validar_coherencia(paquete)
        db.commit()
        db.refresh(paquete)
        return paquete

    @staticmethod
    def update(db: Session, paquete_id: int, paquete_data: dict):
        paquete = db.query(Paquete).filter(Paquete.id_paquete == paquete_id).first()
        if paquete:
            # exclude_unset=True: "hoteles"/"servicios" solo aparecen en el
            # dict si el admin realmente los mandó (ver update_paquete en
            # reserva_route.py) — si no vinieron, no se tocan los que ya
            # estaban, igual que "reactivar" solo manda {activo: true} sin
            # tocar el resto de campos.
            tiene_hoteles = "hoteles" in paquete_data
            hoteles_data = paquete_data.pop("hoteles", None) or []
            tiene_servicios = "servicios" in paquete_data
            servicios_data = paquete_data.pop("servicios", None) or []
            listas = {k: paquete_data.pop(k) for k in PaqueteRepository.LISTAS if k in paquete_data}
            for key, value in paquete_data.items():
                # Los campos obligatorios no se pueden vaciar; los de la
                # ficha sí (null = quitar el dato).
                if value is None and key in PaqueteRepository.NO_NULOS:
                    continue
                setattr(paquete, key, value)
            if (
                tiene_hoteles
                and hoteles_data
                and "modalidad_alojamiento" not in paquete_data
                and paquete.modalidad_alojamiento == "sin"
            ):
                paquete.modalidad_alojamiento = "incluido"
            if tiene_hoteles:
                PaqueteRepository._sync_hoteles(db, paquete_id, hoteles_data)
            if tiene_servicios:
                PaqueteRepository._sync_servicios(db, paquete_id, servicios_data)
            PaqueteRepository._sync_ficha(db, paquete, listas)
            db.flush()
            db.expire(paquete)
            PaqueteRepository._validar_coherencia(paquete)
            db.commit()
            db.refresh(paquete)
        return paquete

    @staticmethod
    def delete(db: Session, paquete_id: int):
        paquete = db.query(Paquete).filter(Paquete.id_paquete == paquete_id).first()
        if not paquete:
            raise NotFoundError(f"Paquete con ID {paquete_id} no encontrado")

        # Verificar si hay reservas usando este paquete
        reservas_count = db.query(func.count(Reserva.id_reserva)).filter(Reserva.id_paquete == paquete_id).scalar() or 0

        if reservas_count > 0:
            raise PaqueteDependencyError(paquete_id, reservas_count)

        paquete.activo = False
        db.commit()
        db.refresh(paquete)
        return paquete


class ReservaRepository:
    # Relaciones que serializa ReservaResponse (precio, destino, hotel,
    # pagos, última actualización...) precargadas para no hacer N+1.
    @staticmethod
    def _opciones_listado():
        return (
            joinedload(Reserva.paquete).joinedload(Paquete.paquete_hotel).joinedload(PaqueteHotel.hotel),
            selectinload(Reserva.reserva_habitaciones)
            .joinedload(ReservaHabitacion.habitacion)
            .joinedload(Habitacion.hotel),
            selectinload(Reserva.reserva_servicios),
            selectinload(Reserva.historial_reservas),
            selectinload(Reserva.conceptos),
            selectinload(Reserva.pagos).joinedload(Pago.metodo_pago),
            joinedload(Reserva.oferta_vuelo),
            joinedload(Reserva.cliente),
        )

    ORDENES_BUSQUEDA = {
        "id": Reserva.id_reserva,
        "fechas": Reserva.fecha_inicio,
        "creada": Reserva.fecha_reserva,
    }

    @staticmethod
    def _consulta_busqueda(
        db: Session,
        *,
        q: str | None = None,
        estado: str | None = None,
        estado_pago: str | None = None,
        canal: str | None = None,
        tipo_producto: str | None = None,
        id_empleado: int | None = None,
        sin_asesor: bool = False,
        id_cliente: int | None = None,
        fecha_desde=None,
        fecha_hasta=None,
    ):
        """Búsqueda paginada EN LA BASE DE DATOS para el panel (antes el
        panel descargaba todas las reservas y filtraba en el navegador).

        q busca por código (#25 o 25), nombre, apellido, documento o correo
        del cliente, nombre del paquete, hotel o ciudad de destino (hotel
        reservado, hotel del paquete, destino del paquete o del vuelo).
        Las fechas filtran por fecha de inicio del viaje."""
        from app.models.cliente_model import Cliente
        from app.models.vuelo_model import OfertaVuelo

        consulta = db.query(Reserva).join(Cliente, Cliente.id_cliente == Reserva.id_cliente)
        if estado:
            consulta = consulta.filter(Reserva.estado == estado)
        if canal:
            consulta = consulta.filter(func.coalesce(Reserva.canal_origen, "web") == canal)
        if tipo_producto:
            if tipo_producto == "hotel":
                # Reservas antiguas sin tipo: si no tienen paquete ni vuelo son de hotel.
                consulta = consulta.filter(
                    or_(
                        Reserva.tipo_producto == "hotel",
                        and_(
                            Reserva.tipo_producto.is_(None),
                            Reserva.id_paquete.is_(None),
                            Reserva.id_oferta_vuelo.is_(None),
                        ),
                    )
                )
            elif tipo_producto == "paquete":
                consulta = consulta.filter(
                    or_(
                        Reserva.tipo_producto == "paquete",
                        and_(Reserva.tipo_producto.is_(None), Reserva.id_paquete.isnot(None)),
                    )
                )
            else:
                consulta = consulta.filter(Reserva.tipo_producto == tipo_producto)
        if sin_asesor:
            consulta = consulta.filter(Reserva.id_empleado.is_(None))
        elif id_empleado is not None:
            consulta = consulta.filter(Reserva.id_empleado == id_empleado)
        if id_cliente is not None:
            consulta = consulta.filter(Reserva.id_cliente == id_cliente)
        if fecha_desde:
            consulta = consulta.filter(Reserva.fecha_inicio >= fecha_desde)
        if fecha_hasta:
            consulta = consulta.filter(Reserva.fecha_inicio <= fecha_hasta)
        if estado_pago:
            consulta = consulta.filter(
                db.query(Pago.id_pago)
                .filter(Pago.id_reserva == Reserva.id_reserva, Pago.estado == estado_pago)
                .exists()
            )
        texto = (q or "").strip()
        if texto:
            numero = texto.lstrip("#").strip()
            patron = f"%{texto}%"
            hotel_reservado = (
                db.query(ReservaHabitacion.id_reserva)
                .join(Habitacion, Habitacion.id_habitacion == ReservaHabitacion.id_habitacion)
                .join(Hotel, Hotel.id_hotel == Habitacion.id_hotel)
                .filter(
                    ReservaHabitacion.id_reserva == Reserva.id_reserva,
                    or_(Hotel.nombre_hotel.ilike(patron), Hotel.ciudad.ilike(patron)),
                )
                .exists()
            )
            paquete = (
                db.query(Paquete.id_paquete)
                .filter(
                    Paquete.id_paquete == Reserva.id_paquete,
                    or_(Paquete.nombre_paquete.ilike(patron), Paquete.destino_ciudad.ilike(patron)),
                )
                .exists()
            )
            hotel_paquete = (
                db.query(PaqueteHotel.id_paquete)
                .join(Hotel, Hotel.id_hotel == PaqueteHotel.id_hotel)
                .filter(
                    PaqueteHotel.id_paquete == Reserva.id_paquete,
                    or_(Hotel.nombre_hotel.ilike(patron), Hotel.ciudad.ilike(patron)),
                )
                .exists()
            )
            vuelo = (
                db.query(OfertaVuelo.id_oferta)
                .filter(
                    OfertaVuelo.id_oferta == Reserva.id_oferta_vuelo,
                    or_(OfertaVuelo.destino_ciudad.ilike(patron), OfertaVuelo.titulo.ilike(patron)),
                )
                .exists()
            )
            condiciones = [
                func.concat(Cliente.nombre, " ", Cliente.apellido).ilike(patron),
                Cliente.cedula.ilike(patron),
                Cliente.correo.ilike(patron),
                hotel_reservado,
                paquete,
                hotel_paquete,
                vuelo,
            ]
            if numero.isdigit() and len(numero) <= 9:
                condiciones.append(Reserva.id_reserva == int(numero))
            consulta = consulta.filter(or_(*condiciones))
        return consulta

    @staticmethod
    def buscar(
        db: Session,
        *,
        orden: str = "id",
        direccion: str = "desc",
        pagina: int = 1,
        por_pagina: int = 20,
        **filtros,
    ) -> tuple[list[Reserva], int]:
        """Listado paginado del panel (ver _consulta_busqueda para los filtros)."""
        consulta = ReservaRepository._consulta_busqueda(db, **filtros)
        total = consulta.with_entities(func.count(Reserva.id_reserva)).scalar() or 0
        columna = ReservaRepository.ORDENES_BUSQUEDA.get(orden, Reserva.id_reserva)
        orden_sql = columna.asc() if direccion == "asc" else columna.desc()
        items = (
            consulta.options(*ReservaRepository._opciones_listado())
            .order_by(orden_sql, Reserva.id_reserva.desc())
            .offset((pagina - 1) * por_pagina)
            .limit(por_pagina)
            .all()
        )
        return items, total

    @staticmethod
    def totales_busqueda(db: Session, **filtros) -> dict:
        """Cifras de TODO el resultado filtrado (no solo la página): cuánto
        suman las reservas, cuánto se ha cobrado y cuánto falta. El total de
        cada reserva sale de su desglose (propiedad precio_total), así que se
        calcula en Python con las relaciones precargadas en pocas consultas.
        Las canceladas no suman a lo vendido ni a lo que falta cobrar."""
        reservas = (
            ReservaRepository._consulta_busqueda(db, **filtros)
            .options(
                selectinload(Reserva.conceptos),
                selectinload(Reserva.reserva_habitaciones),
                selectinload(Reserva.reserva_servicios),
                selectinload(Reserva.pagos),
            )
            .all()
        )
        vigentes = [r for r in reservas if r.estado != "cancelada"]
        saldos = [r.saldo_pendiente for r in vigentes if r.estado in ("pendiente", "confirmada")]
        return {
            "reservas": len(reservas),
            "viajeros": sum(r.numero_personas or 0 for r in vigentes),
            "monto_total": round(sum(r.precio_total for r in vigentes), 2),
            "cobrado": round(sum(r.total_pagado for r in reservas), 2),
            "por_cobrar": round(sum(saldos), 2),
            "con_saldo": sum(1 for x in saldos if x > 0),
        }

    @staticmethod
    def conteos_por_estado(db: Session) -> dict[str, int]:
        filas = db.query(Reserva.estado, func.count(Reserva.id_reserva)).group_by(Reserva.estado).all()
        return {str(estado): int(total) for estado, total in filas if estado}

    @staticmethod
    def get_all(db: Session, skip: int = 0, limit: int = 10):
        # joinedload evita N+1 al resolver Reserva.precio_total / .nombre_paquete
        # / .destino / .hotel_nombre / .fecha_ultima_actualizacion (propiedades
        # usadas por ReservaResponse) para cada reserva de la lista del admin
        # — mismo criterio ya usado en get_by_cliente. Reserva.pagos va con
        # selectinload (no joinedload) porque es otra colección uno-a-muchos:
        # sumarla a los joinedload de arriba multiplicaría filas por cada
        # combinación cruzada; selectinload la trae en una query aparte.
        return (
            db.query(Reserva)
            .options(
                joinedload(Reserva.paquete).joinedload(Paquete.paquete_hotel).joinedload(PaqueteHotel.hotel),
                joinedload(Reserva.reserva_habitaciones)
                .joinedload(ReservaHabitacion.habitacion)
                .joinedload(Habitacion.hotel),
                joinedload(Reserva.reserva_servicios),
                joinedload(Reserva.historial_reservas),
                selectinload(Reserva.pagos).joinedload(Pago.metodo_pago),
            )
            # Sin ORDER BY, Postgres no garantiza el orden y la paginación
            # por skip/limit podía repetir u omitir reservas entre páginas.
            .order_by(Reserva.id_reserva.desc())
            .offset(skip)
            .limit(limit)
            .all()
        )

    @staticmethod
    def get_by_id(db: Session, reserva_id: int):
        return db.query(Reserva).filter(Reserva.id_reserva == reserva_id).first()

    @staticmethod
    def get_by_id_for_update(db: Session, reserva_id: int):
        """Igual que get_by_id pero con SELECT ... FOR UPDATE: usar solo en
        rutas que van a decidir si cobrar/crear un Pago a partir del estado
        de la reserva (pagar_reserva, confirmar_pago). Sin este lock, dos
        requests concurrentes para la misma reserva (doble clic, reintento
        del frontend tras un timeout) podían leer estado='pendiente' y
        pasar el chequeo de existe_pago_en_proceso() los dos antes de que
        cualquiera hiciera commit, creando dos Pago para una sola reserva.
        No se usa en get_by_id genérico para no bloquear lecturas normales
        (listados, detalle) sin necesidad."""
        return db.query(Reserva).filter(Reserva.id_reserva == reserva_id).with_for_update().first()

    @staticmethod
    def get_by_cliente(db: Session, cliente_id: int, skip: int = 0, limit: int = 10):
        # joinedload evita N+1 al resolver Reserva.nombre_paquete / Reserva.destino
        # / Reserva.hotel_nombre (propiedades usadas por ReservaResponse) para
        # cada reserva del historial — incluye reserva_habitaciones porque una
        # reserva puede no tener paquete (reserva directa de habitación).
        # selectinload(Reserva.pagos) es lo que permite que ReservaResponse.pagos
        # (ver reserva_schema.py) venga poblado acá -- sin esto, TabFacturas.tsx
        # en el perfil del cliente siempre se veía vacío aunque hubiera pagos
        # confirmados con factura real, porque este endpoint nunca cargaba pagos.
        return (
            db.query(Reserva)
            .options(
                joinedload(Reserva.paquete).joinedload(Paquete.paquete_hotel).joinedload(PaqueteHotel.hotel),
                joinedload(Reserva.reserva_habitaciones)
                .joinedload(ReservaHabitacion.habitacion)
                .joinedload(Habitacion.hotel),
                selectinload(Reserva.pagos).joinedload(Pago.metodo_pago),
            )
            .filter(Reserva.id_cliente == cliente_id)
            .offset(skip)
            .limit(limit)
            .all()
        )

    @staticmethod
    def get_by_estado(db: Session, estado: str, skip: int = 0, limit: int = 10):
        return db.query(Reserva).filter(Reserva.estado == estado).offset(skip).limit(limit).all()

    @staticmethod
    def _verificar_disponibilidad(db: Session, id_habitacion: int, fecha_checkin, fecha_checkout):
        """
        Revisa que la habitación exista, esté operativa, y que no tenga
        otra reserva activa que se cruce con el rango de fechas solicitado.
        """
        # SELECT ... FOR UPDATE sobre la habitación: dos reservas simultáneas
        # de la misma habitación (dos clientes a la vez, o doble clic) podían
        # pasar las dos el chequeo de cruce de abajo antes de que cualquiera
        # hiciera commit -> reserva doble. Con el lock la segunda espera a
        # que la primera termine y entonces sí ve el cruce. (En SQLite, que
        # usan las pruebas unitarias, el lock no aplica y se ignora.)
        habitacion = db.query(Habitacion).filter(Habitacion.id_habitacion == id_habitacion).with_for_update().first()
        if not habitacion:
            raise HabitacionNoEncontradaError(id_habitacion)

        if habitacion.estado == "mantenimiento":
            raise HabitacionNoDisponibleError(id_habitacion, fecha_checkin, fecha_checkout)

        # Cruce de fechas: dos rangos se solapan si (inicio1 < fin2) y (inicio2 < fin1)
        cruce = (
            db.query(ReservaHabitacion)
            .join(Reserva, Reserva.id_reserva == ReservaHabitacion.id_reserva)
            .filter(
                ReservaHabitacion.id_habitacion == id_habitacion,
                Reserva.estado.in_(["pendiente", "confirmada"]),  # reservas activas
                and_(
                    ReservaHabitacion.fecha_checkin < fecha_checkout,
                    ReservaHabitacion.fecha_checkout > fecha_checkin,
                ),
            )
            .first()
        )
        if cruce:
            raise HabitacionNoDisponibleError(id_habitacion, fecha_checkin, fecha_checkout)

        return habitacion

    @staticmethod
    def create(db: Session, reserva_data: dict):
        """
        Crea una reserva. Si viene con `habitaciones`, valida disponibilidad real
        de cada una y guarda el precio real de la BD (nunca el que mande el frontend).
        """
        habitaciones_solicitadas = reserva_data.pop("habitaciones", None) or []

        # Idempotencia: el mismo intento (misma clave del mismo cliente) que
        # llega dos veces devuelve la reserva ya creada, sin crear otra.
        clave = reserva_data.get("clave_idempotencia")
        if clave:
            existente = ReservaRepository._por_clave(db, reserva_data["id_cliente"], clave)
            if existente:
                return existente

        # Si mandan id_paquete, verificar que exista de verdad
        id_paquete = reserva_data.get("id_paquete")
        if id_paquete is not None:
            paquete = db.query(Paquete).filter(Paquete.id_paquete == id_paquete).first()
            if not paquete:
                raise PaqueteNoEncontradoError(id_paquete)

        # La misma habitación dos veces en la misma reserva con fechas que se
        # cruzan: el chequeo de disponibilidad no lo ve (la primera todavía no
        # está guardada) y quedaba reservada dos veces.
        for i, a in enumerate(habitaciones_solicitadas):
            for b in habitaciones_solicitadas[i + 1 :]:
                if (
                    a["id_habitacion"] == b["id_habitacion"]
                    and a["fecha_checkin"] < b["fecha_checkout"]
                    and b["fecha_checkin"] < a["fecha_checkout"]
                ):
                    raise HabitacionNoDisponibleError(a["id_habitacion"], b["fecha_checkin"], b["fecha_checkout"])

        # Validar TODAS las habitaciones antes de crear nada (evita reservas a medias)
        habitaciones_validadas = []
        for h in habitaciones_solicitadas:
            habitacion = ReservaRepository._verificar_disponibilidad(
                db, h["id_habitacion"], h["fecha_checkin"], h["fecha_checkout"]
            )
            habitaciones_validadas.append((h, habitacion))

        # Capacidad: el checkout ya limita los huéspedes a la capacidad del
        # tipo de habitación, pero el backend no lo verificaba (una llamada
        # directa a la API podía meter 10 personas en una sencilla).
        if habitaciones_validadas:
            capacidad = sum(
                (hab.tipo_habitacion.capacidad_personas if hab.tipo_habitacion else 0)
                for _, hab in habitaciones_validadas
            )
            if capacidad and reserva_data.get("numero_personas", 0) > capacidad:
                raise CapacidadInsuficienteError(reserva_data["numero_personas"], capacidad)

        if reserva_data.get("terminos_version"):
            reserva_data["terminos_aceptados_en"] = datetime.now(UTC).replace(tzinfo=None)
        else:
            reserva_data.pop("terminos_version", None)
        from app.services.ciclo_pago import calcular_expira_en

        reserva = Reserva(**reserva_data, estado="pendiente", expira_en=calcular_expira_en(db))
        db.add(reserva)
        db.flush()  # asigna id_reserva sin cerrar la transacción

        for h, habitacion in habitaciones_validadas:
            # BUG real corregido: antes guardaba precio_acordado=precio_noche
            # (tarifa de UNA sola noche) sin importar cuántas noches durara la
            # estadía. Reserva.precio_total (ver reserva_model.py) suma
            # precio_acordado tal cual, y pagar_reserva (reserva_route.py)
            # cobra ese total tal cual — así que una reserva de varias noches
            # se cobraba como si fuera de una sola, mientras el checkout
            # público (Checkout.tsx) sí calculaba y mostraba al cliente el
            # total real (precio_noche * noches). Se corrige acá, en el único
            # lugar donde se fija el precio real (nunca el que mande el
            # frontend), multiplicando por las noches reales de la reserva.
            noches = (h["fecha_checkout"] - h["fecha_checkin"]).days or 1
            reserva_habitacion = ReservaHabitacion(
                id_reserva=reserva.id_reserva,
                id_habitacion=habitacion.id_habitacion,
                fecha_checkin=h["fecha_checkin"],
                fecha_checkout=h["fecha_checkout"],
                precio_acordado=habitacion.precio_noche * noches,  # precio real de la BD × noches, no el del frontend
            )
            db.add(reserva_habitacion)

        try:
            db.commit()
        except IntegrityError:
            # Dos envíos del mismo intento al mismo tiempo: el segundo choca
            # con la restricción única y devuelve la reserva del primero.
            db.rollback()
            if clave:
                existente = ReservaRepository._por_clave(db, reserva_data["id_cliente"], clave)
                if existente:
                    return existente
            raise
        db.refresh(reserva)
        # Marca para quien llama: esta reserva se creó AHORA (no es el
        # reenvío de un intento ya guardado), así los avisos salen una vez.
        reserva._recien_creada = True
        return reserva

    @staticmethod
    def crear_con_cotizacion(db: Session, datos, *, es_staff: bool, id_empleado_responsable: int | None = None):
        """Flujo nuevo: cotiza en el backend (con bloqueo de cupos y
        habitaciones), valida viajeros y guarda la reserva con su desglose
        congelado, sus viajeros y la fotografía del producto vendido."""
        from app.models.reserva_model import HistorialReserva, ReservaConcepto, ViajeroReserva
        from app.services.ciclo_pago import calcular_expira_en
        from app.services.cotizacion_service import CotizacionError, cotizar

        if datos.clave_idempotencia:
            existente = ReservaRepository._por_clave(db, datos.id_cliente, datos.clave_idempotencia)
            if existente:
                return existente
        if not es_staff and (datos.descuento or datos.notas_internas or datos.estado_inicial or datos.id_empleado):
            raise CotizacionError("Esos campos solo los puede usar la agencia", status_code=403, code="SOLO_STAFF")

        cot = cotizar(db, datos.seleccion(), es_staff=es_staff, bloquear=True)

        if datos.precio_esperado is not None and abs(float(cot.total) - datos.precio_esperado) > 0.5:
            raise CotizacionError(
                f"El precio cambió mientras reservabas: ahora el total es ${float(cot.total):,.0f}. "
                "Revisa el resumen y confirma de nuevo.",
                status_code=409,
                code="PRECIO_CAMBIO",
            )

        ReservaRepository._validar_viajeros(datos.viajeros, cot)

        estado = datos.estado_inicial if es_staff and datos.estado_inicial else "pendiente"
        reserva = Reserva(
            id_cliente=datos.id_cliente,
            id_empleado=datos.id_empleado if es_staff else None,
            id_paquete=cot.id_paquete,
            fecha_inicio=cot.fecha_inicio,
            fecha_fin=cot.fecha_fin,
            numero_personas=cot.personas,
            estado=estado,
            canal_origen="empleado" if es_staff else "web",
            terminos_version=datos.terminos_version,
            terminos_aceptados_en=datetime.now(UTC).replace(tzinfo=None) if datos.terminos_version else None,
            clave_idempotencia=datos.clave_idempotencia,
            tipo_producto=cot.tipo_producto,
            adultos=cot.adultos,
            ninos=cot.ninos,
            infantes=cot.infantes,
            id_salida=cot.id_salida,
            id_oferta_vuelo=cot.id_oferta_vuelo,
            estado_vuelo=cot.estado_vuelo,
            solicitudes_especiales=(datos.solicitudes_especiales or "").strip() or None,
            notas_internas=((datos.notas_internas or "").strip() or None) if es_staff else None,
            snapshot_producto=cot.snapshot,
            expira_en=calcular_expira_en(db) if estado == "pendiente" else None,
        )
        db.add(reserva)
        db.flush()

        for h in cot.habitaciones:
            db.add(
                ReservaHabitacion(
                    id_reserva=reserva.id_reserva,
                    id_habitacion=h.habitacion.id_habitacion,
                    fecha_checkin=h.fecha_checkin,
                    fecha_checkout=h.fecha_checkout,
                    precio_acordado=h.precio_acordado,
                )
            )
        for sv in cot.servicios:
            db.add(
                ReservaServicio(
                    id_reserva=reserva.id_reserva,
                    id_servicio=sv.servicio.id_servicio,
                    fecha_servicio=sv.fecha_servicio,
                    numero_personas=sv.personas,
                    precio_acordado=sv.precio_acordado,
                )
            )
        for orden, linea in enumerate(cot.lineas):
            db.add(
                ReservaConcepto(
                    id_reserva=reserva.id_reserva,
                    tipo=linea.tipo,
                    descripcion=linea.descripcion[:255],
                    cantidad=linea.cantidad,
                    precio_unitario=linea.precio_unitario,
                    subtotal=linea.subtotal,
                    incluido=linea.incluido,
                    orden=orden,
                    id_habitacion=linea.id_habitacion,
                    id_oferta_vuelo=linea.id_oferta_vuelo,
                    id_servicio=linea.id_servicio,
                )
            )
        for v in datos.viajeros:
            db.add(ViajeroReserva(id_reserva=reserva.id_reserva, **v.model_dump()))
        comentario = f"Reserva creada ({'agencia' if es_staff else 'web'}) por ${float(cot.total):,.0f}"
        if datos.descuento:
            comentario += f" — incluye descuento autorizado de ${datos.descuento.monto:,.0f}: {datos.descuento.motivo}"
        db.add(
            HistorialReserva(
                id_reserva=reserva.id_reserva,
                estado_anterior=None,
                estado_nuevo=estado,
                id_empleado_responsable=id_empleado_responsable,
                comentarios=comentario,
            )
        )
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            if datos.clave_idempotencia:
                existente = ReservaRepository._por_clave(db, datos.id_cliente, datos.clave_idempotencia)
                if existente:
                    return existente
            raise
        db.refresh(reserva)
        reserva._recien_creada = True
        return reserva

    @staticmethod
    def _validar_viajeros(viajeros, cot) -> None:
        """Los viajeros registrados deben cuadrar con los que se cotizaron.
        Con vuelo, la aerolínea necesita los datos de TODOS los pasajeros."""
        from app.services.cotizacion_service import CotizacionError

        lleva_vuelo = cot.estado_vuelo in ("incluido", "opcional", "independiente", "cotizacion_pendiente")
        if lleva_vuelo and cot.id_oferta_vuelo or cot.tipo_producto == "vuelo":
            if len(viajeros) != cot.personas:
                raise CotizacionError(
                    f"Para emitir el vuelo necesitamos los datos de los {cot.personas} pasajero(s)",
                    code="FALTAN_VIAJEROS",
                )
            for v in viajeros:
                if not (v.fecha_nacimiento and v.tipo_documento and v.numero_documento):
                    raise CotizacionError(
                        "Para el vuelo, cada pasajero necesita fecha de nacimiento y documento", code="FALTAN_VIAJEROS"
                    )
        conteo = {"adulto": 0, "nino": 0, "infante": 0}
        for v in viajeros:
            conteo[v.tipo] += 1
        if conteo["adulto"] > cot.adultos or conteo["nino"] > cot.ninos or conteo["infante"] > cot.infantes:
            raise CotizacionError("Hay más viajeros registrados que los indicados en la reserva")
        if sum(1 for v in viajeros if v.es_titular) > 1:
            raise CotizacionError("Solo puede haber un titular de la reserva")
        if any(v.es_titular and v.tipo != "adulto" for v in viajeros):
            raise CotizacionError("El titular de la reserva debe ser un adulto")

    @staticmethod
    def _por_clave(db: Session, id_cliente: int, clave: str):
        return db.query(Reserva).filter(Reserva.id_cliente == id_cliente, Reserva.clave_idempotencia == clave).first()

    @staticmethod
    def update(db: Session, reserva_id: int, reserva_data: dict):
        reserva = db.query(Reserva).filter(Reserva.id_reserva == reserva_id).first()
        if reserva:
            for key, value in reserva_data.items():
                if value is not None:
                    setattr(reserva, key, value)
            db.commit()
            db.refresh(reserva)
        return reserva

    @staticmethod
    def delete(db: Session, reserva_id: int):
        reserva = db.query(Reserva).filter(Reserva.id_reserva == reserva_id).first()
        if not reserva:
            raise NotFoundError(f"Reserva con ID {reserva_id} no encontrada")

        # Verificar si tiene pagos
        pagos_count = db.query(func.count(Pago.id_pago)).filter(Pago.id_reserva == reserva_id).scalar() or 0

        # Verificar si tiene habitaciones asignadas
        habitaciones_count = (
            db.query(func.count(ReservaHabitacion.id_reserva))
            .filter(ReservaHabitacion.id_reserva == reserva_id)
            .scalar()
            or 0
        )

        # Verificar si tiene servicios asignados
        servicios_count = (
            db.query(func.count(ReservaServicio.id_reserva)).filter(ReservaServicio.id_reserva == reserva_id).scalar()
            or 0
        )

        if pagos_count > 0 or habitaciones_count > 0 or servicios_count > 0:
            raise ReservaDependencyError(reserva_id, pagos_count, habitaciones_count, servicios_count)

        db.delete(reserva)
        db.commit()
        return reserva


class PagoRepository:
    @staticmethod
    def get_all(db: Session, skip: int = 0, limit: int = 10):
        # BUG del mismo patrón encontrado en todos los demás módulos: sin
        # order_by, Postgres no garantiza ningún orden estable, así que una
        # vez que hay más pagos que el `limit`, cuáles quedan afuera es
        # arbitrario e inestable entre requests — afecta directamente qué
        # pago "más representativo" ve el admin en ModuleReservas.tsx.
        return db.query(Pago).order_by(Pago.fecha_pago.desc()).offset(skip).limit(limit).all()

    @staticmethod
    def get_by_id(db: Session, pago_id: int):
        return db.query(Pago).filter(Pago.id_pago == pago_id).first()

    @staticmethod
    def get_by_reserva(db: Session, reserva_id: int):
        return db.query(Pago).filter(Pago.id_reserva == reserva_id).all()

    @staticmethod
    def existe_pago_en_proceso(db: Session, reserva_id: int) -> bool:
        """Fase 1 del plan de mejora — cierra el hueco de idempotencia real:
        para métodos async (PSE/Nequi) el Pago queda 'procesando' pero
        Reserva.estado NO cambia (sigue 'pendiente'), así que antes un
        segundo clic en "pagar" —o un reintento del frontend tras un
        timeout— pasaba igual el chequeo de `reserva.estado != "pendiente"`
        en pagar_reserva y creaba un SEGUNDO Pago para la misma reserva
        (riesgo real de cobro duplicado). Se llama antes de crear cualquier
        Pago nuevo."""
        return (
            db.query(Pago).filter(Pago.id_reserva == reserva_id, Pago.estado.in_(("pendiente", "procesando"))).first()
            is not None
        )

    @staticmethod
    def get_by_estado(db: Session, estado: str, skip: int = 0, limit: int = 10):
        return (
            db.query(Pago)
            .filter(Pago.estado == estado)
            .order_by(Pago.fecha_pago.desc())
            .offset(skip)
            .limit(limit)
            .all()
        )

    @staticmethod
    def create(db: Session, pago_data: dict):
        pago = Pago(**pago_data, estado="pendiente")
        db.add(pago)
        db.commit()
        db.refresh(pago)
        return pago

    @staticmethod
    def update(db: Session, pago_id: int, pago_data: dict):
        pago = db.query(Pago).filter(Pago.id_pago == pago_id).first()
        if pago:
            for key, value in pago_data.items():
                if value is not None:
                    setattr(pago, key, value)
            db.commit()
            db.refresh(pago)
        return pago

    @staticmethod
    def delete(db: Session, pago_id: int):
        pago = db.query(Pago).filter(Pago.id_pago == pago_id).first()
        if pago:
            db.delete(pago)
            db.commit()
        return pago


class MetodoPagoRepository:
    @staticmethod
    def get_all(db: Session):
        return db.query(MetodoPago).all()

    @staticmethod
    def get_by_id(db: Session, metodo_id: int):
        return db.query(MetodoPago).filter(MetodoPago.id_metodo == metodo_id).first()

    @staticmethod
    def create(db: Session, metodo_data: dict):
        metodo = MetodoPago(**metodo_data)
        db.add(metodo)
        db.commit()
        db.refresh(metodo)
        return metodo
