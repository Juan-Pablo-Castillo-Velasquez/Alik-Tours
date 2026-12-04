// Reglas del subdominio de una agencia (docs/SAAS-PRODUCTO.md 3.2):
// ^[a-z0-9](-?[a-z0-9]){2,29}$, único y fuera de la lista reservada.
// La lista es la de docs/API-SAAS.md §4;
// el backend tiene la última palabra con GET /api/registro-agencia/slug-disponible.

export const PATRON_SLUG = /^[a-z0-9](-?[a-z0-9]){2,29}$/;

export const SLUGS_RESERVADOS = new Set([
  "www",
  "api",
  "app",
  "admin",
  "superadmin",
  "plataforma",
  "panel",
  "static",
  "uploads",
  "docs",
  "mail",
  "soporte",
  "status",
  "ayuda",
  "blog",
  "registro",
  "login",
  "cdn",
  "correo",
  "smtp",
  "ftp",
  "billing",
  "pagos",
  "test",
  "demo",
]);

/** "Viajes Ñandú & Cía." → "viajes-nandu-cia" (máx. 30 caracteres). */
export function sugerirSlug(nombre: string): string {
  return nombre
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30)
    .replace(/-+$/g, "");
}

/** Mensaje del problema de forma del slug, o null si la forma es válida. */
export function problemaSlug(slug: string): string | null {
  if (!slug) return "Escribe el subdominio de tu agencia.";
  if (slug.length < 3) return "Usa al menos 3 caracteres.";
  if (slug.length > 30) return "Usa máximo 30 caracteres.";
  if (!PATRON_SLUG.test(slug)) return "Solo letras minúsculas, números y guiones sueltos; sin guion al inicio ni al final.";
  if (SLUGS_RESERVADOS.has(slug)) return "Este subdominio no está disponible.";
  return null;
}
