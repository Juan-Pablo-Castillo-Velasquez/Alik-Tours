import { agenciaActual } from "../api/v1/agencia";
import { BRAND } from "../config/brand";
import { BASE_URL } from "../api/v1/api";
import type { Sitio } from "../services/sitio.service";
import { aplicarMarca } from "../utils/marcaAgencia";

// Identidad de la agencia fuera de React (ver SitioContext.tsx): valores por
// defecto, copia vigente a nivel de módulo y efectos en el <head>.

export const SITIO_POR_DEFECTO: Sitio = {
  nombre_comercial: BRAND.name,
  razon_social: null,
  nit: null,
  eslogan: BRAND.slogan,
  logo_url: BRAND.logo,
  favicon_url: null,
  email_contacto: null,
  telefono: BRAND.telefono,
  whatsapp: BRAND.whatsapp,
  direccion: null,
  ciudad: null,
  rnt: BRAND.rnt,
  instagram_url: BRAND.instagram,
  facebook_url: null,
  tiktok_url: null,
  youtube_url: null,
};

export const SITIO_CACHE_KEY = "alik:sitio";
export const MENU_CACHE_KEY = "alik:paginas-menu";

/** Clave del caché por agencia: con ?agencia=<slug> (soporte, pruebas) cada
 *  agencia guarda su identidad aparte; antes una pestaña que pasaba de una
 *  agencia a otra mostraba primero el logo y el nombre de la anterior.
 *  Sin agencia explícita la clave es la de siempre. */
export function claveCacheAgencia(base: string): string {
  const slug = agenciaActual();
  return slug ? `${base}:${slug}` : base;
}

