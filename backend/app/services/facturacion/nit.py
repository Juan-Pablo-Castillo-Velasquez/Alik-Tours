"""Dígito de verificación (DV) del NIT colombiano.

Algoritmo de módulo 11 con los pesos 3, 7, 13, 17, 19, 23, 29, 37, 41, 43,
47, 53, 59, 67 y 71, aplicados de derecha a izquierda. Si el residuo es 0
o 1, el DV es el mismo residuo; si no, es 11 menos el residuo. La misma
lógica vive en el frontend (alecktourfrondend/src/app/utils/nit.ts).
"""

PESOS = (3, 7, 13, 17, 19, 23, 29, 37, 41, 43, 47, 53, 59, 67, 71)


def limpiar_nit(nit: str | None) -> str:
    return "".join(c for c in (nit or "") if c.isdigit())


def calcular_dv(nit: str) -> int:
    numero = limpiar_nit(nit)
    if not numero or len(numero) > len(PESOS):
        raise ValueError("El NIT debe tener entre 1 y 15 dígitos")
    suma = sum(int(d) * PESOS[i] for i, d in enumerate(reversed(numero)))
    residuo = suma % 11
    return residuo if residuo in (0, 1) else 11 - residuo


def dv_valido(nit: str, dv: str | int | None) -> bool:
    try:
        return dv is not None and str(dv).strip() != "" and calcular_dv(nit) == int(str(dv).strip())
    except ValueError:
        return False
