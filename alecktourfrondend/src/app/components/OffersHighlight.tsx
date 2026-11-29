import { resolveFotoUrl } from "./admin/types";
import { ArrowRight } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import HalloweenAccentDiscreto from "./HalloweenAccentDiscreto";
import { useTema } from "../context/TemaContext";
import { OfertaDestacada, promocionService } from "../services/promocion.service";

export default function OffersHighlight() {
    const { temaActivo } = useTema();
    const esHalloween = temaActivo?.clave === "halloween";
    const [offers, setOffers] = useState<OfertaDestacada[]>([]);
    const [loading, setLoading] = useState(true);
    // Si una imagen no carga (ej. bloqueada por CSP en producción, link
    // roto) esa tarjeta se oculta sola en vez de quedar como un cuadro
    // negro -- y si terminan siendo todas, la sección entera se oculta,
    // igual que si nunca hubiera habido ofertas.
    const [idsConImagenRota, setIdsConImagenRota] = useState<Set<number>>(new Set());
    const marcarImagenRota = (id: number) =>
        setIdsConImagenRota((prev) => new Set(prev).add(id));
    const offersVisibles = offers.filter((o) => !idsConImagenRota.has(o.id));

    useEffect(() => {
        let activo = true;

        promocionService
            .getDestacados()
            .then((data) => {
                if (activo) setOffers(data);
            })
            .catch((err) => {
                console.error("Error cargando ofertas destacadas:", err);
            })
            .finally(() => {
                if (activo) setLoading(false);
            });

        return () => {
            activo = false;
        };
    }, []);

    // No renderizamos la sección si no hay ofertas, o si todas terminaron
    // con la imagen rota (evita un bloque vacío o negro).
    if (!loading && offersVisibles.length === 0) return null;

    return (
        <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
            <div className="flex flex-col md:flex-row md:items-end md:justify-between mb-8 gap-3">
                <div>
                    <h2 className="text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">Hoteles con descuento</h2>
                    <p className="mt-1.5 text-[15px] text-muted-foreground">Tarifas rebajadas por tiempo limitado.</p>
                </div>
                <Link
                    to="/search"
                    className="inline-flex items-center gap-1 text-[15px] font-bold text-primary hover:underline"
                >
                    Ver todas las ofertas
                    <ArrowRight className="w-4 h-4" />
                </Link>
            </div>

            {loading ? (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                    {[0, 1, 2].map((i) => (
                        <div
                            key={i}
                            className="h-64 rounded-2xl esqueleto-brillo"
                        />
                    ))}
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                    {offersVisibles.map((o, i) => (
                        <motion.div
                            key={o.id}
                            initial={{ opacity: 0, y: 20 }}
                            whileInView={{ opacity: 1, y: 0 }}
                            viewport={{ once: true, margin: "-60px" }}
                            transition={{ delay: i * 0.1, duration: 0.5 }}
                        >
                            <Link
                                to={`/hotel/${o.id}`}
                                className="group relative h-64 rounded-2xl overflow-hidden cursor-pointer block"
                            >
                                <img loading="lazy" decoding="async"
                                    src={resolveFotoUrl(o.img)}
                                    alt={o.title}
                                    onError={() => marcarImagenRota(o.id)}
                                    className="absolute inset-0 w-full h-full object-cover transition-transform duration-700 group-hover:scale-110"
                                />
                                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-transparent" />

                                {/* El badge de descuento real ya ocupa la esquina superior
                                    izquierda -- el acento de temporada va en la opuesta para
                                    no amontonarse ahí (máximo un elemento por esquina). */}
                                {esHalloween && (
                                    <HalloweenAccentDiscreto variante="telarana" posicion="top-right" tamano="sm" />
                                )}

                                <span className="absolute top-4 left-4 px-2.5 py-1 rounded-md bg-[var(--chart-2)] text-[#513b12] text-[11px] font-black shadow-sm">
                                    {o.discount}
                                </span>

                                <div className="absolute bottom-4 left-4 right-4 text-white">
                                    <h3 className="mb-0.5 text-xl font-extrabold">
                                        {o.title}
                                    </h3>
                                    <p className="text-white/75 text-xs mb-2">{o.tag}</p>
                                    <p className="text-sm">
                                        Desde <b className="text-2xl font-extrabold text-white">${o.price}</b> <span className="text-white/80">/ noche</span>
                                        {o.oldPrice && (
                                            <span className="line-through text-white/50 text-xs ml-2">
                                                ${o.oldPrice}
                                            </span>
                                        )}
                                    </p>
                                </div>
                            </Link>
                        </motion.div>
                    ))}
                </div>
            )}
        </section>
    );
}