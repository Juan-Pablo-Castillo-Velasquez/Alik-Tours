import type { EstadoReembolso } from "../../../services/reembolso.service";

export const ETIQUETA_ESTADO_REEMBOLSO: Record<EstadoReembolso, string> = {
  pendiente: "Por devolver",
  procesando: "En proceso",
  completado: "Devuelto",
  fallido: "Falló",
};

export const COLOR_ESTADO_REEMBOLSO: Record<EstadoReembolso, string> = {
  pendiente: "bg-[#C9A227]/15 text-[#7A5F08] dark:text-[#E3C55A]",
  procesando: "bg-[#C9A227]/15 text-[#7A5F08] dark:text-[#E3C55A]",
  completado: "bg-success/10 text-success",
  fallido: "bg-destructive/10 text-destructive",
};

export const pesos = (n: number) => `$${Math.round(n).toLocaleString("es-CO")}`;

/** Valida el formulario de reembolso. Devuelve el mensaje de error o null. */
export function validarReembolso(
  tipo: "total" | "parcial",
  montoTexto: string,
  motivo: string,
  disponible: number,
): string | null {
  if (disponible <= 0) return "Este pago ya no tiene saldo por reembolsar.";
  if (motivo.trim().length < 5) return "Escribe el motivo (mínimo 5 caracteres).";
  if (tipo === "parcial") {
    const monto = Number(montoTexto.replace(/[^\d]/g, ""));
    if (!monto || monto <= 0) return "Escribe el monto a reembolsar.";
    if (monto > disponible) return `El monto supera lo disponible (${pesos(disponible)}).`;
  }
  return null;
}
