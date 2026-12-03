import { ICONOS_SECCION } from "./iconos";

export function IconoSeccion({ nombre, className }: { nombre: unknown; className?: string }) {
  const icono = typeof nombre === "string" ? ICONOS_SECCION[nombre] : undefined;
  if (!icono) return null;
  const { Icono } = icono;
  return <Icono aria-hidden="true" className={className} />;
}
