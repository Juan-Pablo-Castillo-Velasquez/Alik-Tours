// Vencimiento de las reservas pendientes sin pago (el backend las cancela
// solas al llegar a `expira_en`, ver app/services/ciclo_pago.py). Aquí solo
// se formatea el aviso "Vence el … si no se paga" para el cliente.

/** Fecha y hora legibles en Colombia, p. ej. "3 de diciembre, 10:30 a. m.". */
export function formatearVencimiento(expiraEn: string, zona = "America/Bogota"): string {
  return new Date(expiraEn).toLocaleString("es-CO", {
    day: "numeric",
    month: "long",
    hour: "numeric",
    minute: "2-digit",
    timeZone: zona,
  });
}

/**
 * Texto del aviso o null si no aplica: solo reservas pendientes, con
 * vencimiento, que todavía no tienen todo pagado.
 */
export function avisoVencimiento(
  reserva: { estado?: string | null; expira_en?: string | null; saldo_pendiente?: number | null },
  ahora: Date = new Date(),
): string | null {
  if (reserva.estado !== "pendiente" || !reserva.expira_en) return null;
  if (reserva.saldo_pendiente != null && Number(reserva.saldo_pendiente) <= 0) return null;
  const vence = new Date(reserva.expira_en);
  if (Number.isNaN(vence.getTime())) return null;
  if (vence.getTime() <= ahora.getTime()) return "Esta reserva venció por falta de pago.";
  return `Vence el ${formatearVencimiento(reserva.expira_en)} si no se paga.`;
}
