import { ArrowRight, BedDouble, Check, CreditCard, Plane, Sparkles } from "lucide-react";
import { AnimatePresence, motion, useInView, useReducedMotionConfig } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";

const RUTA = "M70 245 C 170 60, 330 40, 420 95";

function Interruptor({ encendido, etiqueta, detalle, icono: Icono }: { encendido: boolean; etiqueta: string; detalle: string; icono: typeof Plane }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.06] p-3 backdrop-blur-sm">
      <span className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors duration-500 ${encendido ? "bg-[var(--gold)] text-[var(--gold-foreground)]" : "bg-white/10 text-white/60"}`}>
        <Icono className="h-4 w-4" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-white">{etiqueta}</span>
        <span className="block text-xs text-white/65">{detalle}</span>
      </span>
      <span
        aria-hidden
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors duration-500 ${encendido ? "bg-[var(--gold)]" : "bg-white/20"}`}
      >
        <motion.span
          layout
          transition={{ type: "spring", stiffness: 500, damping: 32 }}
          className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow ${encendido ? "right-0.5" : "left-0.5"}`}
        />
      </span>
    </div>
  );
}

/**
 * Banner del inicio que presenta el combo vuelo + hotel: el hotel se enciende
 * y se apaga solo para mostrar que es opcional, y el avión recorre la ruta.
 */
export default function PromoVueloHotel() {
  const ref = useRef<HTMLDivElement>(null);
  const visible = useInView(ref, { margin: "-120px" });
  const quieto = useReducedMotionConfig();
  const [conHotel, setConHotel] = useState(true);

  useEffect(() => {
    if (!visible || quieto) return;
    const t = setInterval(() => setConHotel((v) => !v), 2800);
    return () => clearInterval(t);
  }, [visible, quieto]);

  return (
    <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8" aria-labelledby="titulo-promo-combo">
      <motion.div
        ref={ref}
        initial={{ opacity: 0, y: 28, scale: 0.98 }}
        whileInView={{ opacity: 1, y: 0, scale: 1 }}
        viewport={{ once: true, margin: "-80px" }}
        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
        className="relative isolate overflow-hidden rounded-[2rem] bg-[linear-gradient(135deg,#4a0d22_0%,var(--primary)_55%,#2a0712_100%)] p-6 text-white shadow-2xl shadow-primary/25 sm:p-10"
      >
        {/* Luces de fondo que se mueven despacio */}
        <motion.div
          aria-hidden
          animate={quieto ? undefined : { x: [0, 40, 0], y: [0, -20, 0] }}
          transition={{ duration: 14, repeat: Infinity, ease: "easeInOut" }}
          className="absolute -left-20 -top-24 -z-10 h-80 w-80 rounded-full bg-[var(--gold)]/25 blur-3xl"
        />
        <motion.div
          aria-hidden
          animate={quieto ? undefined : { x: [0, -30, 0], y: [0, 25, 0] }}
          transition={{ duration: 18, repeat: Infinity, ease: "easeInOut" }}
          className="absolute -bottom-32 right-0 -z-10 h-96 w-96 rounded-full bg-[#ff6b8b]/20 blur-3xl"
        />
        <div
          aria-hidden
          className="absolute inset-0 -z-10 opacity-[0.12] [background-image:radial-gradient(white_1px,transparent_1px)] [background-size:22px_22px]"
        />

        <div className="grid items-center gap-10 lg:grid-cols-2">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--gold)]/40 bg-[var(--gold)]/15 px-3 py-1 text-xs font-bold uppercase tracking-[0.18em] text-[#F3D77A]">
              <Sparkles className="h-3.5 w-3.5" aria-hidden /> Nuevo
            </span>
            <h2 id="titulo-promo-combo" className="mt-4 text-3xl font-medium leading-tight sm:text-5xl" style={{ fontFamily: "'Fraunces', serif" }}>
              Arma tu viaje <span className="italic text-[#F3D77A]">a tu medida</span>
            </h2>
            <p className="mt-3 max-w-lg text-[15px] leading-relaxed text-white/80">
              Reserva solo el vuelo, solo el hotel o júntalos en una sola reserva y un solo pago. El hotel se ajusta a las fechas de tu vuelo; tú decides qué agregar.
            </p>

            <div className="mt-6 grid max-w-md gap-2.5">
              <Interruptor encendido etiqueta="Vuelo" detalle="Ida o ida y regreso" icono={Plane} />
              <Interruptor encendido={conHotel} etiqueta="Hotel en el destino" detalle={conHotel ? "Agregado: del día que llegas al que regresas" : "Opcional: déjalo apagado si no lo necesitas"} icono={BedDouble} />
              <Interruptor encendido etiqueta="Un solo pago" detalle="Puedes abonar y pagar el saldo después" icono={CreditCard} />
            </div>

            <div className="mt-7 flex flex-wrap gap-3">
              <Link
                to="/vuelos"
                className="boton-destello inline-flex items-center gap-2 rounded-full bg-[var(--gold)] px-6 py-3 text-sm font-bold text-[var(--gold-foreground)] shadow-lg shadow-black/20 transition hover:-translate-y-0.5"
              >
                Buscar vuelos <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
              <Link
                to="/search"
                className="inline-flex items-center gap-2 rounded-full border border-white/30 px-6 py-3 text-sm font-semibold text-white transition hover:bg-white/10"
              >
                Ver hoteles
              </Link>
            </div>
          </div>

          {/* Ilustración: ruta, avión y tarjetas del combo */}
          <div className="relative mx-auto aspect-[480/300] w-full max-w-[520px]" aria-hidden>
            <svg viewBox="0 0 480 300" className="absolute inset-0 h-full w-full overflow-visible">
              <defs>
                <linearGradient id="combo-ruta" x1="0" x2="1">
                  <stop offset="0" stopColor="#F3D77A" stopOpacity="0.4" />
                  <stop offset="1" stopColor="#F3D77A" />
                </linearGradient>
              </defs>
              <path d={RUTA} fill="none" stroke="white" strokeOpacity="0.15" strokeWidth="2" strokeDasharray="4 8" />
              <motion.path
                d={RUTA}
                fill="none"
                stroke="url(#combo-ruta)"
                strokeWidth="3"
                strokeLinecap="round"
                initial={{ pathLength: 0 }}
                whileInView={{ pathLength: 1 }}
                viewport={{ once: true }}
                transition={{ duration: 1.8, ease: "easeInOut", delay: 0.3 }}
              />
              {/* Origen */}
              <circle cx="70" cy="245" r="7" fill="#F3D77A" />
              <circle cx="70" cy="245" r="7" fill="none" stroke="#F3D77A" strokeWidth="2">
                {!quieto && <animate attributeName="r" values="7;20" dur="2.2s" repeatCount="indefinite" />}
                {!quieto && <animate attributeName="opacity" values="0.8;0" dur="2.2s" repeatCount="indefinite" />}
              </circle>
              {/* Destino */}
              <circle cx="420" cy="95" r="8" fill="white" />
              <circle cx="420" cy="95" r="8" fill="none" stroke="white" strokeWidth="2">
                {!quieto && <animate attributeName="r" values="8;22" dur="2.2s" begin="1.1s" repeatCount="indefinite" />}
                {!quieto && <animate attributeName="opacity" values="0.8;0" dur="2.2s" begin="1.1s" repeatCount="indefinite" />}
              </circle>
              {/* Avión recorriendo la ruta */}
              <g>
                <g transform="translate(-11 -11)">
                  <path
                    d="M21 16v-2l-8-5V3.5c0-.83-.67-1.5-1.5-1.5S10 2.67 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z"
                    fill="white"
                    transform="rotate(90 11.5 12)"
                  />
                </g>
                {quieto ? (
                  <animateMotion dur="0.01s" fill="freeze" keyPoints="0.55;0.55" keyTimes="0;1" calcMode="linear" path={RUTA} rotate="auto" />
                ) : (
                  <animateMotion dur="5s" repeatCount="indefinite" path={RUTA} rotate="auto" keyPoints="0;1" keyTimes="0;1" calcMode="spline" keySplines="0.45 0 0.55 1" />
                )}
              </g>
            </svg>

            {/* Tarjeta vuelo */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: 0.5, duration: 0.5 }}
              className="absolute left-0 top-2 w-36 rounded-2xl bg-white p-2.5 text-foreground shadow-xl sm:w-48 sm:p-3"
            >
              <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-primary">
                <Plane className="h-3 w-3" /> Vuelo
              </p>
              <p className="mt-1 text-xs font-bold text-[#2b1a1f] sm:text-sm">Tu ciudad → Destino</p>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#f1e6e9]">
                <motion.div
                  className="h-full rounded-full bg-primary"
                  initial={{ width: "0%" }}
                  whileInView={{ width: "100%" }}
                  viewport={{ once: true }}
                  transition={{ delay: 0.8, duration: 1.6, ease: "easeInOut" }}
                />
              </div>
            </motion.div>

            {/* Tarjeta hotel: aparece y desaparece con el interruptor */}
            <AnimatePresence>
              {conHotel && (
                <motion.div
                  key="hotel"
                  initial={{ opacity: 0, scale: 0.85, y: -8 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.9, y: -6 }}
                  transition={{ type: "spring", stiffness: 380, damping: 26 }}
                  className="absolute bottom-0 right-0 w-36 rounded-2xl bg-white p-2.5 text-foreground shadow-xl sm:w-48 sm:p-3"
                >
                  <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-primary">
                    <BedDouble className="h-3 w-3" /> Hotel · opcional
                  </p>
                  <p className="mt-1 text-xs font-bold text-[#2b1a1f] sm:text-sm">Noches que encajan con tu vuelo</p>
                  <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                    <Check className="h-3 w-3" /> Misma reserva
                  </p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </motion.div>
    </section>
  );
}
