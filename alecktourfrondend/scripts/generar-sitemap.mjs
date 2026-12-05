// Genera dist/sitemap.xml y dist/robots.txt al terminar "vite build".
//
// - Rutas públicas fijas: las mismas de routes.tsx que tienen contenido
//   propio (sin las de cuenta, reserva, pago y panel).
// - Rutas dinámicas, SI el API responde durante el build
//   (VITE_API_BASE_URL): páginas del constructor publicadas en el menú
//   (/api/paginas/menu -> /p/:slug), paquetes activos (/package/:id) y
//   hoteles publicados (/hotel/:id). Si el API no responde (build sin red,
//   backend dormido), se escribe el sitemap solo con las fijas y se avisa:
//   el build NUNCA falla por esto.
// - Dominio: VITE_SITE_URL (o SITE_URL). Con varias agencias en un mismo
//   build, cada dominio necesita su propio sitemap: eso lo debe servir el
//   backend por agencia (pendiente del frente multiagencia).
//
// robots.txt bloquea las mismas rutas privadas que la app marca con
// noindex (src/app/utils/seo.ts, RUTAS_PRIVADAS; una prueba vigila que
// las dos listas no se separen).
import { existsSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DIST_DIR = join(__dirname, "..", "dist");

export const SITE_URL_POR_DEFECTO = "https://alik-tours.vercel.app";

export const RUTAS_PRIVADAS = [
  "/admin",
  "/profile",
  "/preferences",
  "/checkout/",
  "/confirmation",
  "/pagar/",
  "/pago/",
  "/personalize/",
  "/reset-password",
  "/verify",
  "/login",
  "/register",
];

// [ruta, changefreq, priority]
export const RUTAS_PUBLICAS = [
  ["/", "daily", "1.0"],
  ["/search", "daily", "0.9"],
  ["/packages", "daily", "0.9"],
  ["/vuelos", "daily", "0.8"],
  ["/comunidad", "weekly", "0.7"],
  ["/como-reservar", "monthly", "0.6"],
  ["/benefits", "monthly", "0.5"],
  ["/corporate", "monthly", "0.5"],
  ["/travel-info", "monthly", "0.5"],
  ["/faq", "monthly", "0.4"],
  ["/contact", "yearly", "0.4"],
  ["/testimonios", "weekly", "0.4"],
  ["/pqr", "yearly", "0.3"],
  ["/accesibilidad", "yearly", "0.3"],
  ["/terms", "yearly", "0.2"],
  ["/privacy", "yearly", "0.2"],
  ["/politica-de-facturacion", "yearly", "0.2"],
  // Plataforma SaaS (venta y alta de agencias).
  ["/para-agencias", "monthly", "0.6"],
  ["/registro-agencia", "yearly", "0.3"],
  ["/terminos-plataforma", "yearly", "0.2"],
  ["/tratamiento-datos-plataforma", "yearly", "0.2"],
];

const escaparXml = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

export function construirSitemap(siteUrl, rutas) {
  const urls = rutas
    .map(([ruta, freq, prioridad]) => {
      const partes = [`    <loc>${escaparXml(siteUrl + ruta)}</loc>`];
      if (freq) partes.push(`    <changefreq>${freq}</changefreq>`);
      if (prioridad) partes.push(`    <priority>${prioridad}</priority>`);
      return `  <url>\n${partes.join("\n")}\n  </url>`;
    })
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

export function construirRobots(siteUrl) {
  // robots.txt compara por prefijo: "/admin" cubre también "/admin/...".
  const bloqueos = RUTAS_PRIVADAS.map((r) => `Disallow: ${r}`);
  bloqueos.push("Disallow: /package/*/reservar", "Disallow: /vuelos/*/reservar");
  return [
    "# robots.txt generado en el build (scripts/generar-sitemap.mjs).",
    "# Deja indexar el contenido público; bloquea cuenta, reserva, pago y panel.",
    "",
    "User-agent: *",
    "Allow: /",
    ...bloqueos,
    "",
    `Sitemap: ${siteUrl}/sitemap.xml`,
    "",
  ].join("\n");
}

/** Convierte las respuestas del API en rutas del sitemap (sin duplicados). */
export function rutasDinamicas({ menu = [], paquetes = [], hoteles = [] }) {
  const rutas = [];
  for (const p of Array.isArray(menu) ? menu : []) {
    if (p?.slug) rutas.push([`/p/${encodeURIComponent(p.slug)}`, "monthly", "0.5"]);
  }
  for (const p of Array.isArray(paquetes) ? paquetes : []) {
    if (p?.id_paquete != null && p.activo !== false) rutas.push([`/package/${p.id_paquete}`, "weekly", "0.8"]);
  }
  for (const h of Array.isArray(hoteles) ? hoteles : []) {
    if (h?.id_hotel != null && h.publicado !== false) rutas.push([`/hotel/${h.id_hotel}`, "weekly", "0.7"]);
  }
  const vistas = new Set();
  return rutas.filter(([r]) => (vistas.has(r) ? false : (vistas.add(r), true)));
}

async function pedir(api, ruta, ms = 6000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(`${api}${ruta}`, { signal: ctrl.signal, headers: { Accept: "application/json" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

export async function leerApi(api) {
  const datos = {};
  const pedidos = [
    ["menu", "/api/paginas/menu"],
    ["paquetes", "/api/paquetes?skip=0&limit=500"],
    ["hoteles", "/api/hoteles/"],
  ];
  await Promise.all(
    pedidos.map(async ([clave, ruta]) => {
      try {
        datos[clave] = await pedir(api, ruta);
      } catch (e) {
        console.warn(`generar-sitemap: no se pudo leer ${ruta} (${e?.message ?? e}); se omite.`);
      }
    }),
  );
  return datos;
}

async function main() {
  if (!existsSync(DIST_DIR)) {
    console.error("generar-sitemap: no existe dist/ -- corre esto después de \"vite build\".");
    process.exit(1);
  }
  const siteUrl = (process.env.VITE_SITE_URL || process.env.SITE_URL || SITE_URL_POR_DEFECTO).replace(/\/+$/, "");
  const api = (process.env.VITE_API_BASE_URL || "").replace(/\/+$/, "");
  const dinamicas = api ? rutasDinamicas(await leerApi(api)) : [];
  if (!api) console.warn("generar-sitemap: sin VITE_API_BASE_URL, solo rutas fijas.");
  const rutas = [...RUTAS_PUBLICAS, ...dinamicas];
  writeFileSync(join(DIST_DIR, "sitemap.xml"), construirSitemap(siteUrl, rutas), "utf-8");
  writeFileSync(join(DIST_DIR, "robots.txt"), construirRobots(siteUrl), "utf-8");
  console.log(`generar-sitemap: ${rutas.length} URLs (${dinamicas.length} del API) para ${siteUrl}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  await main();
}
