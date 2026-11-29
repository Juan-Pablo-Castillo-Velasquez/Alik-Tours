import { Plane } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { distanciaKm, type Aeropuerto } from "../../data/aeropuertos";

type Geo = typeof import("./mapaGeo");

// El mapa del mundo (d3-geo + topojson) se descarga solo cuando hay una
// ruta que mostrar: no pesa en la carga del resto del sitio.
let geoEnCurso: Promise<Geo> | null = null;
const cargarGeo = () => (geoEnCurso ??= import("./mapaGeo"));

interface Props {
  origen: Aeropuerto;
  destino: Aeropuerto;
  alto?: number;
  className?: string;
  /** Texto bajo el mapa, p. ej. "3 vuelos en esta ruta". */
  pie?: string;
}

const ANCHO = 800;

/**
 * Mapa con la ruta origen → destino: los países de fondo, un arco que se
 * dibuja de un punto al otro y un avión que lo recorre. Con "reducir
 * movimiento" se muestra la ruta completa y quieta.
 */
export default function MapaRuta({ origen, destino, alto = 260, className = "", pie }: Props) {
  const reducir = useReducedMotion();
  const [geo, setGeo] = useState<Geo | null>(null);
  const idGrad = useId().replace(/:/g, "");
  const arcoRef = useRef<SVGPathElement>(null);
  const avionRef = useRef<SVGGElement>(null);

  useEffect(() => {
    let vivo = true;
    cargarGeo()
      .then((g) => vivo && setGeo(g))
      .catch(() => {
        /* sin mapa de fondo: se dibuja solo la ruta */
      });
    return () => {
      vivo = false;
    };
  }, []);

  const escena = useMemo(() => (geo ? geo.escena(origen, destino, ANCHO, alto) : null), [geo, origen, destino, alto]);

  // Avión que recorre el arco: dibuja la línea, viaja, espera y repite.
  useEffect(() => {
    const arco = arcoRef.current;
    const avion = avionRef.current;
    if (!arco || !avion || !escena) return;
    const largo = arco.getTotalLength();
    const colocar = (t: number) => {
      const p = arco.getPointAtLength(largo * t);
      const q = arco.getPointAtLength(Math.min(largo, largo * t + 1));
      const ang = (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI;
      avion.setAttribute("transform", `translate(${p.x} ${p.y}) rotate(${ang})`);
    };
    arco.style.strokeDasharray = `${largo}`;
    if (reducir) {
      arco.style.strokeDashoffset = "0";
      colocar(0.5);
      avion.style.opacity = "1";
      return;
    }
    const DIBUJO = 1400;
    const VUELO = 2600;
    const PAUSA = 1400;
    const CICLO = DIBUJO + VUELO + PAUSA;
    const suave = (x: number) => 1 - Math.pow(1 - x, 3);
    const enOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
    let raf = 0;
    const inicio = performance.now();
    const paso = (ahora: number) => {
      const t = (ahora - inicio) % CICLO;
      if (t < DIBUJO) {
        arco.style.strokeDashoffset = `${largo * (1 - suave(t / DIBUJO))}`;
        avion.style.opacity = "0";
      } else if (t < DIBUJO + VUELO) {
        arco.style.strokeDashoffset = "0";
        const f = enOut((t - DIBUJO) / VUELO);
        colocar(f);
        avion.style.opacity = f < 0.06 ? String(f / 0.06) : f > 0.94 ? String((1 - f) / 0.06) : "1";
      } else {
        avion.style.opacity = "0";
      }
      raf = requestAnimationFrame(paso);
    };
    raf = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(raf);
  }, [escena, reducir]);

  const km = Math.round(distanciaKm(origen, destino));
  const etiqueta = `Mapa de la ruta de ${origen.ciudad} (${origen.iata}) a ${destino.ciudad} (${destino.iata}), unos ${km.toLocaleString("es-CO")} kilómetros en línea recta.`;

  return (
    <figure
      className={`relative overflow-hidden rounded-2xl border border-border bg-[#f4ece8] shadow-sm dark:bg-[#1b1416] ${className}`}
      data-no-leer
    >
      <svg viewBox={`0 0 ${ANCHO} ${alto}`} className="block h-auto w-full" role="img" aria-label={etiqueta}>
        <defs>
          <linearGradient id={`${idGrad}-arco`} x1="0" x2="1">
            <stop offset="0" stopColor="var(--primary)" />
            <stop offset="1" stopColor="var(--gold)" />
          </linearGradient>
          <radialGradient id={`${idGrad}-vineta`} cx="50%" cy="50%" r="75%">
            <stop offset="60%" stopColor="transparent" />
            <stop offset="100%" stopColor="var(--primary)" stopOpacity="0.08" />
          </radialGradient>
        </defs>

        {escena && (
          <>
            <path d={escena.reticula} fill="none" className="stroke-primary/[0.07]" strokeWidth={1} />
            <path
              d={escena.paises}
              className="fill-white stroke-[#d9c6c0] dark:fill-[#2a2023] dark:stroke-[#3d2f33]"
              strokeWidth={0.8}
              strokeLinejoin="round"
            />
            <rect width={ANCHO} height={alto} fill={`url(#${idGrad}-vineta)`} />

            {/* sombra del arco */}
            <path d={escena.arco} fill="none" stroke="var(--primary)" strokeOpacity={0.12} strokeWidth={6} strokeLinecap="round" />
            <path
              ref={arcoRef}
              d={escena.arco}
              fill="none"
              stroke={`url(#${idGrad}-arco)`}
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeDasharray="4 6"
            />

            {[escena.a, escena.b].map((p, i) => (
              <g key={i} transform={`translate(${p[0]} ${p[1]})`}>
                {!reducir && (
                  <circle r={6} fill="none" stroke={i ? "var(--gold)" : "var(--primary)"} strokeWidth={2}>
                    <animate attributeName="r" values="6;22" dur="2.4s" begin={`${i * 1.2}s`} repeatCount="indefinite" />
                    <animate attributeName="opacity" values="0.7;0" dur="2.4s" begin={`${i * 1.2}s`} repeatCount="indefinite" />
                  </circle>
                )}
                <circle r={7} fill={i ? "var(--gold)" : "var(--primary)"} stroke="white" strokeWidth={2.5} />
              </g>
            ))}

            <g ref={avionRef} style={{ opacity: 0 }}>
              <circle r={16} fill="white" className="dark:fill-[#2a2023]" stroke="var(--primary)" strokeOpacity={0.3} strokeWidth={1.5} />
              {/* avión apuntando a la derecha; el giro lo da el arco */}
              <g transform="rotate(45) translate(-10 -10)">
                <Plane width={20} height={20} color="var(--primary)" strokeWidth={2.2} />
              </g>
            </g>

            {[
              { p: escena.a, a: origen },
              { p: escena.b, a: destino },
            ].map(({ p, a }) => {
              const izquierda = p[0] > ANCHO - 140;
              const arriba = p[1] > alto - 50;
              return (
                <g
                  key={a.iata}
                  transform={`translate(${p[0] + (izquierda ? -14 : 14)} ${p[1] + (arriba ? -16 : 22)})`}
                  textAnchor={izquierda ? "end" : "start"}
                >
                  {/* halo claro: el texto se lee aunque pase sobre el arco o una frontera */}
                  <text
                    className="fill-foreground stroke-[#f4ece8] dark:stroke-[#1b1416]"
                    strokeWidth={4}
                    paintOrder="stroke"
                    strokeLinejoin="round"
                    fontSize={15}
                    fontWeight={800}
                    letterSpacing={0.5}
                  >
                    {a.iata}
                  </text>
                  <text
                    y={15}
                    className="fill-muted-foreground stroke-[#f4ece8] dark:stroke-[#1b1416]"
                    strokeWidth={4}
                    paintOrder="stroke"
                    strokeLinejoin="round"
                    fontSize={11}
                    fontWeight={600}
                  >
                    {a.ciudad}
                  </text>
                </g>
              );
            })}
          </>
        )}
      </svg>

      <figcaption className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-card/80 px-4 py-2.5 text-xs backdrop-blur">
        <span className="flex items-center gap-2 font-semibold text-foreground">
          <span className="h-2 w-2 rounded-full bg-primary" aria-hidden />
          {origen.ciudad}
          <span className="text-muted-foreground" aria-hidden>
            →
          </span>
          <span className="h-2 w-2 rounded-full bg-[var(--gold)]" aria-hidden />
          {destino.ciudad}
        </span>
        <span className="text-muted-foreground tabular-nums">
          {`${pie ? `${pie} · ` : ""}≈ ${km.toLocaleString("es-CO")} km en línea recta`}
        </span>
      </figcaption>
    </figure>
  );
}
