import { ArrowRight, Plane } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { resolveFotoUrl } from "../admin/types";
import { vueloService, type OfertaVuelo } from "../../services/vuelo.service";

const pesos = (n: number) => `$${Math.round(n).toLocaleString("es-CO")}`;
const fecha = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("es-CO", { day: "numeric", month: "short" }).replace(".", "");

/** El más barato por destino, para no repetir la misma ciudad en la vitrina. */
function unoPorDestino(ofertas: OfertaVuelo[], max: number) {
  const vistos = new Set<string>();
  const salida: OfertaVuelo[] = [];
  for (const o of ofertas) {
    const k = o.destino_ciudad.toLowerCase();
    if (vistos.has(k)) continue;
    vistos.add(k);
    salida.push(o);
    if (salida.length === max) break;
  }
  return salida;
}

// Tonos de la marca para las tarjetas sin foto: cada destino conserva el suyo.
const TONOS = [
  "linear-gradient(160deg,#6b1834,#2a0814)",
  "linear-gradient(160deg,#0f4c5c,#082a33)",
  "linear-gradient(160deg,#7a5a12,#3a2a06)",
  "linear-gradient(160deg,#1f3a68,#0d1a33)",
  "linear-gradient(160deg,#3d5a2a,#1a2a10)",
];
function tono(ciudad: string) {
  let h = 0;
  for (const c of ciudad) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return TONOS[h % TONOS.length];
}

function Tarjeta({ o }: { o: OfertaVuelo }) {
  const [sinFoto, setSinFoto] = useState(!o.imagen_url);
  return (
    <Link
      to={`/vuelos/${o.id_oferta}`}
      className="group flex w-[78vw] max-w-[300px] shrink-0 snap-start flex-col overflow-hidden rounded-xl border border-border bg-card transition-shadow duration-300 hover:shadow-[0_14px_32px_-14px_rgba(40,10,20,0.35)] sm:w-auto sm:max-w-none"
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-[#3a0f1e]">
        {!sinFoto && (
          <img
            src={resolveFotoUrl(o.imagen_url!)}
            alt={`Vuelo a ${o.destino_ciudad}`}
            loading="lazy"
            decoding="async"
            onError={() => setSinFoto(true)}
            className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04]"
          />
        )}
        {sinFoto && (
          // Sin foto: la ruta en grande, como un pase de abordar.
          <div className="flex h-full flex-col justify-between p-4 text-white" style={{ background: tono(o.destino_ciudad) }}>
            <Plane className="h-5 w-5 text-[#F3D77A]" aria-hidden />
            <p className="flex items-center gap-3 text-4xl font-extrabold tracking-tight">
              <span>{o.origen_iata || o.origen_ciudad.slice(0, 3).toUpperCase()}</span>
              <ArrowRight className="h-6 w-6 text-white/60" aria-hidden />
              <span>{o.destino_iata || o.destino_ciudad.slice(0, 3).toUpperCase()}</span>
            </p>
          </div>
        )}
        {o.escalas === 0 && (
          <span className="absolute right-3 top-3 rounded bg-white px-2 py-0.5 text-[11px] font-bold text-[#2b1a1f] shadow-sm">Directo</span>
        )}
      </div>
      <div className="flex flex-1 flex-col p-4">
        <h3 className="text-lg font-extrabold leading-tight text-foreground">{o.destino_ciudad}</h3>
        <p className="mt-0.5 text-[13px] text-muted-foreground">
          {`Desde ${o.origen_ciudad} · ${o.fecha_regreso ? "Ida y vuelta" : "Solo ida"}`}
        </p>
        <p className="mt-2 text-[13px] font-medium text-foreground">
          {o.fecha_regreso ? `${fecha(o.fecha_salida)} – ${fecha(o.fecha_regreso)}` : fecha(o.fecha_salida)}
          {o.aerolinea ? <span className="text-muted-foreground">{` · ${o.aerolinea}`}</span> : null}
        </p>
        <div className="mt-auto flex items-end justify-between gap-2 border-t border-border pt-3 mt-4">
          <span>
            <span className="block text-[11px] text-muted-foreground">Precio por adulto</span>
            <span className="block text-2xl font-extrabold tabular-nums tracking-tight text-foreground">{pesos(o.precio_adulto)}</span>
          </span>
          <span className="pb-1 text-sm font-bold text-primary transition-transform group-hover:translate-x-0.5">Ver vuelo</span>
        </div>
      </div>
    </Link>
  );
}

/** Vitrina de vuelos publicados: el más barato a cada destino, con filtro por ciudad de salida. */
export default function OfertasVuelosInicio() {
  const [ofertas, setOfertas] = useState<OfertaVuelo[] | null>(null);
  const [origen, setOrigen] = useState<string | null>(null);

  useEffect(() => {
    vueloService
      .buscar({ orden: "precio", por_pagina: 50 })
      .then((r) => setOfertas(r.items.filter((o) => o.venta_independiente !== false && o.cupos_disponibles !== 0)))
      .catch(() => setOfertas([]));
  }, []);

  const origenes = useMemo(() => {
    const cuenta = new Map<string, number>();
    for (const o of ofertas ?? []) cuenta.set(o.origen_ciudad, (cuenta.get(o.origen_ciudad) ?? 0) + 1);
    return [...cuenta.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([c]) => c);
  }, [ofertas]);

  const visibles = useMemo(
    () => unoPorDestino((ofertas ?? []).filter((o) => !origen || o.origen_ciudad === origen), 8),
    [ofertas, origen],
  );

  if (ofertas && ofertas.length === 0) return null;

  return (
    <section aria-labelledby="titulo-ofertas-vuelos" className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 id="titulo-ofertas-vuelos" className="text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">
            Vuelos al mejor precio
          </h2>
          <p className="mt-1.5 text-[15px] text-muted-foreground">El precio más bajo publicado hoy a cada destino, por adulto.</p>
        </div>
        <Link to="/vuelos?orden=precio" className="inline-flex items-center gap-1 text-[15px] font-bold text-primary hover:underline">
          Ver todos los vuelos <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>

      {origenes.length > 1 && (
        <div className="-mx-4 mb-5 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label="Ciudad de salida">
          {[null, ...origenes].map((c) => {
            const activo = origen === c;
            return (
              <button
                key={c ?? "todas"}
                type="button"
                aria-pressed={activo}
                onClick={() => setOrigen(c)}
                className={`shrink-0 whitespace-nowrap rounded-full border px-4 py-2 text-sm font-semibold transition-colors ${
                  activo ? "border-foreground bg-foreground text-background" : "border-border bg-card text-foreground hover:border-foreground/40"
                }`}
              >
                {c ? `Desde ${c}` : "Todas las salidas"}
              </button>
            );
          })}
        </div>
      )}

      {ofertas === null ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="esqueleto-brillo h-[360px] rounded-xl" />
          ))}
        </div>
      ) : (
        <div className="-mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-4">
          {visibles.map((o) => (
            <Tarjeta key={o.id_oferta} o={o} />
          ))}
        </div>
      )}
    </section>
  );
}
