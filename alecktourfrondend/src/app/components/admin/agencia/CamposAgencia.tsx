import { useId, type ReactNode } from "react";
import { AlertCircle } from "lucide-react";
import type { SitioFormData } from "../../../services/sitio.service";
import { inputCls } from "../types";
import { MAXIMOS, type Clave } from "./formularioAgencia";

// Piezas compartidas por las secciones de "Mi agencia": un campo con su
// etiqueta, ayuda, contador y error accesibles (aria-invalid/aria-describedby).

export interface PropsSeccion {
  form: SitioFormData;
  errores: Partial<Record<Clave, string>>;
  cambiar: (clave: Clave, valor: string) => void;
  tocar: (clave: Clave) => void;
}

export function Grupo({ titulo, descripcion, children }: { titulo: string; descripcion?: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="space-y-4 border-t border-border pt-6 first:border-t-0 first:pt-0">
      <div>
        <h3 id={id} className="text-base font-bold text-foreground">{titulo}</h3>
        {descripcion && <p className="mt-0.5 max-w-prose text-sm text-muted-foreground">{descripcion}</p>}
      </div>
      {children}
    </section>
  );
}

export function MensajeCampo({ id, error, ayuda }: { id: string; error?: string; ayuda?: string }) {
  if (error) {
    return (
      <p id={id} className="mt-1.5 flex items-start gap-1 text-xs font-medium text-destructive">
        <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        {error}
      </p>
    );
  }
  return ayuda ? (
    <p id={id} className="mt-1.5 text-xs text-muted-foreground">
      {ayuda}
    </p>
  ) : null;
}

interface PropsCampo extends PropsSeccion {
  clave: Clave;
  etiqueta: string;
  ayuda?: string;
  tipo?: "text" | "email" | "tel" | "url";
  area?: boolean;
  placeholder?: string;
  autoComplete?: string;
  contador?: boolean;
  obligatorio?: boolean;
  icono?: ReactNode;
  className?: string;
}

export function CampoTexto({
  clave, etiqueta, ayuda, tipo = "text", area, placeholder, autoComplete, contador, obligatorio, icono, className = "",
  form, errores, cambiar, tocar,
}: PropsCampo) {
  const id = `ma-${clave}`;
  const idMsj = `${id}-msj`;
  const valor = form[clave] ?? "";
  const error = errores[clave];
  const max = MAXIMOS[clave];
  const comunes = {
    id,
    name: clave,
    value: valor,
    placeholder,
    autoComplete,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error || ayuda ? idMsj : undefined,
    "aria-required": obligatorio || undefined,
    onBlur: () => tocar(clave),
    className: `${inputCls} ${icono ? "pl-10" : ""} ${error ? "!border-destructive focus:!ring-destructive/30" : ""}`,
  };
  return (
    <div className={className}>
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-sm font-medium text-foreground">
          {etiqueta}
          {obligatorio && <span className="text-destructive" aria-hidden="true"> *</span>}
        </label>
        {contador && max && (
          <span className={`text-xs tabular-nums ${valor.length > max ? "text-destructive" : "text-muted-foreground"}`} aria-hidden="true">
            {valor.length}/{max}
          </span>
        )}
      </div>
      <div className="relative">
        {icono && <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground">{icono}</span>}
        {area ? (
          <textarea {...comunes} rows={3} onChange={(e) => cambiar(clave, e.target.value)} className={`${comunes.className} resize-y`} />
        ) : (
          <input {...comunes} type={tipo} inputMode={tipo === "tel" ? "tel" : undefined} onChange={(e) => cambiar(clave, e.target.value)} />
        )}
      </div>
      <MensajeCampo id={idMsj} error={error} ayuda={ayuda} />
    </div>
  );
}
