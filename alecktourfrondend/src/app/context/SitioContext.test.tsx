// Contexto: identidad de la agencia editable en el panel ("Sitio web").
import { renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { API } from "../../test/msw/handlers";
import { server } from "../../test/msw/server";
import { useSeoMeta } from "../hooks/useSeoMeta";
import type { Sitio } from "../services/sitio.service";
import { enlaceWhatsAppAgencia } from "../utils/whatsapp";
import { SitioProvider, useSitio } from "./SitioContext";
import { normalizarSitio, obtenerSitio, reiniciarSitioParaTests, resolverUrlImagen, SITIO_POR_DEFECTO } from "./sitioIdentidad";

const otra: Sitio = {
  ...SITIO_POR_DEFECTO,
  nombre_comercial: "Viajes Caribe",
  whatsapp: "3001234567",
  favicon_url: "/uploads/sitio/favicon.png",
  logo_url: null,
};

const responder = (sitio: Sitio | null, menu: unknown = []) =>
  server.use(
    http.get(`${API}/api/sitio`, () => (sitio ? HttpResponse.json(sitio) : HttpResponse.json({ detail: "x" }, { status: 500 }))),
    http.get(`${API}/api/paginas/menu`, () => HttpResponse.json(menu)),
    http.get(`${API}/api/sitio/menus`, () => HttpResponse.json({ principal: null, pie: null })),
  );

const wrapper = ({ children }: { children: ReactNode }) => <SitioProvider>{children}</SitioProvider>;
const meta = (sel: string) => document.head.querySelector(sel)?.getAttribute("content");

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  server.resetHandlers();
  reiniciarSitioParaTests();
});
afterAll(() => server.close());
beforeEach(() => {
  document.head.innerHTML = `
    <link id="favicon-svg" rel="icon" href="/favicon.svg">
    <link id="favicon-png" rel="icon" href="/favicon.png">`;
});

describe("SitioContext", () => {
  it("fuera del proveedor devuelve la identidad de siempre", () => {
    const { result } = renderHook(() => useSitio());
    expect(result.current.sitio.nombre_comercial).toBe("Alik Tours");
    expect(result.current.menu).toEqual([]);
  });

  it("carga la identidad y el menú del API, y los recuerda para la próxima visita", async () => {
    responder(otra, [{ slug: "nosotros", titulo: "Nosotros" }]);
    const { result } = renderHook(() => useSitio(), { wrapper });
    expect(result.current.sitio.nombre_comercial).toBe("Alik Tours");
    await waitFor(() => expect(result.current.sitio.nombre_comercial).toBe("Viajes Caribe"));
    await waitFor(() => expect(result.current.menu).toEqual([{ slug: "nosotros", titulo: "Nosotros" }]));
    expect(obtenerSitio().nombre_comercial).toBe("Viajes Caribe");
    expect(meta('meta[property="og:site_name"]')).toBe("Viajes Caribe");
    expect(document.getElementById("favicon-png")?.getAttribute("href")).toBe("http://api.test/uploads/sitio/favicon.png");
    expect(JSON.parse(localStorage.getItem("alik:sitio") ?? "{}").nombre_comercial).toBe("Viajes Caribe");
    // El WhatsApp de la agencia usa el número nuevo.
    expect(enlaceWhatsAppAgencia("Hola")).toBe("https://wa.me/573001234567?text=Hola");
  });

  it("arranca con la última identidad guardada aunque el API falle", async () => {
    localStorage.setItem("alik:sitio", JSON.stringify(otra));
    localStorage.setItem("alik:paginas-menu", JSON.stringify([{ slug: "a", titulo: "A" }]));
    responder(null);
    const { result } = renderHook(() => useSitio(), { wrapper });
    expect(result.current.sitio.nombre_comercial).toBe("Viajes Caribe");
    expect(result.current.menu).toEqual([{ slug: "a", titulo: "A" }]);
    await new Promise((r) => setTimeout(r, 20));
    expect(result.current.sitio.nombre_comercial).toBe("Viajes Caribe");
  });

  it("con ?agencia=<slug> no arranca con la identidad guardada de otra agencia", async () => {
    // Hallazgo QA e2e: al pasar de una agencia a otra en la misma pestaña
    // (modo soporte, ?agencia=) se veía primero el nombre de la anterior.
    localStorage.setItem("alik:sitio", JSON.stringify(otra));
    sessionStorage.setItem("agencia", "viajes-sol");
    try {
      responder(null);
      const { result } = renderHook(() => useSitio(), { wrapper });
      expect(result.current.sitio.nombre_comercial).not.toBe("Viajes Caribe");
      await new Promise((r) => setTimeout(r, 20));
      expect(result.current.sitio.nombre_comercial).not.toBe("Viajes Caribe");
    } finally {
      sessionStorage.removeItem("agencia");
    }
  });

  it("si el API falla y no hay nada guardado, todo queda como hoy", async () => {
    responder(null);
    const { result } = renderHook(() => useSitio(), { wrapper });
    await new Promise((r) => setTimeout(r, 20));
    expect(result.current.sitio).toEqual(SITIO_POR_DEFECTO);
    expect(document.getElementById("favicon-png")?.getAttribute("href")).toBe("/favicon.png");
    expect(enlaceWhatsAppAgencia("Hola")).toBe("https://wa.me/573228174200?text=Hola");
  });

  it("useSeoMeta usa el nombre comercial como sufijo del título", async () => {
    responder(otra);
    renderHook(() => useSeoMeta({ title: "Paquetes" }), { wrapper });
    await waitFor(() => expect(document.title).toBe("Paquetes | Viajes Caribe"));
    expect(meta('meta[property="og:site_name"]')).toBe("Viajes Caribe");
  });

  it("normaliza respuestas incompletas y resuelve URLs de imágenes", () => {
    expect(normalizarSitio({ nombre_comercial: "  " }).nombre_comercial).toBe("Alik Tours");
    expect(normalizarSitio(null)).toEqual(SITIO_POR_DEFECTO);
    expect(resolverUrlImagen("/logo.png")).toBe("/logo.png");
    expect(resolverUrlImagen("https://x.co/a.png")).toBe("https://x.co/a.png");
  });

  it("sin WhatsApp usa el teléfono de la agencia", async () => {
    responder({ ...otra, whatsapp: null, telefono: "3109998877" });
    const { result } = renderHook(() => useSitio(), { wrapper });
    await waitFor(() => expect(result.current.sitio.telefono).toBe("3109998877"));
    expect(enlaceWhatsAppAgencia("Hola")).toBe("https://wa.me/573109998877?text=Hola");
  });
});
