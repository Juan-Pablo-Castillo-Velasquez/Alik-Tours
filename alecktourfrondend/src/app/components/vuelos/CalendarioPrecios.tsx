import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRef } from "react";
import type { DiaCalendarioVuelos } from "../../services/vuelo.service";
import { pesosCorto } from "./PanelFiltrosVuelos";

function partes(iso: string) {
  const d = new Date(`${iso}T12:00:00`);
  return {
    semana: d.toLocaleDateString("es-CO", { weekday: "short" }).replace(".", ""),
    dia: d.getDate(),
    mes: d.toLocaleDateString("es-CO", { month: "short" }).replace(".", ""),
    largo: d.toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long" }),
  };
}

/** Tira de días con el precio más bajo de la ruta: un clic busca ese día. */
export default function CalendarioPrecios({
  dias,
  seleccionado,
  onElegir,
}: {
  dias: DiaCalendarioVuelos[];
  seleccionado?: string | null;
  onElegir: (fecha: string | null) => void;
}) {
  const tira = useRef<HTMLDivElement>(null);
  if (dias.length < 2) return null;
  const minimo = Math.min(...dias.map((d) => d.precio_min));
  const mover = (dir: number) => tira.current?.scrollBy({ left: dir * 280, behavior: "smooth" });

  return (
    <section aria-label="Precios por día" className="mb-4 rounded-2xl border border-border bg-card p-3 shadow-sm">
      <div className="mb-2 flex items-center justify-between gap-2 px-1">
        <h2 className="text-sm font-bold">Precios por día de salida</h2>
        <div className="flex items-center gap-1">
          {seleccionado && (
            <button type="button" onClick={() => onElegir(null)} className="mr-1 text-xs font-semibold text-primary underline">
              Ver todas las fechas
            </button>
          )}
          <button
            type="button"
            aria-label="Días anteriores"
            onClick={() => mover(-1)}
            className="flex h-7 w-7 items-center justify-center rounded-full border border-border hover:border-primary"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Días siguientes"
            onClick={() => mover(1)}
            className="flex h-7 w-7 items-center justify-center rounded-full border border-border hover:border-primary"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
      <div ref={tira} className="flex snap-x gap-2 overflow-x-auto pb-1 [scrollbar-width:thin]">
        {dias.map((d) => {
          const p = partes(d.fecha);
          const activo = seleccionado === d.fecha;
          const masBarato = d.precio_min === minimo;
          return (
            <button
              key={d.fecha}
              type="button"
              aria-pressed={activo}
              aria-label={`${p.largo}: desde ${pesosCorto(d.precio_min)}${masBarato ? ", el más barato" : ""}`}
              onClick={() => onElegir(activo ? null : d.fecha)}
              className={`relative flex w-[92px] shrink-0 whitespace-nowrap snap-start flex-col items-center rounded-xl border px-2 py-2 transition ${
                activo
                  ? "border-primary bg-primary text-primary-foreground shadow-md"
                  : masBarato
                    ? "border-success/50 bg-success/10 hover:border-success"
                    : "border-border hover:border-primary/50"
              }`}
            >
              <span className={`text-[11px] capitalize ${activo ? "opacity-90" : "text-muted-foreground"}`}>
                {p.semana} {p.dia} {p.mes}
              </span>
              <span className={`mt-0.5 text-sm font-extrabold tabular-nums ${activo ? "" : masBarato ? "text-success" : "text-foreground"}`}>
                {pesosCorto(d.precio_min)}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
