import { useEffect, useState } from "react";
import { agenciaActual } from "../api/v1/agencia";
import { saasService, type FuncionesAgencia } from "../services/saas.service";

// GET /api/agencia/funciones (público) para el SITIO de la agencia: marca de
// la plataforma en el pie, franja "Sitio en periodo de prueba" y datos que
// solo son de Alik Tours (agencia 1). Una sola petición por agencia y visita.
const cache = new Map<string, Promise<FuncionesAgencia | null>>();
// Respuestas ya resueltas: los componentes que montan después (al navegar)
// arrancan con el dato y no parpadean.
const resueltas = new Map<string, FuncionesAgencia | null>();

/** Slug de la agencia 1 (la migración multi-agencia la crea con este slug). */
export const SLUG_AGENCIA_FUNDADORA = "aliktours";

function cargar(): Promise<FuncionesAgencia | null> {
  const clave = agenciaActual() ?? "";
  let p = cache.get(clave);
  if (!p) {
    p = saasService
      .funciones()
      .catch(() => null)
      .then((f) => {
        resueltas.set(clave, f);
        return f;
      });
    cache.set(clave, p);
  }
  return p;
}

/** Solo para pruebas. */
export function limpiarCacheFunciones(): void {
  cache.clear();
  resueltas.clear();
}

/** null mientras carga o si el backend no la expone (entonces el sitio se ve como siempre). */
export function useFuncionesAgencia(): FuncionesAgencia | null {
  return useEstadoFunciones().datos;
}

interface EstadoFunciones {
  datos: FuncionesAgencia | null;
  /** true hasta que /api/agencia/funciones responde (o falla). */
  cargando: boolean;
}

function useEstadoFunciones(): EstadoFunciones {
  const [estado, setEstado] = useState<EstadoFunciones>(() => {
    const clave = agenciaActual() ?? "";
    return resueltas.has(clave) ? { datos: resueltas.get(clave) ?? null, cargando: false } : { datos: null, cargando: true };
  });
  useEffect(() => {
    let vivo = true;
    void cargar().then((f) => vivo && setEstado({ datos: f, cargando: false }));
    return () => {
      vivo = false;
    };
  }, []);
  return estado;
}

// ─── Módulos del plan en el sitio público ────────────────────────────────────
// Vuelos, Comunidad y Corporativo son módulos del plan (docs/API-SAAS.md
// §2.3): si el plan de la agencia no los incluye, el sitio no los ofrece
// (menú, pie, buscador, secciones del inicio) y sus rutas muestran "Esta
// sección no está disponible". Al visitante nunca se le habla de planes.

export type ModuloSitio = "vuelos" | "comunidad" | "corporativo";

const FUNCION_DE_MODULO: Record<ModuloSitio, string> = {
  vuelos: "modulo_vuelos",
  comunidad: "modulo_comunidad",
  corporativo: "modulo_empresas",
};

const RUTAS_DE_MODULO: [string, ModuloSitio][] = [
  ["/vuelos", "vuelos"],
  ["/comunidad", "comunidad"],
  ["/corporate", "corporativo"],
];

/** Módulo del plan al que pertenece una ruta del sitio (o null si es de todos). */
export function moduloDeRuta(url: string): ModuloSitio | null {
  const ruta = url.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  const par = RUTAS_DE_MODULO.find(([base]) => ruta === base || ruta.startsWith(`${base}/`));
  return par ? par[1] : null;
}

/** Sin agencia en la URL (o la agencia 1): se asume el sitio de siempre. */
function urlEsDeFundadora(): boolean {
  const slug = agenciaActual();
  return !slug || slug === SLUG_AGENCIA_FUNDADORA;
}

/**
 * Decide si el sitio ofrece un módulo. Con la respuesta: lo que diga el plan
 * (una clave ausente cuenta como incluida). Sin respuesta (error): sí, como
 * siempre. Mientras carga: sí para la agencia 1 y no para las demás, así el
 * sitio de otra agencia no muestra y luego esconde enlaces (parpadeo).
 */
export function moduloIncluido(modulo: ModuloSitio, estado: EstadoFunciones, fundadora = urlEsDeFundadora()): boolean {
  if (estado.cargando) return fundadora;
  if (!estado.datos) return true;
  return estado.datos.funciones?.[FUNCION_DE_MODULO[modulo]] !== false;
}

export interface ModulosSitio {
  cargando: boolean;
  incluye: (modulo: ModuloSitio) => boolean;
  /** ¿Se puede enlazar esta ruta en el sitio? */
  rutaDisponible: (url: string) => boolean;
}

export function useModulosSitio(): ModulosSitio {
  const estado = useEstadoFunciones();
  const incluye = (modulo: ModuloSitio) => moduloIncluido(modulo, estado);
  return {
    cargando: estado.cargando,
    incluye,
    rutaDisponible: (url: string) => {
      const modulo = moduloDeRuta(url);
      return !modulo || incluye(modulo);
    },
  };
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
