import { useEffect, useRef, useState, type DragEvent } from "react";
import { ArrowDown, ArrowUp, Copy, Eye, EyeOff, GripVertical, Plus, Trash2 } from "lucide-react";
import type { Seccion } from "../../../services/sitio.service";
import { normalizarEstilo } from "../../sitio/estiloSeccion";
import { infoTipo, resumenSeccion } from "../../sitio/tiposSeccion";
import { btnIcono, btnSecundario } from "./estilosPanel";
import { MiniaturaBloque } from "./GaleriaBloques";

// Lista de secciones del editor (como las "capas" de un diseñador):
// arrastrar y soltar para reordenar, con alternativa por teclado (botones
// Subir/Bajar que conservan el foco), ocultar, duplicar y borrar.

interface Props {
  secciones: Seccion[];
  seleccionada: number | null;
  onSeleccionar: (id: number) => void;
  onMover: (desde: number, hasta: number) => void;
  onAlternarVisible: (s: Seccion) => void;
  onDuplicar: (s: Seccion) => void;
  onBorrar: (s: Seccion) => void;
  onAgregar: (posicion: number) => void;
}

export default function ListaCapas({ secciones, seleccionada, onSeleccionar, onMover, onAlternarVisible, onDuplicar, onBorrar, onAgregar }: Props) {
  const [arrastrando, setArrastrando] = useState<number | null>(null);
  const [destino, setDestino] = useState<number | null>(null);
  const botones = useRef(new Map<string, HTMLButtonElement | null>());
  const foco = useRef<string | null>(null);

  // Tras mover con teclado, el foco sigue al botón usado (o al otro si
  // quedó deshabilitado en un extremo) para poder seguir moviendo.
  useEffect(() => {
    if (!foco.current) return;
    const el = botones.current.get(foco.current);
    if (el && !el.disabled) el.focus();
    else {
      const [id, dir] = foco.current.split(":");
      botones.current.get(`${id}:${dir === "subir" ? "bajar" : "subir"}`)?.focus();
    }
    foco.current = null;
  }, [secciones]);

  const mover = (i: number, delta: number) => {
    foco.current = `${secciones[i].id}:${delta < 0 ? "subir" : "bajar"}`;
    onMover(i, i + delta);
  };

  function alSoltar(e: DragEvent, i: number) {
    e.preventDefault();
    if (arrastrando !== null) {
      const hasta = arrastrando < i ? i - 1 : i;
      if (hasta !== arrastrando) onMover(arrastrando, hasta);
    }
    setArrastrando(null);
    setDestino(null);
  }

  if (secciones.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-border px-5 py-8 text-center">
        <p className="font-semibold text-foreground">Página en blanco</p>
        <p className="mt-1 text-sm text-muted-foreground">Empieza con una portada o un texto.</p>
        <button type="button" className={`${btnSecundario} mt-4`} onClick={() => onAgregar(0)}>
          <Plus className="h-4 w-4" aria-hidden="true" /> Agregar la primera sección
        </button>
      </div>
    );
  }

  return (
    <ol className="space-y-1.5" aria-label="Secciones de la página" onDragLeave={() => setDestino(null)}>
      {secciones.map((s, i) => {
        const info = infoTipo(s.tipo);
        const nombre = info?.nombre ?? s.tipo;
        const elegida = seleccionada === s.id;
        const estilo = normalizarEstilo(s.estilo);
        const notas = [
          !s.visible && "oculta",
          estilo.ocultar_movil && "sin celular",
          estilo.ocultar_escritorio && "sin computador",
        ].filter(Boolean);
        return (
          <li
            key={s.id}
            onDragOver={(e) => {
              if (arrastrando === null) return;
              e.preventDefault();
              const caja = e.currentTarget.getBoundingClientRect();
              setDestino(e.clientY < caja.top + caja.height / 2 ? i : i + 1);
            }}
            onDrop={(e) => alSoltar(e, destino ?? i)}
            className="relative"
          >
            {destino === i && arrastrando !== null && <span aria-hidden="true" className="absolute -top-1 left-2 right-2 h-0.5 rounded bg-primary" />}
            <div
              draggable
              onDragStart={(e) => {
                setArrastrando(i);
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", String(s.id));
              }}
              onDragEnd={() => {
                setArrastrando(null);
                setDestino(null);
              }}
              className={`group flex items-center gap-2 rounded-xl border p-1.5 pr-1 transition-colors duration-150 ${
                elegida ? "border-primary bg-primary/[0.06]" : "border-border bg-card hover:border-primary/30"
              } ${arrastrando === i ? "opacity-50" : ""}`}
            >
              <span className="cursor-grab text-muted-foreground/70 active:cursor-grabbing" aria-hidden="true" title="Arrastra para mover">
                <GripVertical className="h-4 w-4" />
              </span>
              <button
                type="button"
                onClick={() => onSeleccionar(s.id)}
                aria-current={elegida ? "true" : undefined}
                className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
              >
                <span className={`w-12 shrink-0 ${s.visible ? "" : "opacity-40"}`}>
                  <span className="block origin-left scale-[0.75]">
                    <MiniaturaBloque tipo={s.tipo} />
                  </span>
                </span>
                <span className="min-w-0">
                  <span className={`block truncate text-sm font-semibold ${s.visible ? "text-foreground" : "text-muted-foreground"}`}>
                    <span className="sr-only">{`${i + 1}. `}</span>
                    {nombre}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {[resumenSeccion(s.datos), ...notas].filter(Boolean).join(" · ") || info?.descripcion}
                  </span>
                </span>
              </button>
              <div className="flex items-center">
                <button
                  type="button"
                  ref={(el) => {
                    botones.current.set(`${s.id}:subir`, el);
                  }}
                  className={`${btnIcono} h-8 w-8`}
                  disabled={i === 0}
                  onClick={() => mover(i, -1)}
                  aria-label={`Subir «${nombre}»`}
                  title="Subir"
                >
                  <ArrowUp className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  ref={(el) => {
                    botones.current.set(`${s.id}:bajar`, el);
                  }}
                  className={`${btnIcono} h-8 w-8`}
                  disabled={i === secciones.length - 1}
                  onClick={() => mover(i, 1)}
                  aria-label={`Bajar «${nombre}»`}
                  title="Bajar"
                >
                  <ArrowDown className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className={`${btnIcono} h-8 w-8`}
                  onClick={() => onAlternarVisible(s)}
                  aria-label={s.visible ? `Ocultar «${nombre}»` : `Mostrar «${nombre}»`}
                  aria-pressed={!s.visible}
                  title={s.visible ? "Ocultar" : "Mostrar"}
                >
                  {s.visible ? <Eye className="h-4 w-4" aria-hidden="true" /> : <EyeOff className="h-4 w-4" aria-hidden="true" />}
                </button>
                <button type="button" className={`${btnIcono} h-8 w-8`} onClick={() => onDuplicar(s)} aria-label={`Duplicar «${nombre}»`} title="Duplicar">
                  <Copy className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className={`${btnIcono} h-8 w-8 hover:text-destructive`}
                  onClick={() => onBorrar(s)}
                  aria-label={`Eliminar «${nombre}»`}
                  title="Eliminar"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
            {destino === secciones.length && i === secciones.length - 1 && arrastrando !== null && (
              <span aria-hidden="true" className="absolute -bottom-1 left-2 right-2 h-0.5 rounded bg-primary" />
            )}
          </li>
        );
      })}
    </ol>
  );
}
