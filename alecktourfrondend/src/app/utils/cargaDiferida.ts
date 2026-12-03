import { useEffect, useState } from "react";

/**
 * Carga en segundo plano: lo que no hace falta para pintar la primera
 * pantalla (guía, lector de voz, panel de accesibilidad, folleto de
 * bienvenida, secciones bajas del inicio) se descarga cuando el navegador
 * queda libre, no antes. Así el paquete inicial es más liviano y el LCP
 * llega antes.
 */
type ConIdle = Window & {
  requestIdleCallback?: (cb: () => void, opciones?: { timeout: number }) => number;
  cancelIdleCallback?: (id: number) => void;
};

/** Ejecuta `tarea` cuando el navegador está libre (máx. `timeout` ms). Devuelve cómo cancelarla. */
export function enReposo(tarea: () => void, timeout = 2500): () => void {
  if (typeof window === "undefined") return () => {};
  const w = window as ConIdle;
  if (w.requestIdleCallback) {
    const id = w.requestIdleCallback(tarea, { timeout });
    return () => w.cancelIdleCallback?.(id);
  }
  const id = window.setTimeout(tarea, Math.min(timeout, 1200));
  return () => window.clearTimeout(id);
}

/** true cuando el navegador quedó libre por primera vez tras montar. */
export function useEnReposo(timeout = 2500): boolean {
  const [listo, setListo] = useState(false);
  useEffect(() => enReposo(() => setListo(true), timeout), [timeout]);
  return listo;
}

/** true desde la primera vez que `condicion` es verdadera (y se queda así). */
export function useAlgunaVez(condicion: boolean): boolean {
  const [vez, setVez] = useState(condicion);
  useEffect(() => {
    if (condicion) setVez(true);
  }, [condicion]);
  return vez || condicion;
}
