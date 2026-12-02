import { BRAND } from "../config/brand";
import { BASE_URL } from "../api/v1/api";
import type { Sitio } from "../services/sitio.service";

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

function setMeta(propiedad: string, contenido: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[property="${propiedad}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute("property", propiedad);
    document.head.appendChild(el);
  }
  el.setAttribute("content", contenido);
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
  setMeta("og:site_name", sitio.nombre_comercial);
  aplicarFavicon(sitio);
}

/** Solo para tests: vuelve a la identidad por defecto. */
export function reiniciarSitioParaTests(): void {
  sitioActual = SITIO_POR_DEFECTO;
}
