"""Acceso a datos del constructor de sitio (identidad, páginas, secciones).

Multi-agencia: cada agencia tiene su sitio. El filtro central
(app/core/agencia.py) restringe todas estas consultas a la agencia de la
petición; la identidad además se busca explícitamente por agencia.
"""

import re
import unicodedata
from datetime import UTC, datetime, timedelta

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.agencia import id_agencia_sql
from app.core.exceptions import NotFoundError
from app.models.sitio_model import Medio, Pagina, PaginaRedireccion, PaginaVersion, Seccion, SitioConfig, SitioMenu
from app.schemas.sitio_schema import ENLACES_FIJOS, SLUGS_RESERVADOS, TIPOS_SECCION, validar_datos, validar_estilo
from app.services.plantillas_pagina import PLANTILLAS

# Identidad actual de la agencia: lo que el sitio muestra hoy. Solo se usa
# si la fila todavía no existe (p. ej. una base recién creada sin correr la
# migración que la siembra); nunca se inventan razón social, NIT ni correo.
SITIO_POR_DEFECTO = {
    "nombre_comercial": "Alik Tours",
    "eslogan": "Viajar Para Vivir",
    "rnt": "224224",
    "telefono": "+57 322 812 7104",
    "whatsapp": "+57 322 817 4200",
    "instagram_url": "https://www.instagram.com/aliktours/",
    "logo_url": "/logo-alik-tours-160.png",
}


class ReglaPaginaError(Exception):
    """Operación no permitida sobre una página (p. ej. borrar el inicio)."""


class SlugEnUsoError(Exception):
    """Ya existe otra página con ese slug."""


class OrdenInvalidoError(Exception):
    """La lista de ids para reordenar no coincide con las secciones de la página."""


def generar_slug(texto: str) -> str:
    sin_tildes = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode("ascii")
    slug = re.sub(r"[^a-z0-9]+", "-", sin_tildes.lower()).strip("-")
    return slug[:80].strip("-") or "pagina"


class SitioRepository:
    @staticmethod
    def get(db: Session) -> SitioConfig | None:
        return db.query(SitioConfig).filter(SitioConfig.id_agencia == id_agencia_sql()).order_by(SitioConfig.id).first()

    @staticmethod
    def get_o_defecto(db: Session) -> SitioConfig:
        return SitioRepository.get(db) or SitioConfig(**SITIO_POR_DEFECTO)

    @staticmethod
    def guardar(db: Session, datos: dict) -> SitioConfig:
        sitio = SitioRepository.get(db)
        if sitio is None:
            sitio = SitioConfig()
            db.add(sitio)
        for clave, valor in datos.items():
            setattr(sitio, clave, valor)
        db.commit()
        db.refresh(sitio)
        return sitio


MAX_VERSIONES = 20


def ahora() -> datetime:
    """Hora actual en UTC sin zona (así se guardan las fechas de páginas)."""
    return datetime.now(UTC).replace(tzinfo=None)


def a_utc_naive(fecha: datetime) -> datetime:
    if fecha.tzinfo is not None:
        fecha = fecha.astimezone(UTC).replace(tzinfo=None)
    return fecha


def _seccion_a_dict(s: Seccion) -> dict:
    return {
        "id": s.id,
        "tipo": s.tipo,
        "orden": s.orden,
        "visible": bool(s.visible),
        "datos": dict(s.datos or {}),
        "estilo": dict(s.estilo or {}),
    }


def foto_pagina(pagina: Pagina) -> dict:
    """Contenido publicable de la página (lo que se congela al publicar)."""
    return {
        "titulo": pagina.titulo,
        "descripcion_seo": pagina.descripcion_seo,
        "seo_titulo": pagina.seo_titulo,
        "seo_imagen_url": pagina.seo_imagen_url,
        "noindex": bool(pagina.noindex),
        "secciones": [_seccion_a_dict(s) for s in sorted(pagina.secciones, key=lambda x: x.orden)],
    }


