import { apiFetch } from "../api/v1/api";

// Espejo de ReembolsoResponse / ResumenReembolsoPago (backend/app/schemas/reserva_schema.py).
export type EstadoReembolso = "pendiente" | "procesando" | "completado" | "fallido";

export interface Reembolso {
  id_reembolso: number;
  id_pago: number;
  id_reserva: number;
  monto: number;
  motivo: string;
  estado: EstadoReembolso;
  referencia_externa: string | null;
  fecha_creacion: string | null;
  fecha_resolucion: string | null;
}

export interface ResumenReembolsoPago {
  id_pago: number;
  monto_pago: number;
  reembolsado: number;
  disponible: number;
  reembolsos: Reembolso[];
}

// Solo admin (require_admin en pago_pasarela_route.py).
export const reembolsoService = {
  listar: (estado?: EstadoReembolso) =>
    apiFetch<Reembolso[]>(`/reembolsos?limit=200${estado ? `&estado=${estado}` : ""}`),
  resumenDePago: (idPago: number) => apiFetch<ResumenReembolsoPago>(`/pagos/${idPago}/reembolsos`),
  /** Sin monto = todo lo que queda por reembolsar (reembolso total). */
  crear: (idPago: number, datos: { motivo: string; monto?: number }) =>
    apiFetch<Reembolso>(`/pagos/${idPago}/reembolsos`, { method: "POST", body: datos }),
  /** Devuelve el dinero: por Stripe, o con la referencia de la transferencia. */
  ejecutar: (idReembolso: number, referencia?: string) =>
    apiFetch<Reembolso>(`/reembolsos/${idReembolso}/ejecutar`, {
      method: "POST",
      body: referencia ? { referencia } : {},
    }),
};
