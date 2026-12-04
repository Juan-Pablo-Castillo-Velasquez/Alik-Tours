// Fechas de la API del SaaS: UTC sin zona ("2026-12-16T05:30:00",
// docs/API-SAAS.md). Se muestran en hora de Colombia.

export function aFecha(iso?: string | null): Date | null {
  if (!iso) return null;
  const conZona = /([zZ]|[+-]\d\d:?\d\d)$/.test(iso) || /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : `${iso}Z`;
  const d = new Date(conZona);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "16/12" */
export function diaMes(iso?: string | null): string {
  const d = aFecha(iso);
  if (!d) return "";
  // Se arma a mano: algunos motores ignoran "2-digit" con es-CO.
  const partes = new Intl.DateTimeFormat("en-US", { day: "numeric", month: "numeric", timeZone: "America/Bogota" }).formatToParts(d);
  const v = (t: string) => (partes.find((p) => p.type === t)?.value ?? "").padStart(2, "0");
  return `${v("day")}/${v("month")}`;
}

/** "16 de diciembre de 2026" */
export function fechaLarga(iso?: string | null): string {
  const d = aFecha(iso);
  return d ? d.toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Bogota" }) : "—";
}

/** "2 dic 2026, 10:00 a. m." */
export function fechaHora(iso?: string | null): string {
  const d = aFecha(iso);
  return d
    ? d.toLocaleString("es-CO", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Bogota" })
    : "—";
}

/** Días (hacia arriba) desde ahora hasta la fecha; null sin fecha. */
export function diasHasta(iso?: string | null, ahora = Date.now()): number | null {
  const d = aFecha(iso);
  return d ? Math.ceil((d.getTime() - ahora) / 86_400_000) : null;
}
