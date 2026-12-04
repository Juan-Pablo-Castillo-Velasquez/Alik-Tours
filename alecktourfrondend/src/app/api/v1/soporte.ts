// "Entrar como soporte" (docs/SAAS-PRODUCTO.md 4.2): el superadmin abre el
// panel de una agencia con una sesión de soporte aparte (token propio, 60 min,
// auditada). Vive en sessionStorage: solo afecta a ESTA pestaña, y la sesión
// normal del superadmin (localStorage) queda intacta para cuando salga.

export const CLAVE_SOPORTE = "sesion-soporte";
export const EVENTO_SOPORTE = "soporte:cambio";

export interface ModoSoporte {
  slug: string;
  agencia: string;
  /** Quién entra (se muestra en el banner fijo). */
  operador: string;
  token?: string | null;
  /** ISO; sin valor se asume 60 minutos desde el inicio. */
  expira_en?: string | null;
  inicio: string;
  /** Id de la sesión de soporte en el backend (para cerrarla). */
  id_sesion?: number | null;
  solo_lectura?: boolean;
}

const DURACION_MS = 60 * 60 * 1000;

function vence(m: ModoSoporte): number {
  // La API da fechas UTC sin zona ("2026-12-02T16:00:00").
  const iso = m.expira_en && !/([zZ]|[+-]\d\d:?\d\d)$/.test(m.expira_en) ? `${m.expira_en}Z` : m.expira_en;
  const fin = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(fin) ? fin : Date.parse(m.inicio) + DURACION_MS;
}

/** Sesión de soporte vigente de esta pestaña, o null (y la limpia si venció). */
export function modoSoporte(ahora = Date.now()): ModoSoporte | null {
  let crudo: string | null;
  try {
    crudo = sessionStorage.getItem(CLAVE_SOPORTE);
  } catch {
    return null;
  }
  if (!crudo) return null;
  try {
    const m = JSON.parse(crudo) as ModoSoporte;
    if (!m?.slug || !m.inicio || vence(m) <= ahora) {
      salirModoSoporte();
      return null;
    }
    return m;
  } catch {
    salirModoSoporte();
    return null;
  }
}

/** Token a usar en lugar del de la sesión normal, si hay soporte vigente. */
export function tokenSoporte(): string | null {
  return modoSoporte()?.token ?? null;
}

export function entrarModoSoporte(m: Omit<ModoSoporte, "inicio"> & { inicio?: string }): void {
  const datos: ModoSoporte = { ...m, inicio: m.inicio ?? new Date().toISOString() };
  sessionStorage.setItem(CLAVE_SOPORTE, JSON.stringify(datos));
  // La agencia de la pestaña (cabecera X-Agencia, ver agencia.ts).
  sessionStorage.setItem("agencia", m.slug);
  window.dispatchEvent(new Event(EVENTO_SOPORTE));
}

export function salirModoSoporte(): void {
  try {
    sessionStorage.removeItem(CLAVE_SOPORTE);
    sessionStorage.removeItem("agencia");
  } catch {
    // sin sessionStorage: nada que limpiar
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENTO_SOPORTE));
}

/** Minutos que le quedan a la sesión de soporte (redondeo hacia arriba). */
export function minutosRestantes(m: ModoSoporte, ahora = Date.now()): number {
  return Math.max(0, Math.ceil((vence(m) - ahora) / 60000));
}
