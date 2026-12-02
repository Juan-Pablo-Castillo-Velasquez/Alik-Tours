// Unidad: metadatos SEO por página (título, descripción, URL canónica).
// Autor (semana 2, capa E2E, test unitario propio): Cristian Sinisterra.
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useSeoMeta } from "./useSeoMeta";

const meta = (selector: string) => document.head.querySelector(selector)?.getAttribute("content");

describe("useSeoMeta", () => {
  beforeEach(() => {
    document.head.innerHTML = "";
    document.title = "";
    // Dominio del sitio en el build (sin esto se usa window.location.origin).
    vi.stubEnv("VITE_SITE_URL", "https://alik-tours.vercel.app");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("pone el título con el nombre de la agencia en la pestaña y en las redes", () => {
    renderHook(() => useSeoMeta({ title: "Paquetes de viaje" }));

    expect(document.title).toBe("Paquetes de viaje | Alik Tours");
    expect(meta('meta[property="og:title"]')).toBe("Paquetes de viaje | Alik Tours");
    expect(meta('meta[name="twitter:title"]')).toBe("Paquetes de viaje | Alik Tours");
  });

  it("sin título usa solo el nombre de la agencia", () => {
    renderHook(() => useSeoMeta({ title: "" }));

    expect(document.title).toBe("Alik Tours");
  });

  it("con ruta arma la URL canónica del sitio real", () => {
    renderHook(() => useSeoMeta({ title: "Hotel", path: "/hotel/12" }));

    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe(
      "https://alik-tours.vercel.app/hotel/12",
    );
    expect(meta('meta[property="og:url"]')).toBe("https://alik-tours.vercel.app/hotel/12");
  });

  it("reutiliza las etiquetas existentes al cambiar de página (no las duplica)", () => {
    const { rerender } = renderHook(({ titulo }) => useSeoMeta({ title: titulo, description: "Viajes" }), {
      initialProps: { titulo: "Inicio" },
    });

    rerender({ titulo: "Contacto" });

    expect(document.head.querySelectorAll('meta[name="description"]')).toHaveLength(1);
    expect(document.title).toBe("Contacto | Alik Tours");
  });

  it("sin descripción ni ruta no inventa esas etiquetas", () => {
    renderHook(() => useSeoMeta({ title: "FAQ" }));

    expect(document.head.querySelector('meta[name="description"]')).toBeNull();
    expect(document.head.querySelector('link[rel="canonical"]')).toBeNull();
  });

  it("sin VITE_SITE_URL la canónica usa el dominio por el que entró la persona (multiagencia)", () => {
    vi.stubEnv("VITE_SITE_URL", "");
    renderHook(() => useSeoMeta({ title: "Hotel", path: "/hotel/3" }));
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe(`${window.location.origin}/hotel/3`);
  });

  it("imagen para compartir absoluta y se restaura la anterior al salir", () => {
    document.head.innerHTML = '<meta property="og:image" content="https://x.co/base.jpg"><meta name="twitter:image" content="https://x.co/base.jpg">';
    const { unmount } = renderHook(() => useSeoMeta({ title: "Paquete", imagen: "/uploads/p.jpg", tipo: "product" }));
    expect(meta('meta[property="og:image"]')).toBe("https://alik-tours.vercel.app/uploads/p.jpg");
    expect(meta('meta[name="twitter:image"]')).toBe("https://alik-tours.vercel.app/uploads/p.jpg");
    expect(meta('meta[property="og:type"]')).toBe("product");
    unmount();
    expect(meta('meta[property="og:image"]')).toBe("https://x.co/base.jpg");
  });

  it("noIndex pone noindex y al salir deja el valor anterior", () => {
    document.head.innerHTML = '<meta name="robots" content="index, follow">';
    const { unmount } = renderHook(() => useSeoMeta({ title: "404", noIndex: true }));
    expect(meta('meta[name="robots"]')).toBe("noindex, follow");
    unmount();
    expect(meta('meta[name="robots"]')).toBe("index, follow");
  });

  it("publica el JSON-LD de la página, retira el fijo de index.html y lo quita al salir", () => {
    const fijo = document.createElement("script");
    fijo.type = "application/ld+json";
    fijo.textContent = '{"@type":"TravelAgency","name":"Fija"}';
    document.head.appendChild(fijo);
    const datos = { "@context": "https://schema.org", "@type": "BreadcrumbList", name: "</script><b>" };
    const { unmount } = renderHook(() => useSeoMeta({ title: "X", jsonLd: datos }));
    const scripts = document.head.querySelectorAll('script[type="application/ld+json"]');
    expect(scripts).toHaveLength(1);
    expect(scripts[0].textContent).not.toContain("</script>");
    expect(JSON.parse(scripts[0].textContent ?? "")).toEqual(datos);
    unmount();
    expect(document.head.querySelectorAll('script[type="application/ld+json"]')).toHaveLength(0);
  });
});
