import { useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import { AlignCenter, AlignLeft, Monitor, Smartphone } from "lucide-react";
import {
  esBloqueInicio,
  VARIANTES,
  varianteDe,
  type EstiloSeccion,
} from "../../sitio/estiloSeccion";
import { CampoImagen } from "./CamposAvanzados";
import { grupoSegmentos, segmento } from "./estilosPanel";

// Diseño de una sección ("rediseñar"): opciones seguras de una lista blanca
// (backend: EstiloSeccion en app/schemas/sitio_schema.py). Nada de CSS libre.

interface Opcion<T extends string> {
  valor: T;
  etiqueta: string;
  icono?: ReactNode;
}

/** Grupo de opciones excluyentes con el patrón radiogroup (flechas para moverse). */
export function Segmentado<T extends string>({
  etiqueta,
  opciones,
  valor,
  onChange,
}: {
  etiqueta: string;
  opciones: Opcion<T>[];
  valor: T;
  onChange: (v: T) => void;
}) {
  const id = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const actual = Math.max(0, opciones.findIndex((o) => o.valor === valor));
  function teclas(e: KeyboardEvent) {
    const delta = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!delta) return;
    e.preventDefault();
    const j = (actual + delta + opciones.length) % opciones.length;
    onChange(opciones[j].valor);
    refs.current[j]?.focus();
  }
  return (
    <div>
      <p id={id} className="mb-1.5 text-xs font-semibold text-muted-foreground">
        {etiqueta}
      </p>
      <div role="radiogroup" aria-labelledby={id} className={grupoSegmentos}>
        {opciones.map((o, i) => (
          <button
            key={o.valor}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={i === actual}
            tabIndex={i === actual ? 0 : -1}
            onClick={() => onChange(o.valor)}
            onKeyDown={teclas}
            className={segmento(i === actual)}
          >
            {o.icono}
            {o.etiqueta}
          </button>
        ))}
      </div>
    </div>
  );
}

const FONDOS: { valor: EstiloSeccion["fondo"]; etiqueta: string; muestra: string }[] = [
  { valor: "ninguno", etiqueta: "Sin fondo", muestra: "bg-background" },
  { valor: "claro", etiqueta: "Claro", muestra: "bg-muted" },
  { valor: "marca", etiqueta: "Color de marca", muestra: "bg-primary" },
  { valor: "oscuro", etiqueta: "Oscuro", muestra: "bg-[color-mix(in_srgb,var(--primary)_22%,#0e0a0c)]" },
  { valor: "imagen", etiqueta: "Imagen", muestra: "bg-gradient-to-br from-sky-400 to-amber-300" },
];

function Casilla({ etiqueta, ayuda, valor, onChange, icono }: { etiqueta: string; ayuda?: string; valor: boolean; onChange: (v: boolean) => void; icono?: ReactNode }) {
  const id = useId();
  return (
    <div className="flex items-start gap-3">
      <input
        id={id}
        type="checkbox"
        checked={valor}
        onChange={(e) => onChange(e.target.checked)}
        aria-describedby={ayuda ? `${id}-ayuda` : undefined}
        className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--primary)]"
      />
      <div>
        <label htmlFor={id} className="flex items-center gap-1.5 text-sm font-medium text-foreground">
          {icono}
          {etiqueta}
        </label>
        {ayuda && (
          <p id={`${id}-ayuda`} className="mt-0.5 text-xs text-muted-foreground">
            {ayuda}
          </p>
        )}
      </div>
    </div>
  );
}

interface Props {
  tipo: string;
  estilo: EstiloSeccion;
  onChange: (estilo: EstiloSeccion) => void;
  error?: string;
}

