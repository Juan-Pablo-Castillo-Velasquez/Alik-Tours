// Fechas del constructor: el backend guarda UTC sin zona.

export const formatoFecha = (iso: string | null | undefined) => {
  if (!iso) return "";
  const fecha = new Date(/[zZ]|[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`);
  return new Intl.DateTimeFormat("es-CO", { dateStyle: "medium", timeStyle: "short" }).format(fecha);
};

