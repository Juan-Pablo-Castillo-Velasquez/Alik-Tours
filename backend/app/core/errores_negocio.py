"""Errores de negocio con código estable para el frontend.

La respuesta mantiene `detail` (texto para mostrar, como todas las demás
rutas) y agrega `codigo` y los datos extra AL MISMO NIVEL:

    403 {"detail": "Tu plan Inicial permite 30 productos. ...",
         "codigo": "limite_plan", "clave": "max_productos",
         "limite": 30, "uso": 30, "plan": "inicial"}

Catálogo de códigos: docs/API-SAAS.md §0.
"""

from __future__ import annotations

from fastapi import Request
from fastapi.responses import JSONResponse


class ErrorNegocio(Exception):
    def __init__(self, status_code: int, codigo: str, mensaje: str, **extra):
        super().__init__(mensaje)
        self.status_code = status_code
        self.codigo = codigo
        self.mensaje = mensaje
        self.extra = extra

    def contenido(self) -> dict:
        return {"detail": self.mensaje, "codigo": self.codigo, **self.extra}


async def manejar_error_negocio(_request: Request, exc: ErrorNegocio) -> JSONResponse:
    return JSONResponse(status_code=exc.status_code, content=exc.contenido())
