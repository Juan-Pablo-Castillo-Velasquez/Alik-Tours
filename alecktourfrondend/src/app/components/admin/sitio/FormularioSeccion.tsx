import { useId } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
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
  return (
    <fieldset className="space-y-3">
      <legend className={labelCls}>{campo.etiqueta}</legend>
      {items.length === 0 && <p className="text-xs text-muted-foreground">Todavía no hay ningún {campo.etiquetaItem.toLowerCase()}.</p>}
      {items.map((t, i) => {
        const idCampo = `${id}-${i}`;
        const error = errores[`${ruta}.${i}`];
        return (
          <div key={i} className="flex items-start gap-2">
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
  return (
    <fieldset className="space-y-3">
      <legend className={labelCls}>{campo.etiqueta}</legend>
      {items.length === 0 && <p className="text-xs text-muted-foreground">Todavía no hay ninguna {etiqueta}.</p>}
      {items.map((item, i) => (
        <div key={i} className="rounded-xl border border-border bg-background/60 p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <p className="text-sm font-semibold text-foreground">{`${campo.etiquetaItem} ${i + 1}`}</p>
            <div className="flex items-center gap-1">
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
          </div>
          <FormularioSeccion
            campos={campo.campos}
            datos={item ?? {}}
            onChange={(nuevo) => onChange(items.map((x, k) => (k === i ? nuevo : x)))}
            errores={errores}
            prefijo={`${ruta}.${i}.`}
          />
        </div>
      ))}
      <button
        type="button"
        disabled={items.length >= campo.maxItems}
        onClick={() => onChange([...items, datosVacios(campo.campos)])}
        className="inline-flex items-center gap-1.5 rounded-lg bg-muted px-3 py-2 text-xs font-medium text-foreground hover:bg-muted/70 disabled:opacity-50"
      >
        <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Agregar {etiqueta}
      </button>
    </fieldset>
  );
}

export default function FormularioSeccion({ campos, datos, onChange, errores, prefijo = "" }: Props) {
  const cambiar = (nombre: string, valor: unknown) => onChange({ ...datos, [nombre]: valor });
  const texto = (v: unknown) => (typeof v === "string" ? v : "");
  return (
    <div className="space-y-4">
      {campos.filter((c) => campoVisible(c, datos)).map((campo) => {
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
      })}
    </div>
  );
}
