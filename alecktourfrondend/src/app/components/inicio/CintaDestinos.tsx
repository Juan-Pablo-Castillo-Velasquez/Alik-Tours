import { PlaneLanding } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { vueloService, type LugarVuelo } from "../../services/vuelo.service";

function Fila({ lugares, reversa }: { lugares: LugarVuelo[]; reversa?: boolean }) {
  // Se duplica la lista para que el desplazamiento sea continuo; la copia
  // no se lee ni recibe foco.
  const pastilla = (l: LugarVuelo, copia: boolean) => (
    <Link
      key={`${copia ? "c" : "o"}-${l.ciudad}`}
      to={`/vuelos?destino=${encodeURIComponent(l.ciudad)}`}
      tabIndex={copia ? -1 : undefined}
      aria-hidden={copia || undefined}
      className="group inline-flex shrink-0 items-center gap-2.5 rounded-full border border-border bg-card/90 px-4 py-2 shadow-sm backdrop-blur transition hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-md"
    >
      {l.iata && (
        <span className="rounded-md bg-primary/10 px-1.5 py-0.5 text-[11px] font-extrabold tracking-wider text-primary">{l.iata}</span>
      )}
      <span className="text-sm font-semibold text-foreground">{l.ciudad}</span>
      {l.pais && <span className="text-xs text-muted-foreground">{l.pais}</span>}
      <PlaneLanding className="h-3.5 w-3.5 text-[var(--gold)] transition-transform group-hover:translate-x-0.5" aria-hidden />
    </Link>
  );
  return (
    <div className="cinta-mascara flex overflow-hidden">
      <div className={`cinta-pista flex gap-3 pr-3 ${reversa ? "cinta-reversa" : ""}`}>
        {lugares.map((l) => pastilla(l, false))}
        {lugares.map((l) => pastilla(l, true))}
      </div>
    </div>
  );
}

/** Cinta animada con los destinos que hoy tienen vuelos publicados. */
export default function CintaDestinos() {
  const [lugares, setLugares] = useState<LugarVuelo[]>([]);
  useEffect(() => {
    vueloService
      .lugares()
      .then((r) => setLugares(r.lugares.filter((l) => l.llegadas > 0 && !/prueba/i.test(l.ciudad))))
      .catch(() => setLugares([]));
  }, []);
  if (lugares.length < 4) return null;
  const mitad = Math.ceil(lugares.length / 2);
  const a = lugares.slice(0, mitad);
  const b = lugares.slice(mitad).length >= 3 ? lugares.slice(mitad) : [...lugares].reverse();

  return (
    <section aria-labelledby="titulo-cinta" className="relative overflow-hidden py-10">
      <div className="mx-auto mb-5 flex max-w-7xl items-end justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-primary">Vuelos publicados</p>
          <h2 id="titulo-cinta" className="mt-1 text-2xl font-medium sm:text-3xl" style={{ fontFamily: "'Fraunces', serif" }}>
            ¿A dónde <span className="text-primary">vamos</span> hoy?
          </h2>
        </div>
        <Link to="/vuelos" className="text-sm font-semibold text-primary underline-offset-4 hover:underline">
          Ver todos los vuelos
        </Link>
      </div>
      <div className="space-y-3">
        <Fila lugares={a} />
        <Fila lugares={b} reversa />
      </div>
    </section>
  );
}
