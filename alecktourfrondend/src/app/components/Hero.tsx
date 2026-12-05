import { useT } from "../i18n";
import { ArrowRight, Pause, Play } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import BuscadorInicio from "./inicio/BuscadorInicio";
import { vueloService } from "../services/vuelo.service";
import { useModulosSitio } from "../hooks/useFuncionesAgencia";
import { useTema } from "../context/TemaContext";
import { useAccesibilidad } from "../context/AccesibilidadContext";
import { enReposo } from "../utils/cargaDiferida";
import { resolveVideoTema } from "../services/tema.service";
import HalloweenAccents from "./HalloweenAccents";
import AcentosNavidad from "./temporada/AcentosNavidad";
import CuentaRegresivaTemporada from "./temporada/CuentaRegresivaTemporada";
import { decoracionDeTema } from "./temporada/temporadas";

// Clip aéreo de playa, libre de derechos (Mixkit — uso comercial y personal
// permitido, sin atribución obligatoria). Si falla la carga, se oculta y
// queda la foto estática de fondo (que siempre está presente debajo).
const HERO_VIDEO_URL = "https://assets.mixkit.co/videos/5371/5371-360.mp4";

export default function Hero() {
  const t = useT();
  const [videoFailed, setVideoFailed] = useState(false);
  // El video arranca en opacidad 0 hasta que el navegador ya decodificó un
  // primer frame real (onLoadedData) -- antes se animaba a opacidad 1 apenas
  // se montaba el <video>, así que si el clip todavía no había descargado
  // nada se veía un fundido hacia un cuadro vacío que después "saltaba" al
  // primer frame real cuando por fin cargaba.
  const [videoListo, setVideoListo] = useState(false);
  const { temaActivo } = useTema();
  const { prefs } = useAccesibilidad();
  // Rendimiento (LCP): el video de fondo (~1 MB) ya no compite con el JS y
  // las fuentes de la primera pantalla: se pide cuando la página terminó de
  // cargar y el navegador quedó libre. Con "ahorro de datos" no se pide.
  // Accesibilidad (WCAG 2.2.2): con "reducir movimiento" (del sistema o del
  // panel) no arranca solo, y siempre hay un botón para pausarlo.
  const [cargarVideo, setCargarVideo] = useState(false);
  const [pausado, setPausado] = useState(() => prefiereMenosMovimiento());
  useEffect(() => {
    const conexion = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (conexion?.saveData) return;
    let cancelar = () => {};
    const iniciar = () => {
      cancelar = enReposo(() => setCargarVideo(true), 3000);
    };
    if (document.readyState === "complete") iniciar();
    else window.addEventListener("load", iniciar, { once: true });
    return () => {
      window.removeEventListener("load", iniciar);
      cancelar();
    };
  }, []);
  useEffect(() => {
    if (prefs.movimiento) setPausado(true);
  }, [prefs.movimiento]);
  const esHalloween = temaActivo?.clave === "halloween";

  // Si el tema activo tiene su propio video decorativo (subido por el
  // admin, ver ModuleTemas.tsx), se usa ese para el fondo del Hero; si no
  // tiene ninguno, se cae al clip genérico de por defecto -- el Hero
  // nunca se queda sin video de fondo por un tema sin configurar.
  const heroVideoUrl = temaActivo?.video_url
    ? resolveVideoTema(temaActivo.video_url)
    : HERO_VIDEO_URL;
  const heroVideoTipo = heroVideoUrl.toLowerCase().endsWith(".webm")
    ? "video/webm"
    : "video/mp4";

  // Si cambia el video (ej. el admin activa otro tema mientras el sitio
  // está abierto), se le da otra oportunidad de cargar en vez de quedar
  // escondido para siempre por el fallo de un video anterior distinto.
  useEffect(() => {
    setVideoFailed(false);
    setVideoListo(false);
  }, [heroVideoUrl]);

  // Precio real del vuelo más barato publicado: gancho comercial del hero.
  // Solo si el plan de la agencia incluye Vuelos.
  const conVuelos = useModulosSitio().incluye("vuelos");
  const [vueloDesde, setVueloDesde] = useState<number | null>(null);
  useEffect(() => {
    if (!conVuelos) return;
    vueloService
      .buscar({ orden: "precio", por_pagina: 1 })
      .then((r) => setVueloDesde(r.facetas?.mas_barato ?? r.items[0]?.precio_adulto ?? null))
      .catch(() => setVueloDesde(null));
  }, [conVuelos]);

  return (
    <section className="relative isolate z-20 bg-[#1d0b11]">
      {/* Fondo: video del tema (o el clip por defecto) con un velo oscuro
          para que el texto blanco siempre se lea. */}
      <div className="absolute inset-0 -z-10 overflow-hidden">
        {cargarVideo && !videoFailed && (
          <motion.video
            key={heroVideoUrl}
            ref={(v) => {
              if (!v) return;
              if (pausado) v.pause();
              else void v.play().catch(() => {});
            }}
            autoPlay={!pausado}
            muted
            loop
            playsInline
            onError={() => setVideoFailed(true)}
            onLoadedData={() => setVideoListo(true)}
            initial={{ opacity: 0 }}
            animate={{ opacity: videoListo ? 1 : 0 }}
            transition={{ duration: 0.8, ease: "easeOut" }}
            className="pointer-events-none absolute inset-0 h-full w-full select-none object-cover"
          >
            <source src={heroVideoUrl} type={heroVideoTipo} />
          </motion.video>
        )}
        <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(20,6,10,0.82)_0%,rgba(20,6,10,0.55)_45%,rgba(20,6,10,0.2)_100%)]" />
        <div className="absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-[rgba(20,6,10,0.85)] to-transparent" />
      </div>

      {cargarVideo && !videoFailed && (
        <button
          type="button"
          onClick={() => setPausado((p) => !p)}
          aria-pressed={pausado}
          aria-label={pausado ? "Reproducir el video de fondo" : "Pausar el video de fondo"}
          className="absolute bottom-1 right-4 z-30 flex h-8 w-8 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-sm transition-colors hover:bg-black/65"
        >
          {pausado ? <Play className="h-4 w-4" aria-hidden /> : <Pause className="h-4 w-4" aria-hidden />}
        </button>
      )}

      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
        {esHalloween && <HalloweenAccents />}
        {decoracionDeTema(temaActivo).efecto === "nieve" && <AcentosNavidad />}
      </div>

      <div className="relative mx-auto flex min-h-[620px] max-w-7xl flex-col justify-end px-4 pb-10 pt-24 sm:px-6 md:min-h-[680px] lg:px-8">
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
          className="max-w-3xl"
        >
          <CuentaRegresivaTemporada />
          <h1 className="text-balance text-[42px] font-extrabold leading-[1.02] tracking-[-0.03em] text-white sm:text-6xl lg:text-[76px]">
            {t("hero.titulo1")} {t("hero.titulo2")} <span className="text-[#F3D77A]">{t("hero.titulo3")}</span>
          </h1>
          <p className="mt-5 max-w-xl text-pretty text-base leading-relaxed text-white/85 sm:text-lg">{t("hero.sub")}</p>
          {conVuelos && vueloDesde != null && (
            <Link
              to="/vuelos?orden=precio"
              className="group mt-6 inline-flex items-baseline gap-2 text-white"
            >
              <span className="text-sm text-white/75">Vuelos desde</span>
              <span className="text-3xl font-extrabold tabular-nums text-[#F3D77A] sm:text-4xl">
                {`$${Math.round(vueloDesde).toLocaleString("es-CO")}`}
              </span>
              <span className="text-sm text-white/75">por persona</span>
              <ArrowRight className="h-4 w-4 self-center text-white/75 transition-transform group-hover:translate-x-1" aria-hidden />
            </Link>
          )}
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
          className="mt-8"
        >
          <BuscadorInicio />
        </motion.div>
      </div>
    </section>
  );
}

function prefiereMenosMovimiento(): boolean {
  if (typeof window === "undefined") return false;
  return (
    document.documentElement.classList.contains("a11y-movimiento") ||
    !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
}
