import { ArrowRight, Check, Circle, EyeOff, Loader2, RefreshCw, Rocket } from "lucide-react";
import { useChecklistActivacion } from "../../../hooks/useChecklistActivacion";
import type { PasoActivacion } from "../../../utils/checklistActivacion";
import type { Module } from "../types";
import SectionHeader from "../ui/SectionHeader";

// Asistente de primeros pasos para el admin de una agencia nueva
// (docs/SAAS-PRODUCTO.md 3.4 y 3.5). Módulo propio ("Primeros pasos") y
// tarjeta en el Dashboard, que se puede ocultar y volver a mostrar.

interface Props {
  hoteles: { nombre_hotel?: string | null }[];
  paquetes: { nombre_paquete?: string | null; activo?: boolean }[];
  onIr: (modulo: Module) => void;
}

function Barra({ hechos, total, porcentaje }: { hechos: number; total: number; porcentaje: number }) {
  return (
    <div className="flex items-center gap-3">
      <div
        role="progressbar"
        aria-label="Avance de los primeros pasos"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={hechos}
        aria-valuetext={`${hechos} de ${total} pasos completos`}
        className="h-2 flex-1 overflow-hidden rounded-full bg-muted"
      >
        <div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${porcentaje}%` }} />
      </div>
      <span className="text-xs font-semibold tabular-nums text-muted-foreground">
        {hechos} de {total}
      </span>
    </div>
  );
}

function FilaPaso({
  paso,
  onIr,
  onConfirmar,
}: {
  paso: PasoActivacion;
  onIr: (m: Module) => void;
  onConfirmar?: (v: boolean) => void;
}) {
  return (
    <li className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        {paso.hecho ? (
          <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-success text-success-foreground">
            <Check className="h-3.5 w-3.5" aria-hidden />
          </span>
        ) : (
          <Circle className="mt-0.5 h-6 w-6 shrink-0 text-muted-foreground/50" aria-hidden />
        )}
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 font-semibold text-foreground">
            {paso.titulo}
            <span className="sr-only">{paso.hecho ? "(completo)" : "(pendiente)"}</span>
            {paso.obligatorio && !paso.hecho && (
              <span className="rounded-full bg-warning/10 px-2 py-0.5 text-[11px] font-semibold text-warning">Obligatorio para publicar</span>
            )}
          </p>
          <p className="mt-0.5 text-sm text-muted-foreground">{paso.hecho ? paso.descripcion : (paso.falta ?? paso.descripcion)}</p>
          {paso.confirmable && onConfirmar && (
            <label className="mt-2 inline-flex items-center gap-2 text-sm text-foreground">
              <input
                type="checkbox"
                checked={paso.hecho}
                onChange={(e) => onConfirmar(e.target.checked)}
                className="h-4 w-4 accent-[var(--primary)]"
              />
              Ya cobro por transferencia o Nequi (no necesito pasarela en línea)
            </label>
          )}
        </div>
      </div>
      {!paso.hecho && (
        <button
          type="button"
          onClick={() => onIr(paso.modulo)}
          className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 self-start rounded-xl border border-border px-3.5 text-sm font-semibold text-foreground transition-colors hover:border-primary hover:text-primary sm:self-center"
        >
          {paso.accion}
          <ArrowRight className="h-4 w-4" aria-hidden />
        </button>
      )}
    </li>
  );
}

export default function ModuleBienvenida({ hoteles, paquetes, onIr }: Props) {
  const c = useChecklistActivacion(hoteles, paquetes);
  const obligatoriosPendientes = c.pasos.filter((p) => p.obligatorio && !p.hecho);
  return (
    <div className="space-y-5">
      <SectionHeader
        title="Primeros pasos"
        subtitle="Lo que falta para que tu sitio quede listo para vender"
        action={
          <button
            type="button"
            onClick={() => void c.recargar()}
            disabled={c.cargando}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-border px-3.5 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50"
          >
            {c.cargando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <RefreshCw className="h-4 w-4" aria-hidden />}
            Actualizar
          </button>
        }
      />
      <section aria-labelledby="titulo-checklist" className="rounded-2xl border border-border bg-card p-5 sm:p-6">
        <h3 id="titulo-checklist" className="sr-only">
          Lista de activación
        </h3>
        <Barra hechos={c.hechos} total={c.total} porcentaje={c.porcentaje} />
        <p className="mt-3 text-sm text-muted-foreground" aria-live="polite">
          {c.completo
            ? "Todo listo: tu sitio está publicado y preparado para vender."
            : obligatoriosPendientes.length > 0
              ? `Para publicar te falta: ${obligatoriosPendientes.map((p) => p.titulo.toLowerCase()).join(", ")}.`
              : "Lo obligatorio está completo. Puedes publicar tu sitio."}
        </p>
        <ul className="mt-2 divide-y divide-border">
          {c.pasos.map((p) => (
            <FilaPaso key={p.id} paso={p} onIr={onIr} onConfirmar={c.confirmarPagos} />
          ))}
        </ul>
      </section>
      <p className="text-sm text-muted-foreground">
        {c.oculto ? (
          <>
            La tarjeta de primeros pasos está oculta en el Dashboard.{" "}
            <button type="button" onClick={c.mostrar} className="font-semibold text-primary underline-offset-2 hover:underline">
              Mostrarla otra vez
            </button>
          </>
        ) : (
          "El avance también se ve en el Dashboard hasta que completes todo."
        )}
      </p>
    </div>
  );
}

/** Tarjeta resumida en el Dashboard: se oculta y se reabre desde "Primeros pasos". */
export function TarjetaPrimerosPasos({ hoteles, paquetes, onIr }: Props) {
  const c = useChecklistActivacion(hoteles, paquetes);
  if (c.oculto || c.completo || c.cargando) return null;
  const siguiente = c.pasos.find((p) => !p.hecho);
  return (
    <section aria-labelledby="titulo-tarjeta-pasos" className="mb-5 rounded-2xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Rocket className="h-5 w-5" aria-hidden />
          </span>
          <div>
            <h2 id="titulo-tarjeta-pasos" className="font-bold text-foreground">
              Primeros pasos
            </h2>
            {siguiente && <p className="text-sm text-muted-foreground">Sigue: {siguiente.titulo.toLowerCase()}</p>}
          </div>
        </div>
        <button
          type="button"
          onClick={c.ocultar}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <EyeOff className="h-4 w-4" aria-hidden />
          Ocultar
        </button>
      </div>
      <div className="mt-4">
        <Barra hechos={c.hechos} total={c.total} porcentaje={c.porcentaje} />
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {siguiente && (
          <button
            type="button"
            onClick={() => onIr(siguiente.modulo)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
          >
            {siguiente.accion}
            <ArrowRight className="h-4 w-4" aria-hidden />
          </button>
        )}
        <button
          type="button"
          onClick={() => onIr("bienvenida")}
          className="inline-flex min-h-[40px] items-center rounded-xl border border-border px-4 text-sm font-semibold text-foreground hover:bg-muted"
        >
          Ver todos los pasos
        </button>
      </div>
    </section>
  );
}
