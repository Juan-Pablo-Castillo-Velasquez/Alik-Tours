"""Crea una cuenta de plataforma (rol superadmin, sin agencia).

El superadmin ve y gestiona todas las agencias (/api/plataforma/agencias) e
inicia sesión desde el sitio de cualquier agencia. No hay endpoint para
crear el primero: se crea con este script.

Uso (la contraseña se pide por consola, nunca va en la línea de comandos):
    DATABASE_URL=postgresql://... python scripts/crear_superadmin.py --correo plataforma@ejemplo.com
"""

import argparse
import getpass
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from app.core.database import SessionLocal  # noqa: E402
from app.schemas.user_schema import MENSAJE_PASSWORD, _validar_password  # noqa: E402
from app.services.plataforma_service import ConflictoAgencia, crear_superadmin  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--correo", required=True)
    parser.add_argument("--usuario", default=None, help="nombre de usuario (por defecto, el del correo)")
    args = parser.parse_args()

    password = os.getenv("SUPERADMIN_PASSWORD") or getpass.getpass("Contraseña: ")
    try:
        _validar_password(password)
    except ValueError:
        sys.exit(MENSAJE_PASSWORD)

    db = SessionLocal()
    try:
        usuario = crear_superadmin(db, args.correo.strip().lower(), password, args.usuario)
    except ConflictoAgencia as e:
        sys.exit(str(e))
    finally:
        db.close()
    print(f"Cuenta de plataforma creada: {usuario.correo_electronico} (id {usuario.id_usuario}).")


if __name__ == "__main__":
    main()
