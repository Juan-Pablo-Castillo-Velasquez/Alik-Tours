// Sitemap y robots generados en el build (scripts/generar-sitemap.mjs).
import { describe, expect, it } from "vitest";
import * as gen from "../../../scripts/generar-sitemap.mjs";
import { RUTAS_PRIVADAS, esRutaPrivada } from "./seo";

describe("generar-sitemap", () => {
  it("robots.txt bloquea exactamente las rutas que la app marca con noindex", () => {
    expect(gen.RUTAS_PRIVADAS).toEqual(RUTAS_PRIVADAS);
    const robots: string = gen.construirRobots("https://agencia.co");
    for (const r of RUTAS_PRIVADAS) expect(robots).toContain(`Disallow: ${r}`);
    expect(robots).toContain("Disallow: /package/*/reservar");
    expect(robots).toContain("Sitemap: https://agencia.co/sitemap.xml");
  });

  it("ninguna ruta pública del sitemap es privada", () => {
    for (const [ruta] of gen.RUTAS_PUBLICAS as [string][]) expect(esRutaPrivada(ruta)).toBe(false);
  });

  it("agrega páginas del constructor, paquetes activos y hoteles publicados, sin duplicados", () => {
    const rutas = gen.rutasDinamicas({
      menu: [{ slug: "nosotros", titulo: "Nosotros" }, { slug: "nosotros" }, { titulo: "sin slug" }],
      paquetes: [{ id_paquete: 1, activo: true }, { id_paquete: 2, activo: false }],
      hoteles: [{ id_hotel: 5 }, { id_hotel: 6, publicado: false }],
    }) as [string][];
    expect(rutas.map(([r]) => r)).toEqual(["/p/nosotros", "/package/1", "/hotel/5"]);
    expect(gen.rutasDinamicas({ menu: null, paquetes: "x" })).toEqual([]);
  });

  it("el XML escapa caracteres y lleva cada URL completa", () => {
    const xml: string = gen.construirSitemap("https://agencia.co", [["/p/a&b", "weekly", "0.5"], ["/faq"]]);
    expect(xml).toContain("<loc>https://agencia.co/p/a&amp;b</loc>");
    expect(xml).toContain("<loc>https://agencia.co/faq</loc>");
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
  });
});
