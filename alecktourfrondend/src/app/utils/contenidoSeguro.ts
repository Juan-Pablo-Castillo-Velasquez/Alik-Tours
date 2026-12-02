// Reglas de contenido del constructor de sitio, espejo de
// backend/app/schemas/sitio_schema.py: el backend es quien decide, esto
// solo sirve para avisar en el formulario antes de enviar y como segunda
// barrera al pintar (una URL que no pase no se convierte en enlace).

const ETIQUETA_HTML = /<\s*[a-zA-Z!/?]/;
const URL_ABSOLUTA = /^https?:\/\/[^\s<>"'`\\]+$/i;
const URL_RELATIVA = /^\/(?![/\\])[^\s<>"'`\\]*$/;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** true si el texto contiene algo con forma de etiqueta HTML. */
export function tieneHtml(texto: string): boolean {
  return ETIQUETA_HTML.test(texto);
}

/** URL http(s) absoluta o ruta del propio sitio ("/p/nosotros"). Vacía = sin URL (válida). */
export function esUrlSegura(url: string): boolean {
  const limpia = url.trim();
  return limpia === "" || URL_ABSOLUTA.test(limpia) || URL_RELATIVA.test(limpia);
}

/** true si la URL lleva a otra página del mismo sitio (se navega sin recargar). */
export function esRutaInterna(url: string): boolean {
  return URL_RELATIVA.test(url.trim());
}

export function esSlugValido(slug: string): boolean {
  return slug.length <= 80 && SLUG.test(slug);
}

/** "Quiénes somos" -> "quienes-somos" (mismo criterio que el backend). */
export function generarSlug(texto: string): string {
  const slug = texto
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
  return slug || "pagina";
}
