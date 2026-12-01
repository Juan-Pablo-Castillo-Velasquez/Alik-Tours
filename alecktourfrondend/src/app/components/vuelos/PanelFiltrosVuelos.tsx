import { Briefcase, Check, Moon, Sun, Sunrise, Sunset, type LucideIcon } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import type { FacetaVuelo, FacetasBusquedaVuelos, FiltrosBusquedaVuelos } from "../../services/vuelo.service";

export function pesos(n: number) {
  return `$${Math.round(n).toLocaleString("es-CO")}`;
}

/** "$249.000" → "$249 mil" para etiquetas cortas. */
export function pesosCorto(n: number) {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toLocaleString("es-CO", { maximumFractionDigits: 1 })} M`;
  if (n >= 1000) return `$${Math.round(n / 1000).toLocaleString("es-CO")} mil`;
  return pesos(n);
}

const ICONO_FRANJA: Record<string, LucideIcon> = { madrugada: Moon, manana: Sunrise, tarde: Sun, noche: Sunset };
const HORAS_FRANJA: Record<string, string> = { madrugada: "00–06 h", manana: "06–12 h", tarde: "12–18 h", noche: "18–24 h" };

export function lista(v?: string | null): string[] {
  return (v ?? "").split(",").map((x) => x.trim()).filter(Boolean);
}

function alternar(actual: string | undefined, valor: string): string | null {
  const l = lista(actual);
  const nueva = l.includes(valor) ? l.filter((x) => x !== valor) : [...l, valor];
  return nueva.length ? nueva.join(",") : null;
}

function Seccion({ titulo, children, accion }: { titulo: string; children: ReactNode; accion?: ReactNode }) {
  return (
    <section className="border-t border-border pt-5 first:border-0 first:pt-0">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <h3 className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{titulo}</h3>
        {accion}
      </div>
      {children}
    </section>
  );
}

/** Fila de casilla con conteo y precio desde (escalas, aerolíneas). */
function Casilla({
  marcada,
  onCambio,
  etiqueta,
  faceta,
  inicial,
}: {
  marcada: boolean;
  onCambio: () => void;
  etiqueta: string;
  faceta?: FacetaVuelo;
  inicial?: string;
}) {
  const vacia = faceta && faceta.total === 0;
  return (
    <label
      className={`group flex cursor-pointer items-center gap-3 rounded-xl px-2 py-1.5 transition-colors hover:bg-muted/60 ${vacia ? "opacity-50" : ""}`}
    >
      <span className="relative flex h-5 w-5 shrink-0">
        <input type="checkbox" checked={marcada} onChange={onCambio} className="peer h-5 w-5 cursor-pointer appearance-none rounded-md border border-border bg-background transition-colors checked:border-primary checked:bg-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40" />
        <Check className="pointer-events-none absolute inset-0 m-auto hidden h-3.5 w-3.5 text-primary-foreground peer-checked:block" strokeWidth={3} aria-hidden />
      </span>
      {inicial && (
        <span
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-[10px] font-extrabold text-primary"
          aria-hidden
        >
          {inicial}
        </span>
      )}
      <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{etiqueta}</span>
      {faceta && (
        <span className="shrink-0 text-right leading-tight">
          {faceta.precio_min != null && <span className="block text-xs font-bold text-foreground">{pesosCorto(faceta.precio_min)}</span>}
          <span className="block text-[11px] text-muted-foreground">
            {faceta.total} {faceta.total === 1 ? "vuelo" : "vuelos"}
          </span>
        </span>
      )}
    </label>
  );
}

function iniciales(nombre: string) {
  const p = nombre.split(/\s+/).filter(Boolean);
  return (p.length > 1 ? p[0][0] + p[1][0] : nombre.slice(0, 2)).toUpperCase();
}

/** Precio: histograma de lo que hay en la ruta y dos controles (mínimo y máximo). */
function RangoPrecio({
  facetas,
  filtros,
  aplicar,
}: {
  facetas: FacetasBusquedaVuelos;
  filtros: FiltrosBusquedaVuelos;
  aplicar: (c: Record<string, string | null>) => void;
}) {
  const minimo = facetas.precio_min ?? 0;
  const maximo = facetas.precio_max ?? 0;
  const [desde, setDesde] = useState(filtros.precio_min ?? minimo);
  const [hasta, setHasta] = useState(filtros.precio_max ?? maximo);
  useEffect(() => setDesde(filtros.precio_min ?? minimo), [filtros.precio_min, minimo]);
  useEffect(() => setHasta(filtros.precio_max ?? maximo), [filtros.precio_max, maximo]);
  if (!(maximo > minimo)) return null;
  const paso = Math.max(1000, Math.round((maximo - minimo) / 60 / 1000) * 1000);
  const barras = facetas.histograma ?? [];
  const tope = Math.max(1, ...barras.map((b) => b.total));
  const soltar = () =>
    aplicar({
      pmin: desde > minimo ? String(desde) : null,
      precio: hasta < maximo ? String(hasta) : null,
    });
  const pct = (v: number) => ((v - minimo) / (maximo - minimo)) * 100;

  return (
    <Seccion titulo="Precio por adulto">
      <p className="mb-3 text-sm font-bold text-foreground tabular-nums">
        {pesos(desde)} <span className="font-normal text-muted-foreground">a</span> {pesos(hasta)}
      </p>
      {barras.length > 0 && (
        <div className="flex h-12 items-end gap-[3px]" aria-hidden>
          {barras.map((b, i) => {
            const dentro = b.hasta >= desde && b.desde <= hasta;
            return (
              <span
                key={i}
                className={`flex-1 rounded-t-[3px] transition-colors ${dentro ? "bg-primary/70" : "bg-muted"}`}
                style={{ height: `${Math.max(8, (b.total / tope) * 100)}%` }}
              />
            );
          })}
        </div>
      )}
      <div className="relative h-6">
        <span className="absolute left-0 right-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-muted" aria-hidden />
        <span
          className="absolute top-1/2 h-1 -translate-y-1/2 rounded-full bg-primary"
          style={{ left: `${pct(desde)}%`, right: `${100 - pct(hasta)}%` }}
          aria-hidden
        />
        <input
          type="range"
          aria-label="Precio mínimo"
          min={minimo}
          max={maximo}
          step={paso}
          value={desde}
          onChange={(e) => setDesde(Math.min(Number(e.target.value), hasta - paso))}
          onPointerUp={soltar}
          onKeyUp={soltar}
          className="rango-doble absolute inset-0 w-full"
        />
        <input
          id="vuelos-precio"
          type="range"
          aria-label="Precio máximo"
          min={minimo}
          max={maximo}
          step={paso}
          value={hasta}
          onChange={(e) => setHasta(Math.max(Number(e.target.value), desde + paso))}
          onPointerUp={soltar}
          onKeyUp={soltar}
          className="rango-doble absolute inset-0 w-full"
        />
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-muted-foreground tabular-nums">
        <span>{pesosCorto(minimo)}</span>
        <span>{pesosCorto(maximo)}</span>
      </div>
    </Seccion>
  );
}

interface Props {
  filtros: FiltrosBusquedaVuelos;
  facetas?: FacetasBusquedaVuelos;
  aplicar: (cambios: Record<string, string | null>) => void;
  /** Campo de palabra clave (vive en la página por su estado propio). */
  palabraClave?: ReactNode;
}

/** Panel de filtros de /vuelos: cada opción dice cuántos vuelos tiene y desde cuánto. */
export default function PanelFiltrosVuelos({ filtros, facetas, aplicar, palabraClave }: Props) {
  const escalasSel = lista(filtros.escalas);
  const franjasSel = lista(filtros.franja);
  const clasesSel = lista(filtros.clase);
  const aerolineasSel = lista(filtros.aerolinea).map((a) => a.toLowerCase());
  const [todasAerolineas, setTodasAerolineas] = useState(false);
  const aerolineas = facetas?.aerolineas ?? [];
  const visibles = todasAerolineas ? aerolineas : aerolineas.slice(0, 5);

  return (
    <div className="space-y-5">
      {palabraClave && <Seccion titulo="Palabra clave">{palabraClave}</Seccion>}

      {!!facetas?.escalas?.length && (
        <Seccion titulo="Escalas">
          <div className="-mx-2 space-y-0.5">
            {facetas.escalas.map((f) => (
              <Casilla
                key={f.clave}
                etiqueta={f.nombre}
                faceta={f}
                marcada={escalasSel.includes(f.clave ?? "") || (f.clave === "0" && !!filtros.solo_directos)}
                onCambio={() => aplicar({ escalas: alternar(filtros.escalas, f.clave ?? ""), directos: null })}
              />
            ))}
          </div>
        </Seccion>
      )}

      {!!facetas?.franjas?.length && (
        <Seccion titulo="Hora de salida">
          <div className="grid grid-cols-2 gap-2">
            {facetas.franjas.map((f) => {
              const Icono = ICONO_FRANJA[f.clave ?? ""] ?? Sun;
              const activa = franjasSel.includes(f.clave ?? "");
              return (
                <button
                  key={f.clave}
                  type="button"
                  aria-pressed={activa}
                  onClick={() => aplicar({ franja: alternar(filtros.franja, f.clave ?? "") })}
                  className={`flex flex-col items-start rounded-xl border p-2.5 text-left transition ${
                    activa ? "border-primary bg-primary/[0.06] ring-1 ring-primary" : "border-border hover:border-primary/40"
                  }`}
                >
                  <Icono className={`h-4 w-4 ${activa ? "text-primary" : "text-muted-foreground"}`} aria-hidden />
                  <span className="mt-1 text-sm font-semibold text-foreground">{f.nombre}</span>
                  <span className="text-[11px] text-muted-foreground">{HORAS_FRANJA[f.clave ?? ""]}</span>
                  {f.precio_min != null && <span className="mt-0.5 text-xs font-bold text-foreground">{pesosCorto(f.precio_min)}</span>}
                </button>
              );
            })}
          </div>
        </Seccion>
      )}

      {facetas && <RangoPrecio facetas={facetas} filtros={filtros} aplicar={aplicar} />}

      {aerolineas.length > 0 && (
        <Seccion
          titulo="Aerolíneas"
          accion={
            aerolineasSel.length > 0 ? (
              <button type="button" onClick={() => aplicar({ aerolinea: null })} className="text-[11px] font-semibold text-primary underline">
                Todas
              </button>
            ) : undefined
          }
        >
          <div className="-mx-2 space-y-0.5">
            {visibles.map((a) => (
              <Casilla
                key={a.nombre}
                etiqueta={a.nombre}
                inicial={iniciales(a.nombre)}
                faceta={a}
                marcada={aerolineasSel.includes(a.nombre.toLowerCase())}
                onCambio={() => aplicar({ aerolinea: alternar(filtros.aerolinea, a.nombre) })}
              />
            ))}
          </div>
          {aerolineas.length > 5 && (
            <button
              type="button"
              onClick={() => setTodasAerolineas((v) => !v)}
              className="mt-1 text-xs font-semibold text-primary underline"
            >
              {todasAerolineas ? "Ver menos" : `Ver las ${aerolineas.length} aerolíneas`}
            </button>
          )}
        </Seccion>
      )}

      {!!facetas?.clases?.length && (
        <Seccion titulo="Clase">
          <div className="flex flex-wrap gap-2">
            {facetas.clases.map((c) => {
              const activa = clasesSel.includes(c.clave ?? "");
              return (
                <button
                  key={c.clave}
                  type="button"
                  aria-pressed={activa}
                  onClick={() => aplicar({ clase: alternar(filtros.clase, c.clave ?? "") })}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                    activa ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary/50"
                  }`}
                >
                  {c.nombre} <span className={activa ? "opacity-80" : "text-muted-foreground"}>{c.total}</span>
                </button>
              );
            })}
          </div>
        </Seccion>
      )}

      {(facetas?.con_equipaje ?? 0) > 0 && (
        <Seccion titulo="Equipaje">
          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-border p-3 transition hover:border-primary/40">
            <span className="flex items-center gap-2.5">
              <Briefcase className="h-4 w-4 text-primary" aria-hidden />
              <span>
                <span className="block text-sm font-semibold">Maleta de bodega incluida</span>
                <span className="block text-xs text-muted-foreground">
                  {facetas?.con_equipaje} {facetas?.con_equipaje === 1 ? "vuelo" : "vuelos"}
                </span>
              </span>
            </span>
            <input
              type="checkbox"
              role="switch"
              checked={!!filtros.con_equipaje}
              onChange={(e) => aplicar({ equipaje: e.target.checked ? "1" : null })}
              className="h-5 w-5 accent-[var(--primary)]"
            />
          </label>
        </Seccion>
      )}
    </div>
  );
}
