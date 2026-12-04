import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { estadoHttp } from "../api/v1/api";
import { saasService, type MiSuscripcion } from "../services/saas.service";

// Suscripción de la agencia del panel (GET /api/mi-suscripcion, docs/API-SAAS.md §5).
// Una sola consulta para el banner, el bloqueo por suspensión, el asistente y
// "Mi plan". Sin suscripción (agencia fundadora, 404, o un empleado que no
// puede verla: 403) el panel funciona como siempre, sin banner ni bloqueo.

interface Valor {
  suscripcion: MiSuscripcion | null;
  cargando: boolean;
  recargar: () => Promise<void>;
  /** Reemplaza el estado con la respuesta de una acción (cambiar plan, cancelar…). */
  actualizar: (s: MiSuscripcion) => void;
}

const SuscripcionContext = createContext<Valor>({
  suscripcion: null,
  cargando: false,
  recargar: async () => {},
  actualizar: () => {},
});

export function SuscripcionProvider({ activo, children }: { activo: boolean; children: ReactNode }) {
  const [suscripcion, setSuscripcion] = useState<MiSuscripcion | null>(null);
  const [cargando, setCargando] = useState(activo);

  const recargar = useCallback(async () => {
    if (!activo) return;
    setCargando(true);
    try {
      setSuscripcion(await saasService.miSuscripcion());
    } catch (e) {
      // 404/403: sin suscripción que mostrar. Errores de red: se deja lo que había.
      const status = estadoHttp(e);
      if (status === 404 || status === 403 || status === 401) setSuscripcion(null);
    } finally {
      setCargando(false);
    }
  }, [activo]);

  useEffect(() => {
    void recargar();
  }, [recargar]);

  return (
    <SuscripcionContext.Provider value={{ suscripcion, cargando, recargar, actualizar: setSuscripcion }}>
      {children}
    </SuscripcionContext.Provider>
  );
}

export const useSuscripcion = () => useContext(SuscripcionContext);

/** Módulos que siguen abiertos con la agencia suspendida o cancelada (§2.1 y SAAS-PRODUCTO 2.2). */
export const MODULOS_PERMITIDOS_SUSPENDIDA = ["suscripcion", "mi-cuenta", "plataforma"] as const;

export function estaBloqueada(s: MiSuscripcion | null): boolean {
  return !!s && !s.es_fundador && (s.estado === "suspendida" || s.estado === "cancelada");
}