export default function PanelDiseno({ tipo, estilo, onChange, error }: Props) {
  const idFondo = useId();
  const cambiar = <K extends keyof EstiloSeccion>(clave: K, valor: EstiloSeccion[K]) => onChange({ ...estilo, [clave]: valor });
  const inicio = esBloqueInicio(tipo);
  const variantes = VARIANTES[tipo];

  return (
    <div className="space-y-6">
      {inicio ? (
        <p className="rounded-xl bg-muted/60 p-3 text-xs text-muted-foreground">
          Este bloque del inicio trae su propio diseño. Aquí puedes elegir en qué dispositivos se ve y si aparece con una animación suave.
        </p>
      ) : (
        <>
          {variantes && (
            <Segmentado
              etiqueta="Diseño del bloque"
              opciones={variantes.map((v) => ({ valor: v.valor, etiqueta: v.etiqueta }))}
              valor={varianteDe(tipo, estilo)}
              onChange={(v) => cambiar("variante", v)}
            />
          )}

          <div>
            <p id={idFondo} className="mb-1.5 text-xs font-semibold text-muted-foreground">
              Fondo
            </p>
            <div role="radiogroup" aria-labelledby={idFondo} className="grid grid-cols-5 gap-2">
              {FONDOS.map((f) => {
                const activo = estilo.fondo === f.valor;
                return (
                  <button
                    key={f.valor}
                    type="button"
                    role="radio"
                    aria-checked={activo}
                    onClick={() => cambiar("fondo", f.valor)}
                    className={`group flex flex-col items-center gap-1.5 rounded-xl p-1.5 text-[11px] font-medium leading-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${
                      activo ? "text-foreground" : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`h-9 w-full rounded-lg border ${f.muestra} ${activo ? "border-primary ring-2 ring-primary/40" : "border-border"}`}
                    />
                    {f.etiqueta}
                  </button>
                );
              })}
            </div>
          </div>

          {estilo.fondo === "imagen" && (
            <div className="space-y-4 rounded-xl border border-border p-3">
              <CampoImagen
                campo={{ tipo: "imagen", nombre: "fondo_imagen_url", etiqueta: "Imagen de fondo", obligatorio: true }}
                valor={estilo.fondo_imagen_url}
                onChange={(v) => cambiar("fondo_imagen_url", v)}
              />
              <Segmentado
                etiqueta="Velo oscuro sobre la imagen (para que el texto se lea)"
                opciones={[
                  { valor: "suave", etiqueta: "Suave" },
                  { valor: "media", etiqueta: "Medio" },
                  { valor: "fuerte", etiqueta: "Fuerte" },
                ]}
                valor={estilo.superposicion}
                onChange={(v) => cambiar("superposicion", v)}
              />
            </div>
          )}

          <Segmentado
            etiqueta="Espacio arriba y abajo"
            opciones={[
              { valor: "compacto", etiqueta: "Compacto" },
              { valor: "normal", etiqueta: "Normal" },
              { valor: "amplio", etiqueta: "Amplio" },
            ]}
            valor={estilo.espaciado}
            onChange={(v) => cambiar("espaciado", v)}
          />
          <Segmentado
            etiqueta="Ancho del contenido"
            opciones={[
              { valor: "normal", etiqueta: "Normal" },
              { valor: "ancho", etiqueta: "Ancho" },
              { valor: "completo", etiqueta: "Completo" },
            ]}
            valor={estilo.ancho}
            onChange={(v) => cambiar("ancho", v)}
          />
          <Segmentado
            etiqueta="Alineación"
            opciones={[
              { valor: "izquierda", etiqueta: "Izquierda", icono: <AlignLeft className="h-3.5 w-3.5" aria-hidden="true" /> },
              { valor: "centro", etiqueta: "Centro", icono: <AlignCenter className="h-3.5 w-3.5" aria-hidden="true" /> },
            ]}
            valor={estilo.alineacion}
            onChange={(v) => cambiar("alineacion", v)}
          />
        </>
      )}

      <fieldset className="space-y-3 border-t border-border pt-5">
        <legend className="sr-only">Animación y dispositivos</legend>
        <Casilla
          etiqueta="Aparecer suavemente al hacer scroll"
          ayuda="Se desactiva sola para quien pidió reducir el movimiento en su equipo."
          valor={estilo.animacion === "suave"}
          onChange={(v) => cambiar("animacion", v ? "suave" : "ninguna")}
        />
        <Casilla
          etiqueta="Ocultar en celulares"
          icono={<Smartphone className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />}
          valor={estilo.ocultar_movil}
          onChange={(v) => cambiar("ocultar_movil", v)}
        />
        <Casilla
          etiqueta="Ocultar en tabletas grandes y computadores"
          icono={<Monitor className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />}
          valor={estilo.ocultar_escritorio}
          onChange={(v) => cambiar("ocultar_escritorio", v)}
        />
      </fieldset>
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