export function leerGuardado<T>(clave: string): T | null {
  try {
    const raw = localStorage.getItem(clave);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function guardar(clave: string, valor: unknown): void {
  try {
    localStorage.setItem(clave, JSON.stringify(valor));
  } catch {
    /* almacenamiento no disponible (modo privado): solo se pierde el atajo */
  }
}

/** Completa con los valores por defecto lo que falte (respuesta vieja o parcial). */
export function normalizarSitio(parcial: Partial<Sitio> | null | undefined): Sitio {
  const base = { ...SITIO_POR_DEFECTO, ...(parcial ?? {}) };
  if (!base.nombre_comercial?.trim()) base.nombre_comercial = SITIO_POR_DEFECTO.nombre_comercial;
  return base;
}

/** Imagen subida al backend (/uploads/...) o archivo público del sitio (/logo.png) o URL absoluta. */
export function resolverUrlImagen(url: string): string {
  return url.startsWith("/uploads/") ? `${BASE_URL}${url}` : url;
}

let sitioActual: Sitio = SITIO_POR_DEFECTO;

/** Identidad vigente, para código que no es un componente React. */
export function obtenerSitio(): Sitio {
  return sitioActual;
}

/** Nombre comercial vigente (atajo para textos fuera de JSX). */
export function nombreSitio(): string {
  return sitioActual.nombre_comercial;
}

/** Datos legales que la agencia todavía no ha cargado en "Sitio web".
 * Términos, privacidad, facturación y PDFs muestran un aviso en vez de
 * inventarlos. */
export function datosLegalesFaltantes(sitio: Sitio = sitioActual): string[] {
  const faltan: string[] = [];
  if (!sitio.razon_social?.trim()) faltan.push("razón social");
  if (!sitio.nit?.trim()) faltan.push("NIT");
  if (!sitio.rnt?.trim()) faltan.push("Registro Nacional de Turismo (RNT)");
  if (!sitio.email_contacto?.trim()) faltan.push("correo de contacto");
  if (!sitio.direccion?.trim() && !sitio.ciudad?.trim()) faltan.push("domicilio");
  return faltan;
}

/** "[Pendiente: dato]": marca visible para un dato legal que falta. */
export function pendiente(dato: string): string {
  return `[Pendiente: ${dato}]`;
}

/** Valor del sitio o la marca de pendiente si está vacío. */
export function datoOPendiente(valor: string | null | undefined, dato: string): string {
  return valor?.trim() ? valor.trim() : pendiente(dato);
}

function setMeta(propiedad: string, contenido: string, atributo: "property" | "name" = "property") {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${atributo}="${propiedad}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(atributo, propiedad);
    document.head.appendChild(el);
  }
  el.setAttribute("content", contenido);
}

/** Cambia el nombre del build (index.html) por el de la agencia en un texto. */
function cambiarNombre(texto: string, nombre: string): string {
  return BRAND.name && nombre !== BRAND.name ? texto.split(BRAND.name).join(nombre) : texto;
}

let manifestUrl: string | null = null;

/** Manifest de la PWA con el nombre y el ícono de la agencia (el archivo
 * estático public/site.webmanifest lleva el nombre del build). */
function aplicarManifest(sitio: Sitio): void {
  const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
  if (!link || typeof URL.createObjectURL !== "function") return;
  const icono = sitio.favicon_url || sitio.logo_url;
  const iconos = icono
    ? [{ src: new URL(resolverUrlImagen(icono), window.location.origin).href, sizes: "any" }]
    : [
        { src: `${window.location.origin}/icon-192.png`, sizes: "192x192", type: "image/png" },
        { src: `${window.location.origin}/icon-512.png`, sizes: "512x512", type: "image/png" },
      ];
  const manifest = {
    name: sitio.nombre_comercial,
    short_name: sitio.nombre_comercial.slice(0, 12),
    description: sitio.eslogan ?? "",
    start_url: `${window.location.origin}/`,
    display: "standalone",
    icons: iconos,
  };
  if (manifestUrl) URL.revokeObjectURL(manifestUrl);
  manifestUrl = URL.createObjectURL(new Blob([JSON.stringify(manifest)], { type: "application/manifest+json" }));
  link.href = manifestUrl;
}

/** Favicon de la agencia; sin uno propio se deja el logo de siempre. */
export function aplicarFavicon(sitio: Sitio = sitioActual): void {
  const svgLink = document.getElementById("favicon-svg") as HTMLLinkElement | null;
  const pngLink = document.getElementById("favicon-png") as HTMLLinkElement | null;
  if (!svgLink || !pngLink) return;
  if (sitio.favicon_url) {
    const href = resolverUrlImagen(sitio.favicon_url);
    svgLink.removeAttribute("type");
    svgLink.href = href;
    pngLink.href = href;
    return;
  }
  svgLink.type = "image/png";
  svgLink.href = "/icon-192.png";
  pngLink.href = "/favicon.png";
}

export function aplicarSitio(sitio: Sitio): void {
  sitioActual = sitio;
  const nombre = sitio.nombre_comercial;
  setMeta("og:site_name", nombre);
  setMeta("application-name", nombre, "name");
  setMeta("apple-mobile-web-app-title", nombre, "name");
  setMeta("publisher", nombre, "name");
  // Título y descripciones estáticos de index.html (hasta que la página
  // ponga los suyos con useSeoMeta): el nombre del build por el del sitio.
  document.title = cambiarNombre(document.title, nombre);
  for (const sel of ['meta[name="description"]', 'meta[property="og:title"]', 'meta[property="og:description"]', 'meta[name="twitter:title"]', 'meta[name="twitter:description"]']) {
    const el = document.head.querySelector<HTMLMetaElement>(sel);
    const actual = el?.getAttribute("content");
    if (el && actual) el.setAttribute("content", cambiarNombre(actual, nombre));
  }
  aplicarFavicon(sitio);
  aplicarManifest(sitio);
  aplicarMarca(sitio);
}

/** Solo para tests: vuelve a la identidad por defecto. */
export function reiniciarSitioParaTests(): void {
  sitioActual = SITIO_POR_DEFECTO;
}
