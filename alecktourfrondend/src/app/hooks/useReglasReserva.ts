import { useEffect, useState } from "react";
import { apiFetch } from "../api/v1/api";

/**
 * Hasta qué fecha se puede empezar un viaje reservado en línea.
 * La agencia lo configura en Configuración (por defecto 150 días, unos 5
 * meses); los calendarios del sitio lo usan como fecha máxima para que el
 * cliente no elija un viaje a años vista que luego el servidor rechaza.
 */
export interface ReglasReserva {
  anticipacion_max_dias: number;
  /** "5 meses", "3 meses", "45 días"… */
  plazo: string;
  /** AAAA-MM-DD */
  fecha_maxima_inicio: string;
}

const DIAS_POR_DEFECTO = 150;

function sumarDias(dias: number): string {
  const d = new Date();
  d.setDate(d.getDate() + dias);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export const REGLAS_POR_DEFECTO: ReglasReserva = {
  anticipacion_max_dias: DIAS_POR_DEFECTO,
  plazo: "5 meses",
  fecha_maxima_inicio: sumarDias(DIAS_POR_DEFECTO),
};

let enCurso: Promise<ReglasReserva> | null = null;

export function cargarReglasReserva(): Promise<ReglasReserva> {
  enCurso ??= apiFetch<ReglasReserva>("/reservas/reglas").catch(() => {
    enCurso = null; // reintenta la próxima vez
    return REGLAS_POR_DEFECTO;
  });
  return enCurso;
}

/** Solo para pruebas. */
export function _reiniciarReglasReserva() {
  enCurso = null;
}

export function useReglasReserva(): ReglasReserva {
  const [reglas, setReglas] = useState<ReglasReserva>(REGLAS_POR_DEFECTO);
  useEffect(() => {
    let vivo = true;
    cargarReglasReserva().then((r) => {
      if (vivo && r?.fecha_maxima_inicio) setReglas(r);
    });
    return () => {
      vivo = false;
    };
  }, []);
  return reglas;
}

/** ¿La fecha (AAAA-MM-DD) cae después del tope para empezar un viaje? */
export function fueraDePlazo(fecha: string | null | undefined, reglas: ReglasReserva): boolean {
  return !!fecha && fecha > reglas.fecha_maxima_inicio;
}
