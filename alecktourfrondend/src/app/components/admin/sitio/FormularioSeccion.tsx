import { useId, useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import { ArrowDown, ArrowUp, ChevronDown, GripVertical, Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import type { FuenteCatalogo } from "../../sitio/catalogoDestacados";
import type { Campo } from "../../sitio/tiposSeccion";
import { campoVisible, datosVacios } from "../../sitio/tiposSeccion";
import { CampoBooleano, CampoCatalogo, CampoIcono, CampoImagen, CampoInsercion, CampoNumero, CampoRico } from "./CamposAvanzados";
import { inputCls, labelCls } from "../types";

// Formulario generado a partir de la configuración de campos de cada tipo
// de sección (components/sitio/tiposSeccion.ts). Solo texto plano: no hay
// editor de HTML a propósito (ver backend/app/schemas/sitio_schema.py).

type Datos = Record<string, unknown>;

interface Props {
  campos: Campo[];
  datos: Datos;
  onChange: (datos: Datos) => void;
  errores: Record<string, string>;
  /** Prefijo de la ruta de errores ("items.0.") en listas anidadas. */
  prefijo?: string;
}

const btnIcono =
  "p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50";

function mover<T>(lista: T[], i: number, delta: number): T[] {
  const j = i + delta;
  if (j < 0 || j >= lista.length) return lista;
  const copia = [...lista];
  [copia[i], copia[j]] = [copia[j], copia[i]];
  return copia;
}

/** Mueve el elemento `desde` a la posición `hasta`. */
function moverA<T>(lista: T[], desde: number, hasta: number): T[] {
  if (desde === hasta || hasta < 0 || hasta >= lista.length) return lista;
  const copia = [...lista];
  const [x] = copia.splice(desde, 1);
  copia.splice(hasta, 0, x);
  return copia;
}

// Reordenar ítems de una lista arrastrando la manija (ratón o táctil con
// arrastrar y soltar nativo) o con el teclado: foco en la manija y flechas
// arriba/abajo. Cada movimiento se anuncia en una región aria-live.
function useArrastre<T>(items: T[], onChange: (v: T[]) => void, etiqueta: string) {
  const [arrastrando, setArrastrando] = useState<number | null>(null);
  const [sobre, setSobre] = useState<number | null>(null);
  const [anuncio, setAnuncio] = useState("");
  const manijas = useRef<(HTMLButtonElement | null)[]>([]);
  const mover = (desde: number, hasta: number) => {
    if (hasta < 0 || hasta >= items.length || desde === hasta) return;
    onChange(moverA(items, desde, hasta));
    setAnuncio(`${etiqueta} ${desde + 1} movida a la posición ${hasta + 1} de ${items.length}.`);
  };
  return {
    anuncio,
    manija: (i: number) => ({
      ref: (el: HTMLButtonElement | null) => {
        manijas.current[i] = el;
      },
      onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => {
        const destino = e.key === "ArrowUp" ? i - 1 : e.key === "ArrowDown" ? i + 1 : null;
        if (destino === null || destino < 0 || destino >= items.length) return;
        e.preventDefault();
        mover(i, destino);
        requestAnimationFrame(() => manijas.current[destino]?.focus());
      },
    }),
    contenedor: (i: number) => ({
      draggable: true,
      onDragStart: (e: DragEvent<HTMLElement>) => {
        // Solo se arrastra desde la manija: los campos siguen permitiendo seleccionar texto.
        if (!(e.target as HTMLElement).closest?.("[data-manija]") && e.target !== e.currentTarget) {
          e.preventDefault();
          return;
        }
        setArrastrando(i);
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", String(i));
      },
      onDragOver: (e: DragEvent<HTMLElement>) => {
        if (arrastrando === null) return;
        e.preventDefault();
        setSobre(i);
      },
      onDrop: (e: DragEvent<HTMLElement>) => {
        e.preventDefault();
        if (arrastrando !== null) mover(arrastrando, i);
        setArrastrando(null);
        setSobre(null);
      },
      onDragEnd: () => {
        setArrastrando(null);
        setSobre(null);
      },
      "data-arrastrando": arrastrando === i || undefined,
      "data-sobre": (sobre === i && arrastrando !== i) || undefined,
    }),
  };
}

const ayudaManija = "Arrástrala, o enfócala y usa las flechas arriba y abajo para cambiar el orden.";

function Manija({ etiqueta, idAyuda, props }: { etiqueta: string; idAyuda: string; props: ReturnType<ReturnType<typeof useArrastre>["manija"]> }) {
  return (
    <button
      type="button"
      data-manija
      aria-label={`Mover ${etiqueta}`}
      aria-describedby={idAyuda}
      title={ayudaManija}
      className={`${btnIcono} cursor-grab active:cursor-grabbing`}
      {...props}
    >
      <GripVertical className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}

function MensajeError({ id, mensaje }: { id: string; mensaje?: string }) {
  if (!mensaje) return null;
  return (
    <p id={id} className="mt-1 text-xs text-destructive">
      {mensaje}
    </p>
  );
}

function CampoSimple({
  campo,
  valor,
  onChange,
  error,
}: {
  campo: Extract<Campo, { tipo: "texto" | "area" | "url" | "opciones" }>;
  valor: unknown;
  onChange: (v: string) => void;
  error?: string;
}) {
  const id = useId();
  const idError = `${id}-error`;
  const idAyuda = `${id}-ayuda`;
  const texto = typeof valor === "string" ? valor : "";
  const describedBy = [error ? idError : "", "ayuda" in campo && campo.ayuda ? idAyuda : ""].filter(Boolean).join(" ") || undefined;
  const comunes = {
    id,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": describedBy,
    className: `${inputCls} ${error ? "border-destructive" : ""}`,
  } as const;

  return (
    <div>
      <label htmlFor={id} className={labelCls}>
        {campo.etiqueta}
        {"obligatorio" in campo && campo.obligatorio && <span aria-hidden="true"> *</span>}
      </label>
      {campo.tipo === "opciones" ? (
        <select {...comunes} value={texto || campo.opciones[0].valor} onChange={(e) => onChange(e.target.value)}>
          {campo.opciones.map((o) => (
            <option key={o.valor} value={o.valor}>
              {o.etiqueta}
            </option>
          ))}
        </select>
      ) : campo.tipo === "area" ? (
        <textarea
          {...comunes}
          rows={campo.filas ?? 3}
          maxLength={campo.max}
          value={texto}
          required={campo.obligatorio}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <input
          {...comunes}
          type="text"
          inputMode={campo.tipo === "url" ? "url" : undefined}
          maxLength={campo.tipo === "url" ? 500 : campo.max}
          value={texto}
          required={campo.obligatorio}
          placeholder={campo.tipo === "url" ? "https://… o /ruta" : undefined}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
      {"ayuda" in campo && campo.ayuda && (
        <p id={idAyuda} className="mt-1 text-xs text-muted-foreground">
          {campo.ayuda}
        </p>
      )}
      <MensajeError id={idError} mensaje={error} />
    </div>
  );
}

function ListaTextos({
  campo,
  valor,
  onChange,
  errores,
  ruta,
}: {
  campo: Extract<Campo, { tipo: "lista_textos" }>;
  valor: unknown;
  onChange: (v: string[]) => void;
  errores: Record<string, string>;
  ruta: string;
}) {
  const id = useId();
  const items = Array.isArray(valor) ? (valor as string[]) : [];
  const arrastre = useArrastre(items, onChange, campo.etiquetaItem);
  return (
    <fieldset className="space-y-3">
      <legend className={labelCls}>{campo.etiqueta}</legend>
      <p className="sr-only" aria-live="polite">{arrastre.anuncio}</p>
      <span id={`${ruta}-ayuda-orden`} className="sr-only">{ayudaManija}</span>
      {items.length === 0 && <p className="text-xs text-muted-foreground">Todavía no hay ningún {campo.etiquetaItem.toLowerCase()}.</p>}
      {items.map((t, i) => {
        const idCampo = `${id}-${i}`;
        const error = errores[`${ruta}.${i}`];
        return (
          <div key={i} {...arrastre.contenedor(i)} className="flex items-start gap-2 rounded-xl data-[arrastrando]:opacity-50 data-[sobre]:ring-2 data-[sobre]:ring-primary/40">
            <div className="pt-1">
              <Manija etiqueta={`${campo.etiquetaItem.toLowerCase()} ${i + 1}`} idAyuda={`${ruta}-ayuda-orden`} props={arrastre.manija(i)} />
            </div>
            <div className="flex-1">
              <label htmlFor={idCampo} className="sr-only">
                {`${campo.etiquetaItem} ${i + 1}`}
              </label>
              <textarea
                id={idCampo}
                rows={3}
                maxLength={campo.max}
                value={t}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? `${idCampo}-error` : undefined}
                onChange={(e) => onChange(items.map((x, k) => (k === i ? e.target.value : x)))}
                className={`${inputCls} ${error ? "border-destructive" : ""}`}
              />
              <MensajeError id={`${idCampo}-error`} mensaje={error} />
            </div>
            <div className="flex flex-col gap-1 pt-1">
              <button type="button" className={btnIcono} disabled={i === 0} onClick={() => onChange(mover(items, i, -1))} aria-label={`Subir ${campo.etiquetaItem.toLowerCase()} ${i + 1}`}>
                <ArrowUp className="h-4 w-4" aria-hidden="true" />
              </button>
              <button type="button" className={btnIcono} disabled={i === items.length - 1} onClick={() => onChange(mover(items, i, 1))} aria-label={`Bajar ${campo.etiquetaItem.toLowerCase()} ${i + 1}`}>
                <ArrowDown className="h-4 w-4" aria-hidden="true" />
              </button>
              <button type="button" className={`${btnIcono} hover:text-destructive`} onClick={() => onChange(items.filter((_, k) => k !== i))} aria-label={`Quitar ${campo.etiquetaItem.toLowerCase()} ${i + 1}`}>
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        );
      })}
      <button
        type="button"
        disabled={items.length >= campo.maxItems}
        onClick={() => onChange([...items, ""])}
        className="inline-flex items-center gap-1.5 rounded-lg bg-muted px-3 py-2 text-xs font-medium text-foreground hover:bg-muted/70 disabled:opacity-50"
      >
        <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Agregar {campo.etiquetaItem.toLowerCase()}
      </button>
    </fieldset>
  );
}

/** Texto corto para reconocer un ítem de la lista ("Playas del Caribe"). */
function resumenItem(item: Datos): string {
  for (const k of ["titulo", "nombre", "pregunta", "valor", "alt", "etiqueta"]) {
    const v = item?.[k];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return "";
}

function ListaObjetos({
  campo,
  valor,
  onChange,
  errores,
  ruta,
}: {
  campo: Extract<Campo, { tipo: "lista" }>;
  valor: unknown;
  onChange: (v: Datos[]) => void;
  errores: Record<string, string>;
  ruta: string;
}) {
  const items = Array.isArray(valor) ? (valor as Datos[]) : [];
  const etiqueta = campo.etiquetaItem.toLowerCase();
  const arrastre = useArrastre(items, onChange, campo.etiquetaItem);
  // Ítems plegados (por posición). Uno nuevo nace abierto.
  const [plegados, setPlegados] = useState<Set<number>>(() => new Set(items.length > 2 ? items.map((_, i) => i) : []));
  const alternar = (i: number) =>
    setPlegados((p) => {
      const n = new Set(p);
      if (n.has(i)) n.delete(i);
      else n.add(i);
      return n;
    });
  return (
    <fieldset className="space-y-2">
      <legend className={labelCls}>{campo.etiqueta}</legend>
      <p className="sr-only" aria-live="polite">{arrastre.anuncio}</p>
      <span id={`${ruta}-ayuda-orden`} className="sr-only">{ayudaManija}</span>
      {items.length === 0 && <p className="text-xs text-muted-foreground">Todavía no hay ninguna {etiqueta}.</p>}
      {items.map((item, i) => {
        const conError = Object.keys(errores).some((k) => k.startsWith(`${ruta}.${i}.`));
        const abierto = !plegados.has(i) || conError;
        const resumen = resumenItem(item);
        const idCuerpo = `${ruta}-${i}-cuerpo`;
        return (
          <div
            key={i}
            {...arrastre.contenedor(i)}
            className="rounded-xl border border-border bg-background/60 transition-[opacity,box-shadow] data-[arrastrando]:opacity-50 data-[sobre]:ring-2 data-[sobre]:ring-primary/40"
          >
            <div className="flex items-center gap-1 p-1.5">
              <Manija etiqueta={`${etiqueta} ${i + 1}`} idAyuda={`${ruta}-ayuda-orden`} props={arrastre.manija(i)} />
              <button
                type="button"
                onClick={() => alternar(i)}
                aria-expanded={abierto}
                aria-controls={idCuerpo}
                className="flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded-lg px-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
              >
                <span className="shrink-0 text-sm font-semibold text-foreground">{`${campo.etiquetaItem} ${i + 1}`}</span>
                {resumen && <span className="truncate text-xs text-muted-foreground">{resumen}</span>}
                <ChevronDown className={`ml-auto h-4 w-4 shrink-0 text-muted-foreground transition-transform ${abierto ? "rotate-180" : ""}`} aria-hidden="true" />
              </button>
              <button type="button" className={btnIcono} disabled={i === 0} onClick={() => onChange(mover(items, i, -1))} aria-label={`Subir ${etiqueta} ${i + 1}`}>
                <ArrowUp className="h-4 w-4" aria-hidden="true" />
              </button>
              <button type="button" className={btnIcono} disabled={i === items.length - 1} onClick={() => onChange(mover(items, i, 1))} aria-label={`Bajar ${etiqueta} ${i + 1}`}>
                <ArrowDown className="h-4 w-4" aria-hidden="true" />
              </button>
              <button type="button" className={`${btnIcono} hover:text-destructive`} onClick={() => onChange(items.filter((_, k) => k !== i))} aria-label={`Quitar ${etiqueta} ${i + 1}`}>
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            {abierto && (
              <div id={idCuerpo} className="border-t border-border p-4">
                <FormularioSeccion
                  campos={campo.campos}
                  datos={item ?? {}}
                  onChange={(nuevo) => onChange(items.map((x, k) => (k === i ? nuevo : x)))}
                  errores={errores}
                  prefijo={`${ruta}.${i}.`}
                />
              </div>
            )}
          </div>
        );
      })}
      <button
        type="button"
        disabled={items.length >= campo.maxItems}
        onClick={() => {
          setPlegados((p) => {
            const n = new Set(p);
            n.delete(items.length);
            return n;
          });
          onChange([...items, datosVacios(campo.campos)]);
        }}
        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-muted px-3 py-2 text-xs font-medium text-foreground hover:bg-muted/70 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
      >
        <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Agregar {etiqueta}
        <span className="text-muted-foreground">{`(${items.length}/${campo.maxItems})`}</span>
      </button>
    </fieldset>
  );
}

export default function FormularioSeccion({ campos, datos, onChange, errores, prefijo = "" }: Props) {
  const cambiar = (nombre: string, valor: unknown) => onChange({ ...datos, [nombre]: valor });
  const texto = (v: unknown) => (typeof v === "string" ? v : "");
  const visibles = campos.filter((c) => campoVisible(c, datos));
  const basicos = visibles.filter((c) => !c.avanzado);
  const avanzados = visibles.filter((c) => c.avanzado);
  const errorAvanzado = avanzados.some((c) => Object.keys(errores).some((k) => k === `${prefijo}${c.nombre}` || k.startsWith(`${prefijo}${c.nombre}.`)));
  const pintar = (lista: Campo[]) => lista.map((campo) => {
        const ruta = `${prefijo}${campo.nombre}`;
        const valor = datos[campo.nombre];
        const alCambiar = (v: unknown) => cambiar(campo.nombre, v);
        switch (campo.tipo) {
          case "lista_textos":
            return <ListaTextos key={campo.nombre} campo={campo} valor={valor} onChange={alCambiar} errores={errores} ruta={ruta} />;
          case "lista":
            return <ListaObjetos key={campo.nombre} campo={campo} valor={valor} onChange={alCambiar} errores={errores} ruta={ruta} />;
          case "imagen":
            return <CampoImagen key={campo.nombre} campo={campo} valor={texto(valor)} onChange={alCambiar} error={errores[ruta]} />;
          case "rico":
            return <CampoRico key={campo.nombre} campo={campo} valor={texto(valor)} onChange={alCambiar} error={errores[ruta]} />;
          case "insercion":
            return <CampoInsercion key={campo.nombre} campo={campo} valor={texto(valor)} onChange={alCambiar} error={errores[ruta]} />;
          case "booleano":
            return <CampoBooleano key={campo.nombre} campo={campo} valor={valor === true} onChange={alCambiar} />;
          case "numero":
            return <CampoNumero key={campo.nombre} campo={campo} valor={valor} onChange={alCambiar} error={errores[ruta]} />;
          case "icono":
            return <CampoIcono key={campo.nombre} campo={campo} valor={texto(valor)} onChange={alCambiar} />;
          case "catalogo":
            return (
              <CampoCatalogo
                key={campo.nombre}
                campo={campo}
                fuente={(texto(datos[campo.campoFuente]) || "paquetes") as FuenteCatalogo}
                valor={Array.isArray(valor) ? (valor as number[]) : []}
                onChange={alCambiar}
              />
            );
          default:
            return <CampoSimple key={campo.nombre} campo={campo} valor={valor} onChange={alCambiar} error={errores[ruta]} />;
        }
      });
  return (
    <div className="space-y-4">
      {pintar(basicos)}
      {avanzados.length > 0 && (
        <details open={errorAvanzado || undefined} className="group rounded-xl border border-dashed border-border">
          <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-xl px-3 text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 [&::-webkit-details-marker]:hidden">
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" /> Más opciones
            <ChevronDown className="ml-auto h-4 w-4 transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>
          <div className="space-y-4 border-t border-dashed border-border p-3">{pintar(avanzados)}</div>
        </details>
      )}
    </div>
  );
}