def _comparable(contenido: dict) -> dict:
    """Quita los ids (cambian al restaurar) para comparar borrador y publicado."""
    copia = {k: v for k, v in contenido.items() if k != "secciones"}
    copia["secciones"] = [
        {k: v for k, v in s.items() if k != "id"} | {"estilo": s.get("estilo") or {}}
        for s in contenido.get("secciones", [])
    ]
    return copia


class PaginaRepository:
    # ── Lectura ──
    @staticmethod
    def listar(db: Session, papelera: bool = False) -> list[tuple[Pagina, int]]:
        conteo = (
            db.query(Seccion.id_pagina, func.count(Seccion.id).label("total")).group_by(Seccion.id_pagina).subquery()
        )
        q = db.query(Pagina, func.coalesce(conteo.c.total, 0)).outerjoin(conteo, conteo.c.id_pagina == Pagina.id)
        q = q.filter(Pagina.eliminado_en.isnot(None) if papelera else Pagina.eliminado_en.is_(None))
        filas = q.order_by(Pagina.es_inicio.desc(), Pagina.orden_menu.asc(), Pagina.titulo.asc()).all()
        return [(p, int(total)) for p, total in filas]

    @staticmethod
    def get(db: Session, id_pagina: int) -> Pagina:
        pagina = db.query(Pagina).filter(Pagina.id == id_pagina).first()
        if not pagina:
            raise NotFoundError(f"Página con ID {id_pagina} no encontrada")
        return pagina

    @staticmethod
    def get_activa(db: Session, id_pagina: int) -> Pagina:
        """Como get, pero una página en la papelera no se puede editar."""
        pagina = PaginaRepository.get(db, id_pagina)
        if pagina.eliminado_en is not None:
            raise ReglaPaginaError("La página está en la papelera: restáurala para editarla.")
        return pagina

    @staticmethod
    def get_inicio(db: Session) -> Pagina | None:
        return db.query(Pagina).filter(Pagina.es_inicio.is_(True)).first()

    @staticmethod
    def version(db: Session, id_version: int | None) -> PaginaVersion | None:
        if id_version is None:
            return None
        return db.query(PaginaVersion).filter(PaginaVersion.id == id_version).first()

    @staticmethod
    def info_publicacion(db: Session, pagina: Pagina) -> dict:
        publicada = PaginaRepository.version(db, pagina.id_version_publicada)
        return {
            "tiene_publicacion": publicada is not None,
            "cambios_sin_publicar": publicada is None
            or _comparable(foto_pagina(pagina)) != _comparable(publicada.contenido or {}),
        }

    @staticmethod
    def es_publica(pagina: Pagina) -> bool:
        if pagina.eliminado_en is not None or pagina.id_version_publicada is None:
            return False
        return pagina.estado == "publicada" or (pagina.estado == "oculta" and bool(pagina.acceso_por_enlace))

    @staticmethod
    def get_publica(db: Session, slug: str) -> tuple[Pagina, dict] | None:
        """Página visible para el público por su slug (o por un slug viejo
        redirigido) y su contenido publicado. None si no debe verse."""
        pagina = db.query(Pagina).filter(Pagina.slug == slug).first()
        if pagina is None:
            redir = db.query(PaginaRedireccion).filter(PaginaRedireccion.slug_antiguo == slug).first()
            pagina = redir and db.query(Pagina).filter(Pagina.id == redir.id_pagina).first()
        if not pagina or not PaginaRepository.es_publica(pagina):
            return None
        version = PaginaRepository.version(db, pagina.id_version_publicada)
        if version is None:
            return None
        return pagina, version.contenido or {}

    @staticmethod
    def menu(db: Session) -> list[Pagina]:
        return (
            db.query(Pagina)
            .filter(
                Pagina.estado == "publicada",
                Pagina.en_menu.is_(True),
                Pagina.es_inicio.is_(False),
                Pagina.eliminado_en.is_(None),
                Pagina.id_version_publicada.isnot(None),
            )
            .order_by(Pagina.orden_menu.asc(), Pagina.titulo.asc())
            .all()
        )

    @staticmethod
    def para_sitemap(db: Session) -> list[Pagina]:
        return (
            db.query(Pagina)
            .filter(
                Pagina.estado == "publicada",
                Pagina.eliminado_en.is_(None),
                Pagina.id_version_publicada.isnot(None),
                Pagina.noindex.is_(False),
                Pagina.es_inicio.is_(False),
            )
            .order_by(Pagina.slug)
            .all()
        )

    # ── Escritura de páginas ──
    @staticmethod
    def _slug_libre(db: Session, slug: str, excluir_id: int | None = None) -> bool:
        q = db.query(Pagina.id).filter(Pagina.slug == slug)
        if excluir_id is not None:
            q = q.filter(Pagina.id != excluir_id)
        return q.first() is None

    @staticmethod
    def _slug_disponible(db: Session, base: str) -> str:
        if base in SLUGS_RESERVADOS:
            base = f"{base}-pagina"
        slug, n = base, 2
        while not PaginaRepository._slug_libre(db, slug):
            sufijo = f"-{n}"
            slug = f"{base[: 80 - len(sufijo)]}{sufijo}"
            n += 1
        return slug

    @staticmethod
    def _reclamar_slug(db: Session, slug: str) -> None:
        """Un slug que era redirección de otra página pasa a ser de quien lo usa."""
        db.query(PaginaRedireccion).filter(PaginaRedireccion.slug_antiguo == slug).delete(synchronize_session=False)

    @staticmethod
    def crear(db: Session, datos: dict, id_usuario: int | None = None) -> Pagina:
        plantilla = datos.pop("plantilla", "en_blanco") or "en_blanco"
        slug = datos.pop("slug", None)
        estado = datos.pop("estado", "borrador")
        if slug:
            if not PaginaRepository._slug_libre(db, slug):
                raise SlugEnUsoError(f"Ya existe una página con la dirección /p/{slug}")
        else:
            slug = PaginaRepository._slug_disponible(db, generar_slug(datos["titulo"]))
        PaginaRepository._reclamar_slug(db, slug)
        pagina = Pagina(**datos, slug=slug, es_inicio=False, estado="borrador")
        db.add(pagina)
        db.flush()
        for orden, bloque in enumerate(PLANTILLAS[plantilla]):
            db.add(
                Seccion(
                    id_pagina=pagina.id,
                    tipo=bloque["tipo"],
                    orden=orden,
                    visible=True,
                    datos=validar_datos(bloque["tipo"], bloque.get("datos")),
                    estilo=validar_estilo(bloque["tipo"], bloque.get("estilo")),
                )
            )
        db.commit()
        db.refresh(pagina)
        if estado != "borrador":
            pagina = PaginaRepository.publicar(db, pagina.id, estado=estado, id_usuario=id_usuario)
        return pagina

    @staticmethod
    def actualizar(db: Session, id_pagina: int, cambios: dict, id_usuario: int | None = None) -> Pagina:
        pagina = PaginaRepository.get_activa(db, id_pagina)
        if pagina.es_inicio:
            if "slug" in cambios and cambios["slug"] != pagina.slug:
                raise ReglaPaginaError("La dirección de la página de inicio no se puede cambiar.")
            if "estado" in cambios and cambios["estado"] != "publicada":
                raise ReglaPaginaError("La página de inicio siempre está publicada.")
            if cambios.get("en_menu"):
                raise ReglaPaginaError("La página de inicio ya tiene su propio enlace: no se agrega al menú.")
        nuevo_slug = cambios.get("slug")
        if nuevo_slug and nuevo_slug != pagina.slug:
            if not PaginaRepository._slug_libre(db, nuevo_slug, excluir_id=id_pagina):
                raise SlugEnUsoError(f"Ya existe una página con la dirección /p/{nuevo_slug}")
            PaginaRepository._reclamar_slug(db, nuevo_slug)
            # El slug viejo sigue llevando a la página (enlaces compartidos, Google).
            db.add(PaginaRedireccion(slug_antiguo=pagina.slug, id_pagina=pagina.id, id_agencia=pagina.id_agencia))
        estado = cambios.pop("estado", None)
        for clave, valor in cambios.items():
            setattr(pagina, clave, valor)
        db.commit()
        db.refresh(pagina)
        if estado is not None:
            pagina = PaginaRepository.cambiar_estado(db, pagina.id, estado, id_usuario)
        return pagina

    @staticmethod
    def cambiar_estado(db: Session, id_pagina: int, estado: str, id_usuario: int | None = None) -> Pagina:
        """publicada: vuelve a mostrar la última versión publicada (o publica
        el borrador si nunca se publicó). oculta/borrador: solo visibilidad."""
        pagina = PaginaRepository.get_activa(db, id_pagina)
        if pagina.es_inicio and estado != "publicada":
            raise ReglaPaginaError("La página de inicio siempre está publicada.")
        if estado != "borrador" and pagina.id_version_publicada is None:
            return PaginaRepository.publicar(db, id_pagina, estado=estado, id_usuario=id_usuario)
        pagina.estado = estado
        db.commit()
        db.refresh(pagina)
        return pagina

    @staticmethod
    def _nueva_version(
        db: Session, pagina: Pagina, nota: str | None, id_usuario: int | None, cuando: datetime | None = None
    ) -> PaginaVersion:
        ultimo = db.query(func.max(PaginaVersion.numero)).filter(PaginaVersion.id_pagina == pagina.id).scalar() or 0
        version = PaginaVersion(
            id_pagina=pagina.id,
            id_agencia=pagina.id_agencia,
            numero=ultimo + 1,
            contenido=foto_pagina(pagina),
            nota=nota,
            id_usuario=id_usuario,
            creado_en=cuando or ahora(),
        )
        db.add(version)
        db.flush()
        return version

    @staticmethod
    def _podar_versiones(db: Session, pagina: Pagina) -> None:
        protegidas = {pagina.id_version_publicada, pagina.id_version_programada} - {None}
        versiones = (
            db.query(PaginaVersion)
            .filter(PaginaVersion.id_pagina == pagina.id)
            .order_by(PaginaVersion.numero.desc())
            .all()
        )
        for v in versiones[MAX_VERSIONES:]:
            if v.id not in protegidas:
                db.delete(v)

    @staticmethod
    def publicar(
        db: Session,
        id_pagina: int,
        *,
        nota: str | None = None,
        estado: str | None = None,
        id_usuario: int | None = None,
    ) -> Pagina:
        pagina = PaginaRepository.get_activa(db, id_pagina)
        version = PaginaRepository._nueva_version(db, pagina, nota, id_usuario)
        pagina.id_version_publicada = version.id
        pagina.publicada_en = version.creado_en
        pagina.id_version_programada = None
        pagina.publicar_en = None
        if pagina.es_inicio:
            pagina.estado = "publicada"
        else:
            pagina.estado = estado or ("oculta" if pagina.estado == "oculta" else "publicada")
        PaginaRepository._podar_versiones(db, pagina)
        db.commit()
        db.refresh(pagina)
        return pagina

    @staticmethod
    def programar(
        db: Session, id_pagina: int, cuando: datetime, nota: str | None = None, id_usuario: int | None = None
    ) -> Pagina:
        cuando = a_utc_naive(cuando)
        if cuando <= ahora():
            raise ReglaPaginaError("La fecha de publicación debe ser en el futuro.")
        if cuando > ahora() + timedelta(days=366):
            raise ReglaPaginaError("Solo se puede programar hasta un año adelante.")
        pagina = PaginaRepository.get_activa(db, id_pagina)
        version = PaginaRepository._nueva_version(db, pagina, nota or "Publicación programada", id_usuario)
        pagina.id_version_programada = version.id
        pagina.publicar_en = cuando
        PaginaRepository._podar_versiones(db, pagina)
        db.commit()
        db.refresh(pagina)
        return pagina

    @staticmethod
    def cancelar_programacion(db: Session, id_pagina: int) -> Pagina:
        pagina = PaginaRepository.get(db, id_pagina)
        pagina.id_version_programada = None
        pagina.publicar_en = None
        db.commit()
        db.refresh(pagina)
        return pagina

    @staticmethod
    def aplicar_programadas(db: Session) -> int:
        """Activa las publicaciones cuya hora ya llegó. Se llama de forma
        perezosa antes de servir páginas públicas y al listar en el panel."""
        pendientes = (
            db.query(Pagina)
            .filter(Pagina.publicar_en.isnot(None), Pagina.publicar_en <= ahora(), Pagina.eliminado_en.is_(None))
            .all()
        )
        for pagina in pendientes:
            if pagina.id_version_programada is not None:
                pagina.id_version_publicada = pagina.id_version_programada
                pagina.publicada_en = pagina.publicar_en
                if pagina.estado == "borrador":
                    pagina.estado = "publicada"
            pagina.id_version_programada = None
            pagina.publicar_en = None
        if pendientes:
            db.commit()
        return len(pendientes)

    @staticmethod
    def versiones(db: Session, id_pagina: int) -> list[PaginaVersion]:
        PaginaRepository.get(db, id_pagina)
        return (
            db.query(PaginaVersion)
            .filter(PaginaVersion.id_pagina == id_pagina)
            .order_by(PaginaVersion.numero.desc())
            .limit(MAX_VERSIONES + 2)
            .all()
        )

    @staticmethod
    def restaurar_version(db: Session, id_pagina: int, id_version: int) -> Pagina:
        """Copia una versión al borrador (no publica: el admin revisa y publica)."""
        pagina = PaginaRepository.get_activa(db, id_pagina)
        version = (
            db.query(PaginaVersion).filter(PaginaVersion.id == id_version, PaginaVersion.id_pagina == id_pagina).first()
        )
        if version is None:
            raise NotFoundError(f"Versión con ID {id_version} no encontrada en esta página")
        contenido = version.contenido or {}
        for s in list(pagina.secciones):
            db.delete(s)
        db.flush()
        for orden, s in enumerate(contenido.get("secciones", [])):
            if s.get("tipo") not in TIPOS_SECCION:
                continue
            db.add(
                Seccion(
                    id_pagina=pagina.id,
                    tipo=s["tipo"],
                    orden=orden,
                    visible=bool(s.get("visible", True)),
                    datos=dict(s.get("datos") or {}),
                    estilo=dict(s.get("estilo") or {}),
                )
            )
        for clave in ("titulo", "descripcion_seo", "seo_titulo", "seo_imagen_url"):
            if clave in contenido and (clave != "titulo" or contenido[clave]):
                setattr(pagina, clave, contenido[clave])
        pagina.noindex = bool(contenido.get("noindex", False))
        PaginaRepository._tocar(pagina)
        db.commit()
        db.expire(pagina)
        return pagina

    @staticmethod
    def duplicar(db: Session, id_pagina: int) -> Pagina:
        original = PaginaRepository.get(db, id_pagina)
        copia = Pagina(
            slug=PaginaRepository._slug_disponible(db, f"{original.slug[:74]}-copia"),
            titulo=f"{original.titulo[:111]} (copia)",
            descripcion_seo=original.descripcion_seo,
            seo_titulo=original.seo_titulo,
            seo_imagen_url=original.seo_imagen_url,
            noindex=original.noindex,
            estado="borrador",
            en_menu=False,
            orden_menu=original.orden_menu,
            es_inicio=False,
            id_agencia=original.id_agencia,
        )
        db.add(copia)
        db.flush()
        for s in original.secciones:
            db.add(
                Seccion(
                    id_pagina=copia.id,
                    tipo=s.tipo,
                    orden=s.orden,
                    visible=s.visible,
                    datos=dict(s.datos or {}),
                    estilo=dict(s.estilo or {}),
                )
            )
        db.commit()
        db.refresh(copia)
        return copia

    # ── Papelera ──
    @staticmethod
    def a_papelera(db: Session, id_pagina: int) -> Pagina:
        pagina = PaginaRepository.get(db, id_pagina)
        if pagina.es_inicio:
            raise ReglaPaginaError("La página de inicio no se puede eliminar.")
        if pagina.eliminado_en is None:
            pagina.eliminado_en = ahora()
            pagina.id_version_programada = None
            pagina.publicar_en = None
            db.commit()
            db.refresh(pagina)
        return pagina

    @staticmethod
    def restaurar(db: Session, id_pagina: int) -> Pagina:
        """Sale de la papelera como borrador: nada reaparece en el sitio sin
        que el admin lo vuelva a publicar."""
        pagina = PaginaRepository.get(db, id_pagina)
        if pagina.eliminado_en is None:
            raise ReglaPaginaError("La página no está en la papelera.")
        pagina.eliminado_en = None
        pagina.estado = "borrador"
        db.commit()
        db.refresh(pagina)
        return pagina

    @staticmethod
    def eliminar_definitivo(db: Session, id_pagina: int) -> None:
        pagina = PaginaRepository.get(db, id_pagina)
        if pagina.es_inicio:
            raise ReglaPaginaError("La página de inicio no se puede eliminar.")
        if pagina.eliminado_en is None:
            raise ReglaPaginaError("Primero mueve la página a la papelera.")
        db.query(PaginaVersion).filter(PaginaVersion.id_pagina == pagina.id).delete(synchronize_session=False)
        db.query(PaginaRedireccion).filter(PaginaRedireccion.id_pagina == pagina.id).delete(synchronize_session=False)
        db.delete(pagina)
        db.commit()

    @staticmethod
    def eliminar(db: Session, id_pagina: int) -> None:
        """Compatibilidad: DELETE mueve a la papelera."""
        PaginaRepository.a_papelera(db, id_pagina)

    @staticmethod
    def acciones_masivas(db: Session, ids: list[int], accion: str, id_usuario: int | None) -> dict:
        aplicadas, omitidas = [], []
        for id_pagina in dict.fromkeys(ids):
            try:
                if accion == "publicar":
                    PaginaRepository.publicar(db, id_pagina, estado="publicada", id_usuario=id_usuario)
                elif accion in ("ocultar", "borrador"):
                    PaginaRepository.cambiar_estado(db, id_pagina, "oculta" if accion == "ocultar" else "borrador")
                elif accion == "papelera":
                    PaginaRepository.a_papelera(db, id_pagina)
                elif accion == "restaurar":
                    PaginaRepository.restaurar(db, id_pagina)
                else:
                    PaginaRepository.eliminar_definitivo(db, id_pagina)
                aplicadas.append(id_pagina)
            except (NotFoundError, ReglaPaginaError) as e:
                db.rollback()
                omitidas.append({"id": id_pagina, "motivo": getattr(e, "detail", None) or str(e)})
        return {"aplicadas": aplicadas, "omitidas": omitidas}

    # ── Secciones (siempre el borrador) ──
    @staticmethod
    def get_seccion(db: Session, id_pagina: int, id_seccion: int) -> Seccion:
        seccion = db.query(Seccion).filter(Seccion.id == id_seccion, Seccion.id_pagina == id_pagina).first()
        if not seccion:
            raise NotFoundError(f"Sección con ID {id_seccion} no encontrada en esta página")
        return seccion

    @staticmethod
    def agregar_seccion(
        db: Session,
        id_pagina: int,
        tipo: str,
        datos: dict,
        visible: bool,
        estilo: dict | None = None,
        posicion: int | None = None,
    ) -> Seccion:
        pagina = PaginaRepository.get_activa(db, id_pagina)
        actuales = sorted(pagina.secciones, key=lambda s: s.orden)
        if posicion is None or posicion > len(actuales):
            posicion = len(actuales)
        for i, s in enumerate(actuales):
            s.orden = i if i < posicion else i + 1
        seccion = Seccion(
            id_pagina=pagina.id, tipo=tipo, datos=datos, estilo=estilo or {}, visible=visible, orden=posicion
        )
        db.add(seccion)
        PaginaRepository._tocar(pagina)
        db.commit()
        db.refresh(seccion)
        return seccion

    @staticmethod
    def duplicar_seccion(db: Session, id_pagina: int, id_seccion: int) -> Seccion:
        original = PaginaRepository.get_seccion(db, id_pagina, id_seccion)
        PaginaRepository.get_activa(db, id_pagina)
        return PaginaRepository.agregar_seccion(
            db,
            id_pagina,
            original.tipo,
            dict(original.datos or {}),
            original.visible,
            dict(original.estilo or {}),
            posicion=original.orden + 1,
        )

    @staticmethod
    def actualizar_seccion(db: Session, id_pagina: int, id_seccion: int, cambios: dict) -> Seccion:
        seccion = PaginaRepository.get_seccion(db, id_pagina, id_seccion)
        PaginaRepository.get_activa(db, id_pagina)
        for clave, valor in cambios.items():
            setattr(seccion, clave, valor)
        PaginaRepository._tocar(seccion.pagina)
        db.commit()
        db.refresh(seccion)
        return seccion

    @staticmethod
    def reordenar(db: Session, id_pagina: int, ids: list[int]) -> Pagina:
        pagina = PaginaRepository.get_activa(db, id_pagina)
        actuales = {s.id: s for s in pagina.secciones}
        if len(ids) != len(set(ids)) or set(ids) != set(actuales):
            raise OrdenInvalidoError("La lista debe contener exactamente las secciones de la página, sin repetir.")
        for posicion, id_seccion in enumerate(ids):
            actuales[id_seccion].orden = posicion
        PaginaRepository._tocar(pagina)
        db.commit()
        db.expire(pagina)
        return pagina

    @staticmethod
    def eliminar_seccion(db: Session, id_pagina: int, id_seccion: int) -> None:
        seccion = PaginaRepository.get_seccion(db, id_pagina, id_seccion)
        pagina = PaginaRepository.get_activa(db, id_pagina)
        db.delete(seccion)
        db.flush()
        # Se compactan las posiciones para que el orden siga siendo 0..n-1.
        for posicion, s in enumerate(
            sorted((s for s in pagina.secciones if s.id != id_seccion), key=lambda x: x.orden)
        ):
            s.orden = posicion
        PaginaRepository._tocar(pagina)
        db.commit()

    @staticmethod
    def _tocar(pagina: Pagina) -> None:
        # onupdate solo salta si cambia una columna de la página misma.
        pagina.fecha_actualizacion = func.now()


