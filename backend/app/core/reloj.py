"""Reloj inyectable del negocio SaaS (suscripciones, pruebas, gracia).

`ahora()` devuelve la hora actual en UTC SIN zona (así se guardan las fechas
en la BD). Las pruebas la fijan con `fijar(datetime)` para simular el paso
de los días (criterio de aceptación de docs/SAAS-PRODUCTO.md §6) y la
liberan con `fijar(None)`.
"""

from __future__ import annotations

from datetime import UTC, datetime

_fija: datetime | None = None


def ahora() -> datetime:
    return _fija if _fija is not None else datetime.now(UTC).replace(tzinfo=None)


def fijar(momento: datetime | None) -> None:
    global _fija
    if momento is not None and momento.tzinfo is not None:
        momento = momento.astimezone(UTC).replace(tzinfo=None)
    _fija = momento
