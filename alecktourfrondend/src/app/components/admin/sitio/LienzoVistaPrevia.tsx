import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Plus } from "lucide-react";
import type { Seccion } from "../../../services/sitio.service";
import RenderSecciones from "../../sitio/RenderSecciones";
import { ANCHO_DISPOSITIVO, esMensajeLienzo, nombreTipo, RUTA_LIENZO, type Dispositivo, type MensajeEditor } from "./protocoloLienzo";


/** Botón "+" entre secciones (en el lienzo). */
export function BotonInsertar({ posicion, onInsertar }: { posicion: number; onInsertar: (posicion: number) => void }) {
  return (
    <div className="group relative z-10 flex h-0 items-center justify-center">
      <span aria-hidden="true" className="absolute inset-x-6 top-0 h-px bg-primary opacity-0 transition-opacity duration-150 group-hover:opacity-60 group-focus-within:opacity-60" />
      <button
        type="button"
        data-lienzo-control
        onClick={() => onInsertar(posicion)}
        className="relative inline-flex -translate-y-0 items-center gap-1 rounded-full bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground opacity-0 shadow-md transition-opacity duration-150 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2 group-hover:opacity-100"
      >
        <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Agregar sección aquí
      </button>
    </div>
  );
}

interface Props {
  secciones: Seccion[];
  seleccionada: number | null;
  dispositivo: Dispositivo;
  onSeleccionar: (id: number) => void;
  onInsertar: (posicion: number) => void;
  /** "en-linea" pinta sin iframe (pruebas). El iframe da media queries reales. */
  modo?: "iframe" | "en-linea";
}

export default function LienzoVistaPrevia({ secciones, seleccionada, dispositivo, onSeleccionar, onInsertar, modo = "iframe" }: Props) {
  const contenedor = useRef<HTMLDivElement>(null);
  const iframe = useRef<HTMLIFrameElement>(null);
  const [listo, setListo] = useState(false);
  const [medida, setMedida] = useState({ ancho: 0, alto: 0 });
  const ancho = ANCHO_DISPOSITIVO[dispositivo];

  useLayoutEffect(() => {
    const el = contenedor.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const obs = new ResizeObserver(([e]) => setMedida({ ancho: e.contentRect.width, alto: e.contentRect.height }));
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  // Mensajes del lienzo: solo del mismo origen y de NUESTRO iframe.
  useEffect(() => {
    if (modo !== "iframe") return;
    const alMensaje = (e: MessageEvent) => {
      if (!esMensajeLienzo(e) || e.source !== iframe.current?.contentWindow) return;
      if (e.data.tipo === "listo") setListo(true);
      else if (e.data.tipo === "seleccionar") onSeleccionar(e.data.id);
      else if (e.data.tipo === "insertar") onInsertar(e.data.posicion);
    };
    window.addEventListener("message", alMensaje);
    return () => window.removeEventListener("message", alMensaje);
  }, [modo, onSeleccionar, onInsertar]);

  useEffect(() => {
    if (modo !== "iframe" || !listo) return;
    const msg: MensajeEditor = { fuente: "alik-editor", tipo: "render", secciones, seleccionada };
    iframe.current?.contentWindow?.postMessage(msg, window.location.origin);
  }, [modo, listo, secciones, seleccionada]);

  useEffect(() => {
    if (seleccionada === null) return;
    if (modo === "iframe") {
      if (!listo) return;
      const msg: MensajeEditor = { fuente: "alik-editor", tipo: "desplazar", id: seleccionada };
      iframe.current?.contentWindow?.postMessage(msg, window.location.origin);
    } else {
      contenedor.current?.querySelector(`[data-seccion-id="${seleccionada}"]`)?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
    }
  }, [modo, listo, seleccionada]);

  const escala = medida.ancho > 0 ? Math.min(1, (medida.ancho - 32) / ancho) : 1;
  const marco = dispositivo === "escritorio" ? "rounded-lg" : "rounded-[1.75rem] ring-8 ring-foreground/85";

  return (
    <div ref={contenedor} className="relative h-full w-full overflow-auto bg-[color-mix(in_srgb,var(--muted)_70%,var(--background))]" data-dispositivo={dispositivo}>
      <div className="flex min-h-full justify-center px-4 py-6">
        <div
          className={`shrink-0 overflow-hidden bg-background shadow-[0_20px_50px_-24px_rgb(0_0_0/0.45)] transition-[width] duration-200 ease-out ${marco}`}
          style={{ width: ancho * escala, height: modo === "iframe" ? Math.max(medida.alto - 48, 400) : undefined }}
          data-testid="marco-dispositivo"
        >
          {modo === "iframe" ? (
            <iframe
              ref={iframe}
              src={RUTA_LIENZO}
              title={`Vista previa en ${dispositivo === "movil" ? "celular" : dispositivo}`}
              className="block origin-top-left border-0 bg-background"
              style={{ width: ancho, height: `${100 / escala}%`, transform: `scale(${escala})` }}
            />
          ) : (
            <div style={{ width: ancho * escala }}>
              <RenderSecciones
                secciones={secciones}
                lienzo={{
                  seleccionada,
                  onSeleccionar,
                  nombreDe: nombreTipo,
                  renderInsertar: (p) => <BotonInsertar key={`mas-${p}`} posicion={p} onInsertar={onInsertar} />,
                }}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
