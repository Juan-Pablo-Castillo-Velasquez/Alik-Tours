// Marca de la agencia (módulo "Mi agencia"): colores, tipografía y esquinas
// que el admin elige y que se aplican de verdad al sitio público y al panel.
//
// Cómo encaja con los temas (theme.css, TemaContext.tsx):
// - Sin marca propia, nada cambia: theme.css sigue mandando.
// - Con marca, un <style id="marca-agencia-runtime"> redefine --primary,
//   --gold y sus -rgb sobre <html data-marca-agencia>. Un tema de temporada
//   activo ([data-tema-temporada]) sigue ganando mientras dure: la regla de
//   colores lleva :not([data-tema-temporada]).
// - El color del modo oscuro se deriva con equilibrarColor (misma franja que
//   los temas de temporada), y el del modo claro se oscurece lo mínimo para
//   que el texto blanco de botones y barra cumpla AA (4.5:1).
import type { Sitio } from "../services/sitio.service";
import { equilibrarColor, FRANJAS } from "./equilibrarColor";

export const HEX = /^#[0-9a-f]{6}$/i;

// ─── Contraste WCAG ────────────────────────────────────────────────────────

function canal(c: number): number {
  const v = c / 255;
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function luminancia(hex: string): number {
  const [r, g, b] = rgb(hex);
  return 0.2126 * canal(r) + 0.7152 * canal(g) + 0.0722 * canal(b);
}

/** Relación de contraste WCAG entre dos colores #RRGGBB (1 a 21). */
export function contraste(a: string, b: string): number {
  const [l1, l2] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

export const AA = 4.5;

function mezclar(hex: string, con: string, peso: number): string {
  const [a, b] = [rgb(hex), rgb(con)];
  return `#${a.map((v, i) => Math.round(v * (1 - peso) + b[i] * peso).toString(16).padStart(2, "0")).join("")}`;
}

/** El mismo color, oscurecido lo justo para que el texto blanco encima cumpla AA. */
export function primarioLegible(hex: string): string {
  if (!HEX.test(hex)) return hex;
  let actual = hex.toLowerCase();
  for (let paso = 1; contraste(actual, "#ffffff") < AA && paso <= 20; paso++) actual = mezclar(hex, "#000000", paso * 0.05);
  return actual;
}

/** Texto (oscuro o blanco) que mejor se lee sobre `fondo`. */
export function textoSobre(fondo: string): string {
  return contraste(fondo, "#ffffff") >= contraste(fondo, "#1f1a10") ? "#ffffff" : "#1f1a10";
}

// ─── Catálogos (espejo de TIPOGRAFIAS / ESQUINAS del backend) ──────────────

export interface Tipografia {
  id: string;
  nombre: string;
  descripcion: string;
  pila: string;
  /** Familia de Google Fonts que hay que cargar (null = ya está o es del sistema). */
  google: string | null;
}

const RESPALDO = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

export const TIPOGRAFIAS: Tipografia[] = [
  { id: "jakarta", nombre: "Plus Jakarta Sans", descripcion: "Moderna y cercana (la de siempre)", pila: `"Plus Jakarta Sans", ${RESPALDO}`, google: null },
  { id: "inter", nombre: "Inter", descripcion: "Neutra y muy legible", pila: `"Inter", ${RESPALDO}`, google: "Inter:wght@400;500;600;700;800" },
  { id: "lora", nombre: "Lora", descripcion: "Con serifa, clásica y cálida", pila: `"Lora", Georgia, "Times New Roman", serif`, google: "Lora:wght@400;500;600;700" },
  { id: "sistema", nombre: "Del sistema", descripcion: "La del dispositivo: carga al instante", pila: RESPALDO, google: null },
];

export const ESQUINAS = [
  { id: "redondeadas", nombre: "Redondeadas", radio: "0.875rem" },
  { id: "suaves", nombre: "Suaves", radio: "0.5rem" },
  { id: "rectas", nombre: "Rectas", radio: "0.125rem" },
] as const;

/** Paletas sugeridas: el primario cumple AA con texto blanco. */
export const PALETAS: { nombre: string; primario: string; secundario: string }[] = [
  { nombre: "Vino y oro (la de siempre)", primario: "#6e1832", secundario: "#b8912e" },
  { nombre: "Caribe", primario: "#0b5d7a", secundario: "#f2b33d" },
  { nombre: "Selva", primario: "#1f5f3f", secundario: "#d9a441" },
  { nombre: "Atardecer", primario: "#9a3412", secundario: "#f4c26b" },
  { nombre: "Andes", primario: "#3b3f8f", secundario: "#e0a458" },
  { nombre: "Noche", primario: "#1e293b", secundario: "#38bdf8" },
];

export const COLOR_PRIMARIO_BASE = "#6e1832";
export const COLOR_SECUNDARIO_BASE = "#b8912e";

// ─── Aplicar al documento ──────────────────────────────────────────────────

const STYLE_ID = "marca-agencia-runtime";
const FUENTE_ID = "marca-agencia-fuente";
const ATTR = "data-marca-agencia";

function hexRgb(hex: string): string {
  return rgb(hex).join(", ");
}

/** CSS de la marca (exportado para probarlo sin DOM). Vacío = sin marca propia. */
export function cssMarca(s: Partial<Sitio>): string {
  const reglas: string[] = [];
  const base = `html[${ATTR}]`;
  const p = s.color_primario && HEX.test(s.color_primario) ? s.color_primario.toLowerCase() : "";
  const g = s.color_secundario && HEX.test(s.color_secundario) ? s.color_secundario.toLowerCase() : "";
  if (p || g) {
    const claro: string[] = [];
    const oscuro: string[] = [];
    if (p) {
      const pc = primarioLegible(p);
      const po = equilibrarColor(p, FRANJAS.primarioOscuro);
      claro.push(`--primary: ${pc};`, `--primary-rgb: ${hexRgb(pc)};`, "--primary-foreground: #ffffff;", `--ring: ${pc};`);
      oscuro.push(`--primary: ${po};`, `--primary-rgb: ${hexRgb(po)};`, `--ring: ${po};`);
    }
    if (g) {
      const go = equilibrarColor(g, FRANJAS.secundarioOscuro);
      claro.push(`--gold: ${g};`, `--gold-rgb: ${hexRgb(g)};`, `--gold-foreground: ${textoSobre(g)};`, `--gold-surface: ${go};`, `--gold-surface-rgb: ${hexRgb(go)};`);
      oscuro.push(`--gold: ${go};`, `--gold-rgb: ${hexRgb(go)};`, `--gold-foreground: ${textoSobre(go)};`);
    }
    reglas.push(`${base}:not([data-tema-temporada]) { ${claro.join(" ")} }`);
    reglas.push(`${base}.dark:not([data-tema-temporada]) { ${oscuro.join(" ")} }`);
  }
  const tipo = TIPOGRAFIAS.find((t) => t.id === s.tipografia && t.id !== "jakarta");
  const esquina = ESQUINAS.find((e) => e.id === s.esquinas && e.id !== "redondeadas");
  const extra = [tipo ? `--font-sitio: ${tipo.pila};` : "", esquina ? `--radius: ${esquina.radio};` : ""].filter(Boolean);
  if (extra.length) reglas.push(`${base} { ${extra.join(" ")} }`);
  return reglas.join("\n");
}

/** Carga (una vez) la hoja de Google Fonts de la tipografía elegida. */
export function cargarTipografia(id: string | null | undefined): void {
  const t = TIPOGRAFIAS.find((x) => x.id === id);
  if (!t?.google || typeof document === "undefined") return;
  const idLink = `${FUENTE_ID}-${t.id}`;
  if (document.getElementById(idLink)) return;
  const link = document.createElement("link");
  link.id = idLink;
  link.rel = "stylesheet";
  link.href = `https://fonts.googleapis.com/css2?family=${t.google}&display=swap`;
  document.head.appendChild(link);
}

/** Aplica la marca de la agencia a todo el documento (sitio y panel). */
export function aplicarMarca(s: Partial<Sitio>): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const css = cssMarca(s);
  if (!css) {
    root.removeAttribute(ATTR);
    document.getElementById(STYLE_ID)?.remove();
    return;
  }
  cargarTipografia(s.tipografia);
  root.setAttribute(ATTR, "");
  let tag = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!tag) {
    tag = document.createElement("style");
    tag.id = STYLE_ID;
    document.head.appendChild(tag);
  }
  tag.textContent = css;
}

