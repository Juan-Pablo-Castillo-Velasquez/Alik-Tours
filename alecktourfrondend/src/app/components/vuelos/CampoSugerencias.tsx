import { Building2, MapPin, PlaneTakeoff, SearchX, X, type LucideIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { plano, type Sugerencia } from "./sugerencias";

/** Resalta la parte del texto que coincide con lo escrito (sin importar tildes). */
function Resaltado({ texto, consulta }: { texto: string; consulta: string }) {
  const q = plano(consulta.trim());
  if (!q) return <>{texto}</>;
  const i = plano(texto).indexOf(q);
  if (i < 0) return <>{texto}</>;
  return (
    <>
      {texto.slice(0, i)}
      <mark className="rounded-[3px] bg-[var(--gold)]/25 text-foreground">{texto.slice(i, i + q.length)}</mark>
      {texto.slice(i + q.length)}
    </>
  );
}

const ICONO: Record<Sugerencia["tipo"], LucideIcon> = {
  lugar: MapPin,
  aerolinea: PlaneTakeoff,
  "sin-vuelos": SearchX,
};

interface Props {
  etiqueta: string;
  icono: LucideIcon;
  valor: string;
  onCambio: (texto: string) => void;
  /** Al elegir una sugerencia (clic, Enter o toque). */
  onElegir: (s: Sugerencia) => void;
  /** Recibe lo escrito y devuelve las coincidencias. */
  sugerir: (consulta: string) => Sugerencia[];
  placeholder?: string;
  maxLength?: number;
  /** Título de la lista cuando el campo está vacío. */
  tituloVacio?: string;
  /** Mensaje cuando lo escrito no coincide con nada. */
  textoSinResultados?: string;
  className?: string;
  claseCampo: string;
  extraDerecha?: ReactNode;
}

/**
 * Campo de texto con sugerencias mientras se escribe (combobox accesible):
 * flechas para moverse, Enter para elegir, Escape para cerrar; el lector de
 * pantalla anuncia cuántas coincidencias hay.
 */
export default function CampoSugerencias({
  etiqueta,
  icono: Icono,
  valor,
  onCambio,
  onElegir,
  sugerir,
  placeholder,
  maxLength = 80,
  tituloVacio = "Sugerencias",
  textoSinResultados,
  className = "",
  claseCampo,
  extraDerecha,
}: Props) {
  const id = useId();
  const idLista = `${id}-lista`;
  const [abierto, setAbierto] = useState(false);
  const [activa, setActiva] = useState(-1);
  const contenedor = useRef<HTMLDivElement>(null);
  const campo = useRef<HTMLInputElement>(null);

  const opciones = useMemo(() => (abierto ? sugerir(valor) : []), [abierto, sugerir, valor]);

  useEffect(() => setActiva(-1), [valor]);

  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: PointerEvent) => {
      if (!contenedor.current?.contains(e.target as Node)) setAbierto(false);
    };
    document.addEventListener("pointerdown", fuera);
    return () => document.removeEventListener("pointerdown", fuera);
  }, [abierto]);

  function elegir(s: Sugerencia) {
    onElegir(s);
    setAbierto(false);
    setActiva(-1);
  }

  function teclas(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setAbierto(true);
      setActiva((i) => (opciones.length ? (i + 1) % opciones.length : -1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiva((i) => (opciones.length ? (i <= 0 ? opciones.length - 1 : i - 1) : -1));
    } else if (e.key === "Enter" && abierto && activa >= 0 && opciones[activa]) {
      e.preventDefault();
      elegir(opciones[activa]);
    } else if (e.key === "Enter") {
      // Enter sin opción marcada: se busca lo escrito (el formulario se envía).
      setAbierto(false);
    } else if (e.key === "Escape" && abierto) {
      e.preventDefault();
      setAbierto(false);
    } else if (e.key === "Tab") {
      setAbierto(false);
    }
  }

  const mostrarLista = abierto && (opciones.length > 0 || valor.trim().length >= 2);
  const anuncio = !abierto
    ? ""
    : opciones.length
      ? `${opciones.length} ${opciones.length === 1 ? "coincidencia" : "coincidencias"}. Usa las flechas para elegir.`
      : valor.trim().length >= 2
        ? "Sin coincidencias."
        : "";

  return (
    <div ref={contenedor} className={`relative text-xs font-medium text-muted-foreground ${className}`}>
      <label htmlFor={`${id}-campo`} className="text-xs font-medium text-muted-foreground">
        {etiqueta}
      </label>
      <span className="relative mt-1 block">
        <Icono className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-primary" aria-hidden />
        <input
          ref={campo}
          id={`${id}-campo`}
          role="combobox"
          aria-expanded={mostrarLista}
          aria-controls={idLista}
          aria-autocomplete="list"
          aria-activedescendant={activa >= 0 ? `${id}-op-${activa}` : undefined}
          autoComplete="off"
          spellCheck={false}
          maxLength={maxLength}
          value={valor}
          placeholder={placeholder}
          onChange={(e) => {
            onCambio(e.target.value);
            setAbierto(true);
          }}
          onFocus={() => setAbierto(true)}
          onKeyDown={teclas}
          className={`${claseCampo} ${valor ? "pr-9" : ""}`}
        />
        {valor && (
          <button
            type="button"
            aria-label={`Borrar ${etiqueta.toLowerCase()}`}
            onClick={() => {
              onCambio("");
              setAbierto(true);
              campo.current?.focus();
            }}
            className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" aria-hidden />
          </button>
        )}
        {extraDerecha}
      </span>

      <span className="sr-only" role="status" aria-live="polite">
        {anuncio}
      </span>

      <AnimatePresence>
        {mostrarLista && (
          <motion.div
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.14, ease: [0.23, 1, 0.32, 1] }}
            style={{ transformOrigin: "top left" }}
            className="absolute left-0 right-0 top-full z-[60] mt-2 max-h-[min(22rem,55vh)] overflow-y-auto sm:right-auto sm:w-[min(26rem,calc(100vw-2rem))] rounded-2xl border border-border bg-popover text-popover-foreground shadow-2xl shadow-primary/10"
          >
            {!valor.trim() && opciones.length > 0 && (
              <p className="px-4 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{tituloVacio}</p>
            )}
            <ul id={idLista} role="listbox" aria-label={etiqueta} className="max-h-80 overflow-y-auto p-1.5">
              {opciones.map((s, i) => {
                const IconoFila = ICONO[s.tipo];
                const sinVuelos = s.tipo === "sin-vuelos";
                return (
                  <li
                    key={s.clave}
                    id={`${id}-op-${i}`}
                    role="option"
                    aria-selected={i === activa}
                    onPointerDown={(e) => e.preventDefault()}
                    onClick={() => elegir(s)}
                    onPointerMove={() => setActiva(i)}
                    className={`flex cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2 transition-colors ${
                      i === activa ? "bg-primary/[0.07]" : ""
                    } ${sinVuelos ? "opacity-75" : ""}`}
                  >
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[11px] font-extrabold tracking-wide ${
                        s.destacada
                          ? "bg-primary text-primary-foreground"
                          : sinVuelos
                            ? "bg-muted text-muted-foreground"
                            : "bg-primary/10 text-primary"
                      }`}
                      aria-hidden
                    >
                      {s.codigo ? s.codigo : <IconoFila className="h-4 w-4" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-foreground">
                        <Resaltado texto={s.titulo} consulta={valor} />
                      </span>
                      {s.detalle && (
                        <span className="flex items-center gap-1 truncate text-xs font-normal text-muted-foreground">
                          {s.tipo === "lugar" && s.codigo && <Building2 className="h-3 w-3 shrink-0" aria-hidden />}
                          <span className="truncate">
                            <Resaltado texto={s.detalle} consulta={valor} />
                          </span>
                        </span>
                      )}
                    </span>
                    {s.meta && (
                      <span
                        className={`max-w-[9.5rem] shrink-0 rounded-full px-2 py-0.5 text-right text-[11px] font-semibold leading-tight ${
                          s.destacada
                            ? "bg-success/15 text-success"
                            : sinVuelos
                              ? "text-muted-foreground"
                              : "bg-muted text-muted-foreground"
                        }`}
                      >
                        {s.meta}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
            {opciones.length === 0 && (
              <div className="flex items-center gap-3 px-4 py-4 text-sm text-muted-foreground">
                <SearchX className="h-5 w-5 shrink-0" aria-hidden />
                <span>{textoSinResultados ?? `No encontramos «${valor.trim()}». Prueba con la ciudad, el país o el código del aeropuerto (p. ej. BOG).`}</span>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
