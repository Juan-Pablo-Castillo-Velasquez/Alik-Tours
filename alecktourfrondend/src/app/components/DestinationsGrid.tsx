import { resolveFotoUrl } from "./admin/types";
import { ArrowRight, Star } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { useTema } from "../context/TemaContext";
import HalloweenAccentDiscreto from "./HalloweenAccentDiscreto";
import AdornoTarjeta from "./temporada/AdornoTarjeta";
import { DestinoSeleccion, destinoService } from "../services/destino.service";

export default function DestinationsGrid() {
    const { temaActivo } = useTema();
    const esHalloween = temaActivo?.clave === "halloween";
    const [destinations, setDestinations] = useState<DestinoSeleccion[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        let activo = true;

        destinoService
            .getSeleccionCasa()
            .then((data) => {
                if (activo) setDestinations(data);
            })
            .catch((err) => {
                console.error("Error cargando selección de la casa:", err);
            })
            .finally(() => {
                if (activo) setLoading(false);
            });

        return () => {
            activo = false;
        };
    }, []);

    if (!loading && destinations.length === 0) return null;

    return (
        <section aria-labelledby="titulo-hoteles-inicio" className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
            <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h2 id="titulo-hoteles-inicio" className="text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">
                        Hoteles recomendados
                    </h2>
                    <p className="mt-1.5 text-[15px] text-muted-foreground">
                        Elegidos por nuestro equipo. Separa con un abono y paga el saldo después.
                    </p>
                </div>
                <Link to="/search" className="inline-flex items-center gap-1 text-[15px] font-bold text-primary hover:underline">
                    Ver todos los hoteles <ArrowRight className="h-4 w-4" aria-hidden />
                </Link>
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
                {loading
                    ? [0, 1, 2, 3].map((i) => <div key={i} className="esqueleto-brillo h-[380px] rounded-xl" />)
                    : destinations.map((d) => (
                          <Link
                              key={d.id}
                              to={`/hotel/${d.id}`}
                              className="group flex flex-col overflow-hidden rounded-xl border border-border bg-card transition-shadow duration-300 hover:shadow-[0_14px_32px_-14px_rgba(40,10,20,0.35)]"
                          >
                              <div className="relative aspect-[4/3] overflow-hidden bg-muted">
                                  <img
                                      loading="lazy"
                                      decoding="async"
                                      src={resolveFotoUrl(d.img)}
                                      alt={d.name}
                                      className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04]"
                                  />
                                  {esHalloween && <HalloweenAccentDiscreto variante="calabaza" posicion="top-left" tamano="sm" />}
                                  <AdornoTarjeta />
                              </div>
                              <div className="flex flex-1 flex-col p-4">
                                  <div className="flex items-start justify-between gap-3">
                                      <h3 className="text-lg font-extrabold leading-tight text-foreground">{d.name}</h3>
                                      <span className="inline-flex shrink-0 items-center gap-1 rounded bg-primary px-1.5 py-0.5 text-xs font-bold text-primary-foreground">
                                          <Star className="h-3 w-3 fill-current" aria-hidden /> {d.rating}
                                      </span>
                                  </div>
                                  <p className="mt-0.5 text-[13px] text-muted-foreground">{d.tag}</p>
                                  <div className="mt-auto flex items-end justify-between gap-2 border-t border-border pt-3">
                                      <span>
                                          <span className="block text-[11px] text-muted-foreground">{d.nights}</span>
                                          <span className="block text-2xl font-extrabold tabular-nums tracking-tight text-foreground">{`$${d.price}`}</span>
                                      </span>
                                      <span className="shrink-0 whitespace-nowrap pb-1 text-sm font-bold text-primary">Ver hotel</span>
                                  </div>
                              </div>
                          </Link>
                      ))}
            </div>
        </section>
    );
}