// ─── Perfil completo ───────────────────────────────────────────────────────

export type SeccionMiAgencia = "marca" | "estilo" | "contacto" | "legal" | "redes" | "direccion";

export interface PuntoPerfil {
  id: string;
  etiqueta: string;
  seccion: SeccionMiAgencia;
  hecho: boolean;
}

const lleno = (v: unknown) => typeof v === "string" && v.trim().length > 0;

/** Lo que hace falta para un perfil completo, en el orden en que conviene llenarlo. */
export function puntosPerfil(s: Partial<Record<keyof Sitio, unknown>>): PuntoPerfil[] {
  return [
    { id: "logo", etiqueta: "Logo", seccion: "marca", hecho: lleno(s.logo_url) },
    { id: "eslogan", etiqueta: "Eslogan", seccion: "marca", hecho: lleno(s.eslogan) },
    { id: "descripcion", etiqueta: "Descripción corta", seccion: "marca", hecho: lleno(s.descripcion) },
    { id: "favicon", etiqueta: "Ícono de pestaña", seccion: "marca", hecho: lleno(s.favicon_url) },
    { id: "color", etiqueta: "Color de la marca", seccion: "estilo", hecho: lleno(s.color_primario) },
    { id: "whatsapp", etiqueta: "WhatsApp", seccion: "contacto", hecho: lleno(s.whatsapp) },
    { id: "correo", etiqueta: "Correo de contacto", seccion: "contacto", hecho: lleno(s.email_contacto) },
    { id: "direccion", etiqueta: "Dirección o ciudad", seccion: "contacto", hecho: lleno(s.direccion) || lleno(s.ciudad) },
    { id: "horario", etiqueta: "Horario de atención", seccion: "contacto", hecho: lleno(s.horario) },
    { id: "razon", etiqueta: "Razón social", seccion: "legal", hecho: lleno(s.razon_social) },
    { id: "nit", etiqueta: "NIT", seccion: "legal", hecho: lleno(s.nit) },
    { id: "rnt", etiqueta: "RNT", seccion: "legal", hecho: lleno(s.rnt) },
    {
      id: "redes",
      etiqueta: "Al menos una red social",
      seccion: "redes",
      hecho: [s.instagram_url, s.facebook_url, s.tiktok_url, s.youtube_url].some(lleno),
    },
  ];
}

export function porcentajePerfil(s: Partial<Record<keyof Sitio, unknown>>): number {
  const puntos = puntosPerfil(s);
  return Math.round((puntos.filter((p) => p.hecho).length / puntos.length) * 100);
}
