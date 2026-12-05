// Utilidades compartidas por los bloques del constructor de sitio.
import { esUrlSegura } from "../../utils/contenidoSeguro";

export type Datos = Record<string, unknown>;

export const txt = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
export const lista = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
export const urlValida = (v: unknown): string => {
  const url = txt(v);
  return url && esUrlSegura(url) ? url : "";
};

export const BOTON =
  "inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground shadow-[0_8px_20px_-12px_rgb(0_0_0/0.5)] transition-[transform,opacity] duration-200 ease-out hover:opacity-90 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2";

export const BOTON_SECUNDARIO =
  "inline-flex min-h-11 items-center justify-center rounded-xl border border-border bg-card/60 px-5 py-3 text-sm font-semibold text-foreground transition-colors duration-200 hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2";

const COLUMNAS: Record<string, string> = {
  "2": "sm:grid-cols-2",
  "3": "sm:grid-cols-2 lg:grid-cols-3",
  "4": "sm:grid-cols-2 lg:grid-cols-4",
};

export function columnasDe(variante: string): string {
  return COLUMNAS[variante] ?? COLUMNAS["3"];
}
