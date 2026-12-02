import type { EstadoPagina } from "../../../services/sitio.service";

const ESTILOS: Record<EstadoPagina, { etiqueta: string; clase: string }> = {
  publicada: { etiqueta: "Publicada", clase: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" },
  borrador: { etiqueta: "Borrador", clase: "bg-muted text-muted-foreground" },
  oculta: { etiqueta: "Oculta", clase: "bg-[#C9A227]/15 text-[#7A5F08] dark:text-[#E3C55A]" },
};

export default function EstadoPaginaBadge({ estado }: { estado: EstadoPagina }) {
  const e = ESTILOS[estado] ?? ESTILOS.borrador;
  return <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${e.clase}`}>{e.etiqueta}</span>;
}
