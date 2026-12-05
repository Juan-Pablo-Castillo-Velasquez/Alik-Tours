import { useEffect, useState } from "react";
import { agenciaActual } from "../api/v1/agencia";
import { saasService, type FuncionesAgencia } from "../services/saas.service";

// GET /api/agencia/funciones (público) para el SITIO de la agencia: marca de
// la plataforma en el pie, franja "Sitio en periodo de prueba" y datos que
// solo son de Alik Tours (agencia 1). Una sola petición por agencia y visita.
const cache = new Map<string, Promise<FuncionesAgencia | null>>();

/** Slug de la agencia 1 (la migración multi-agencia la crea con este slug). */
export const SLUG_AGENCIA_FUNDADORA = "aliktours";

function cargar(): Promise<FuncionesAgencia | null> {
  const clave = agenciaActual() ?? "";
  let p = cache.get(clave);
  if (!p) {
    p = saasService.funciones().catch(() => null);
    cache.set(clave, p);
  }
  return p;
}

/** Solo para pruebas. */
export function limpiarCacheFunciones(): void {
  cache.clear();
}

/** null mientras carga o si el backend no la expone (entonces el sitio se ve como siempre). */
export function useFuncionesAgencia(): FuncionesAgencia | null {
  const [datos, setDatos] = useState<FuncionesAgencia | null>(null);
  useEffect(() => {
    let vivo = true;
    void cargar().then((f) => vivo && setDatos(f));
    return () => {
      vivo = false;
    };
  }, []);
  return datos;
}

/** ¿El sitio es el de Alik Tours (agencia 1)? Sin dato se asume que sí (comportamiento anterior). */
export function esAgenciaFundadora(f: FuncionesAgencia | null): boolean {
  return !f || f.slug === SLUG_AGENCIA_FUNDADORA;
}

// Con la agencia suspendida o cancelada estas rutas siguen abiertas: el panel
// (Mi plan para pagar), la verificación y recuperación de cuenta, y las
// páginas de la plataforma.
const RUTAS_ABIERTAS_SUSPENDIDA = ["/admin", "/verify", "/reset-password", "/para-agencias", "/registro-agencia", "/terminos-plataforma", "/tratamiento-datos-plataforma"];

export function sitioFueraDeLinea(estado: string | undefined, pathname: string): boolean {
  if (estado !== "suspendida" && estado !== "cancelada") return false;
  return !RUTAS_ABIERTAS_SUSPENDIDA.some((r) => pathname === r || pathname.startsWith(`${r}/`));
}
