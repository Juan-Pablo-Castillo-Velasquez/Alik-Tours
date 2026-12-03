import { useEffect } from "react";
import { useSitio } from "../context/SitioContext";
import { origenSitio, urlAbsoluta } from "../utils/seo";

interface SeoMetaOptions {
  title: string;
  description?: string;
  /** Ruta relativa, ej. "/hotel/12" — arma la URL canónica y og:url reales. */
  path?: string;
  /** Imagen para compartir (og:image / twitter:image). Relativa o absoluta. */
  imagen?: string | null;
  /** og:type: "website" por defecto; "product" en fichas que se venden. */
  tipo?: "website" | "article" | "product";
  /** Página que no debe aparecer en buscadores (p. ej. 404). */
  noIndex?: boolean;
  /** Datos estructurados schema.org de la página (JSON-LD). */
  jsonLd?: Record<string, unknown> | Record<string, unknown>[] | null;
  /** Nombre que firma el título en lugar del de la agencia (páginas de la
   * plataforma SaaS: /para-agencias, registro y legales de la plataforma). */
  nombreSitio?: string;
}

// El nombre del sitio (sufijo del <title> y og:site_name) es el nombre
// comercial que el admin configura en "Sitio web" (SitioContext). La URL
// base sale de VITE_SITE_URL o del dominio actual (utils/seo.ts): así cada
// agencia del SaaS tiene canónicas con su propio dominio.

function setMetaByAttr(attrName: "name" | "property", attrValue: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attrName}="${attrValue}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

function leerMeta(attrName: "name" | "property", attrValue: string): string | null {
  return document.head.querySelector<HTMLMetaElement>(`meta[${attrName}="${attrValue}"]`)?.getAttribute("content") ?? null;
}

export function setCanonical(href: string) {
  let el = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!el) {
    el = document.createElement("link");
    el.setAttribute("rel", "canonical");
    document.head.appendChild(el);
  }
  el.setAttribute("href", href);
}

/** index, follow / noindex, follow. Devuelve el valor anterior para restaurarlo. */
export function setRobots(contenido: string): string {
  const previo = leerMeta("name", "robots") ?? "index, follow";
  setMetaByAttr("name", "robots", contenido);
  return previo;
}

const SELECTOR_JSONLD_PAGINA = 'script[type="application/ld+json"][data-seo="pagina"]';

/**
 * Pone (o quita con null) el JSON-LD propio de la página. El bloque fijo de
 * index.html es el respaldo para rastreadores sin JavaScript: cuando la
 * página publica el suyo, se retira para no tener dos agencias distintas.
 */
export function setJsonLd(datos: SeoMetaOptions["jsonLd"]) {
  document.head.querySelector(SELECTOR_JSONLD_PAGINA)?.remove();
  if (!datos || (Array.isArray(datos) && datos.length === 0)) return;
  document.querySelectorAll('script[type="application/ld+json"]:not([data-seo])').forEach((s) => s.remove());
  const el = document.createElement("script");
  el.type = "application/ld+json";
  el.dataset.seo = "pagina";
  // "</" dentro de un texto no puede cerrar la etiqueta <script>.
  el.textContent = JSON.stringify(datos).replace(/</g, "\\u003c");
  document.head.appendChild(el);
}

// Actualiza <title> y las meta description/OG/canonical de la página actual
// sin ninguna librería nueva (no hay react-helmet instalado, y este entorno
// no puede correr `npm install` para agregar una).
// Antes TODAS las rutas compartían el mismo <title>/meta estático de
// index.html; cada página que llama a este hook pasa a tener su propio
// título y descripción reales, lo cual importa para SEO (cada resultado en
// Google se ve distinto) y para que Search Console indexe contenido único
// en vez de páginas que parecen duplicadas entre sí.
export function useSeoMeta({
  title,
  description,
  path,
  imagen,
  tipo = "website",
  noIndex = false,
  jsonLd,
  nombreSitio: nombrePropio,
}: SeoMetaOptions) {
  const nombreAgencia = useSitio().sitio.nombre_comercial;
  const nombreSitio = nombrePropio ?? nombreAgencia;
  useEffect(() => {
    const fullTitle = title ? `${title} | ${nombreSitio}` : nombreSitio;
    document.title = fullTitle;
    setMetaByAttr("property", "og:site_name", nombreSitio);

    setMetaByAttr("property", "og:title", fullTitle);
    setMetaByAttr("name", "twitter:title", fullTitle);
    setMetaByAttr("property", "og:type", tipo);

    if (description) {
      setMetaByAttr("name", "description", description);
      setMetaByAttr("property", "og:description", description);
      setMetaByAttr("name", "twitter:description", description);
    }

    if (path) {
      const url = `${origenSitio()}${path}`;
      setCanonical(url);
      setMetaByAttr("property", "og:url", url);
    }
  }, [title, description, path, nombreSitio, tipo]);

  // Imagen para compartir: al salir de la página vuelve la de index.html.
  useEffect(() => {
    const abs = urlAbsoluta(imagen);
    if (!abs) return;
    const previaOg = leerMeta("property", "og:image");
    const previaTw = leerMeta("name", "twitter:image");
    setMetaByAttr("property", "og:image", abs);
    setMetaByAttr("name", "twitter:image", abs);
    return () => {
      if (previaOg) setMetaByAttr("property", "og:image", previaOg);
      if (previaTw) setMetaByAttr("name", "twitter:image", previaTw);
    };
  }, [imagen]);

  useEffect(() => {
    if (!noIndex) return;
    const previo = setRobots("noindex, follow");
    return () => {
      setRobots(previo);
    };
  }, [noIndex]);

  const ld = jsonLd ? JSON.stringify(jsonLd) : "";
  useEffect(() => {
    if (!ld) return;
    setJsonLd(JSON.parse(ld));
    return () => setJsonLd(null);
  }, [ld]);
}