class MenuRepository:
    """Menú «Más» de la barra (principal) y enlaces del pie. Sin fila para
    una ubicación, el frontend usa el menú de siempre."""

    @staticmethod
    def _fila(db: Session, ubicacion: str) -> SitioMenu | None:
        return (
            db.query(SitioMenu)
            .filter(SitioMenu.ubicacion == ubicacion, SitioMenu.id_agencia == id_agencia_sql())
            .order_by(SitioMenu.id)
            .first()
        )

    @staticmethod
    def config(db: Session) -> dict:
        resultado = {}
        for ubicacion in ("principal", "pie"):
            fila = MenuRepository._fila(db, ubicacion)
            resultado[ubicacion] = list(fila.items) if fila else None
        return resultado

    @staticmethod
    def guardar(db: Session, datos: dict) -> dict:
        ids = {i["id_pagina"] for items in datos.values() if items for i in items if i["tipo"] == "pagina"}
        if ids:
            existentes = {
                p.id for p in db.query(Pagina.id).filter(Pagina.id.in_(ids), Pagina.es_inicio.is_(False)).all()
            }
            faltan = ids - existentes
            if faltan:
                raise ReglaPaginaError(f"Páginas que no existen o no van en el menú: {sorted(faltan)}")
        for ubicacion, items in datos.items():
            fila = MenuRepository._fila(db, ubicacion)
            if items is None:
                if fila:
                    db.delete(fila)
                continue
            if fila is None:
                fila = SitioMenu(ubicacion=ubicacion)
                db.add(fila)
            fila.items = items
        db.flush()
        # Mantiene coherente el indicador "en el menú" de cada página (lo usa
        # el menú de siempre, GET /api/paginas/menu).
        config = MenuRepository.config(db)
        if config["principal"] is not None or config["pie"] is not None:
            en_menu = {i["id_pagina"] for items in config.values() if items for i in items if i["tipo"] == "pagina"}
            for p in db.query(Pagina).filter(Pagina.es_inicio.is_(False)).all():
                p.en_menu = p.id in en_menu
        db.commit()
        return config

    @staticmethod
    def publicos(db: Session) -> dict:
        config = MenuRepository.config(db)
        ids = {i["id_pagina"] for items in config.values() if items for i in items if i["tipo"] == "pagina"}
        paginas = {p.id: p for p in db.query(Pagina).filter(Pagina.id.in_(ids)).all()} if ids else {}
        resultado = {}
        for ubicacion, items in config.items():
            if items is None:
                resultado[ubicacion] = None
                continue
            enlaces = []
            for item in items:
                if item["tipo"] == "fijo":
                    ruta = ENLACES_FIJOS.get(item.get("clave"))
                    if ruta:
                        enlaces.append({"etiqueta": item.get("etiqueta", ""), "url": ruta, "clave": item["clave"]})
                    continue
                pagina = paginas.get(item.get("id_pagina"))
                # Solo páginas publicadas: ni ocultas, ni borradores, ni en la papelera.
                if pagina and pagina.estado == "publicada" and PaginaRepository.es_publica(pagina):
                    enlaces.append(
                        {"etiqueta": item.get("etiqueta") or pagina.titulo, "url": f"/p/{pagina.slug}", "clave": None}
                    )
            resultado[ubicacion] = enlaces
        return resultado


class MedioRepository:
    @staticmethod
    def listar(db: Session, limite: int = 200) -> list[Medio]:
        return (
            db.query(Medio)
            .filter(Medio.id_agencia == id_agencia_sql())
            .order_by(Medio.fecha_creacion.desc(), Medio.id.desc())
            .limit(limite)
            .all()
        )

    @staticmethod
    def get(db: Session, id_medio: int) -> Medio:
        medio = db.query(Medio).filter(Medio.id == id_medio).first()
        if not medio:
            raise NotFoundError(f"Imagen con ID {id_medio} no encontrada")
        return medio

    @staticmethod
    def crear(db: Session, **datos) -> Medio:
        medio = Medio(**datos)
        db.add(medio)
        db.commit()
        db.refresh(medio)
        return medio

    @staticmethod
    def actualizar_alt(db: Session, id_medio: int, alt: str) -> Medio:
        medio = MedioRepository.get(db, id_medio)
        medio.alt = alt
        db.commit()
        db.refresh(medio)
        return medio

    @staticmethod
    def eliminar(db: Session, id_medio: int) -> Medio:
        medio = MedioRepository.get(db, id_medio)
        db.delete(medio)
        db.commit()
        return medio
