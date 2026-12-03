"""Acceso a datos del constructor de sitio (identidad, páginas, secciones).

Multi-agencia: cada agencia tiene su sitio. El filtro central
(app/core/agencia.py) restringe todas estas consultas a la agencia de la
petición; la identidad además se busca explícitamente por agencia.
"""

import re
import unicodedata

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.agencia import id_agencia_sql
from app.core.exceptions import NotFoundError
from app.models.sitio_model import Pagina, Seccion, SitioConfig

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


class PaginaRepository:
    # ── Lectura ──
    @staticmethod
    def listar(db: Session) -> list[tuple[Pagina, int]]:
        conteo = (
            db.query(Seccion.id_pagina, func.count(Seccion.id).label("total")).group_by(Seccion.id_pagina).subquery()
        )
        filas = (
            db.query(Pagina, func.coalesce(conteo.c.total, 0))
            .outerjoin(conteo, conteo.c.id_pagina == Pagina.id)
            .order_by(Pagina.es_inicio.desc(), Pagina.orden_menu.asc(), Pagina.titulo.asc())
            .all()
        )
        return [(p, int(total)) for p, total in filas]

    @staticmethod
    def get(db: Session, id_pagina: int) -> Pagina:
        pagina = db.query(Pagina).filter(Pagina.id == id_pagina).first()
        if not pagina:
            raise NotFoundError(f"Página con ID {id_pagina} no encontrada")
        return pagina

    @staticmethod
    def get_publicada(db: Session, slug: str) -> Pagina | None:
        return db.query(Pagina).filter(Pagina.slug == slug, Pagina.estado == "publicada").first()

    @staticmethod
    def get_inicio(db: Session) -> Pagina | None:
        return db.query(Pagina).filter(Pagina.es_inicio.is_(True)).first()

    @staticmethod
    def menu(db: Session) -> list[Pagina]:
        return (
            db.query(Pagina)
            .filter(Pagina.estado == "publicada", Pagina.en_menu.is_(True), Pagina.es_inicio.is_(False))
            .order_by(Pagina.orden_menu.asc(), Pagina.titulo.asc())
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
        slug, n = base, 2
        while not PaginaRepository._slug_libre(db, slug):
            sufijo = f"-{n}"
            slug = f"{base[: 80 - len(sufijo)]}{sufijo}"
            n += 1
        return slug

    @staticmethod
    def crear(db: Session, datos: dict) -> Pagina:
        slug = datos.pop("slug", None)
        if slug:
            if not PaginaRepository._slug_libre(db, slug):
                raise SlugEnUsoError(f"Ya existe una página con la dirección /p/{slug}")
        else:
            slug = PaginaRepository._slug_disponible(db, generar_slug(datos["titulo"]))
        pagina = Pagina(**datos, slug=slug, es_inicio=False)
        db.add(pagina)
        db.commit()
        db.refresh(pagina)
        return pagina

    @staticmethod
    def actualizar(db: Session, id_pagina: int, cambios: dict) -> Pagina:
        pagina = PaginaRepository.get(db, id_pagina)
        if pagina.es_inicio:
            if "slug" in cambios and cambios["slug"] != pagina.slug:
                raise ReglaPaginaError("La dirección de la página de inicio no se puede cambiar.")
            if "estado" in cambios and cambios["estado"] != "publicada":
                raise ReglaPaginaError("La página de inicio siempre está publicada.")
            if cambios.get("en_menu"):
                raise ReglaPaginaError("La página de inicio ya tiene su propio enlace: no se agrega al menú.")
        if "slug" in cambios and not PaginaRepository._slug_libre(db, cambios["slug"], excluir_id=id_pagina):
            raise SlugEnUsoError(f"Ya existe una página con la dirección /p/{cambios['slug']}")
        for clave, valor in cambios.items():
            setattr(pagina, clave, valor)
        db.commit()
        db.refresh(pagina)
        return pagina

    @staticmethod
    def duplicar(db: Session, id_pagina: int) -> Pagina:
        original = PaginaRepository.get(db, id_pagina)
        copia = Pagina(
            slug=PaginaRepository._slug_disponible(db, f"{original.slug[:74]}-copia"),
            titulo=f"{original.titulo[:111]} (copia)",
            descripcion_seo=original.descripcion_seo,
            estado="borrador",
            en_menu=False,
            orden_menu=original.orden_menu,
            es_inicio=False,
            id_agencia=original.id_agencia,
        )
        db.add(copia)
        db.flush()
        for s in original.secciones:
            db.add(Seccion(id_pagina=copia.id, tipo=s.tipo, orden=s.orden, visible=s.visible, datos=dict(s.datos)))
        db.commit()
        db.refresh(copia)
        return copia

    @staticmethod
    def eliminar(db: Session, id_pagina: int) -> None:
        pagina = PaginaRepository.get(db, id_pagina)
        if pagina.es_inicio:
            raise ReglaPaginaError("La página de inicio no se puede eliminar.")
        db.delete(pagina)
        db.commit()

    # ── Secciones ──
    @staticmethod
    def get_seccion(db: Session, id_pagina: int, id_seccion: int) -> Seccion:
        seccion = db.query(Seccion).filter(Seccion.id == id_seccion, Seccion.id_pagina == id_pagina).first()
        if not seccion:
            raise NotFoundError(f"Sección con ID {id_seccion} no encontrada en esta página")
        return seccion

    @staticmethod
    def agregar_seccion(db: Session, id_pagina: int, tipo: str, datos: dict, visible: bool) -> Seccion:
        pagina = PaginaRepository.get(db, id_pagina)
        ultimo = db.query(func.max(Seccion.orden)).filter(Seccion.id_pagina == pagina.id).scalar()
        seccion = Seccion(
            id_pagina=pagina.id,
            tipo=tipo,
            datos=datos,
            visible=visible,
            orden=(ultimo + 1 if ultimo is not None else 0),
        )
        db.add(seccion)
        PaginaRepository._tocar(pagina)
        db.commit()
        db.refresh(seccion)
        return seccion

    @staticmethod
    def actualizar_seccion(db: Session, id_pagina: int, id_seccion: int, cambios: dict) -> Seccion:
        seccion = PaginaRepository.get_seccion(db, id_pagina, id_seccion)
        for clave, valor in cambios.items():
            setattr(seccion, clave, valor)
        PaginaRepository._tocar(seccion.pagina)
        db.commit()
        db.refresh(seccion)
        return seccion

    @staticmethod
    def reordenar(db: Session, id_pagina: int, ids: list[int]) -> Pagina:
        pagina = PaginaRepository.get(db, id_pagina)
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
        pagina = seccion.pagina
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
