// Módulo "Mi agencia": vista previa en vivo, contraste AA, barra de cambios
// sin guardar, validación por campo y aplicación de la marca al documento.
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { API } from "../../../../test/msw/handlers";
import { server } from "../../../../test/msw/server";
import { SITIO_POR_DEFECTO } from "../../../context/sitioIdentidad";
import { aplicarMarca, contraste, cssMarca, porcentajePerfil, primarioLegible } from "../../../utils/marcaAgencia";
import ModuleMiAgencia from "./ModuleMiAgencia";
import { errorCampo } from "./formularioAgencia";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const SITIO = { ...SITIO_POR_DEFECTO, nombre_comercial: "Viajes Caribe", eslogan: "Mar y sol" };
const DIRECCION = {
  slug: "viajes-caribe",
  url_sitio: "https://viajes-caribe.aliktours.com/",
  subdominio: "viajes-caribe.aliktours.com",
  dominio_personalizado: null,
  permite_subdominio: true,
  permite_dominio_propio: false,
  plan: "inicial",
};

function preparar(guardar?: (cuerpo: Record<string, unknown>) => void) {
  server.use(
    http.get(`${API}/api/admin/sitio`, () => HttpResponse.json(SITIO)),
    http.get(`${API}/api/admin/sitio/direccion`, () => HttpResponse.json(DIRECCION)),
    http.put(`${API}/api/admin/sitio`, async ({ request }) => {
      const cuerpo = (await request.json()) as Record<string, unknown>;
      guardar?.(cuerpo);
      return HttpResponse.json({ ...SITIO, ...cuerpo });
    }),
    http.get(`${API}/api/sitio`, () => HttpResponse.json(SITIO)),
    http.get(`${API}/api/paginas/menu`, () => HttpResponse.json([])),
    http.get(`${API}/api/sitio/menus`, () => HttpResponse.json({ principal: null, pie: null })),
  );
}

describe("ModuleMiAgencia", () => {
  it("la vista previa refleja el nombre y la descripción antes de guardar", async () => {
    preparar();
    render(<ModuleMiAgencia />);
    const nombre = await screen.findByLabelText(/Nombre comercial/);
    const previa = screen.getByTestId("vista-previa-marca");
    expect(within(previa).getByTestId("vp-nombre")).toHaveTextContent("Viajes Caribe");

    fireEvent.change(nombre, { target: { value: "Caribe Azul" } });
    fireEvent.change(screen.getByLabelText(/Descripción corta/), { target: { value: "Viajes a la medida por el Caribe." } });

    expect(within(previa).getByTestId("vp-nombre")).toHaveTextContent("Caribe Azul");
    expect(within(previa).getByTestId("vp-titulo-pestana")).toHaveTextContent("Inicio | Caribe Azul");
    expect(within(previa).getByTestId("vp-descripcion")).toHaveTextContent("Viajes a la medida por el Caribe.");
    expect(within(previa).getAllByText("viajes-caribe.aliktours.com").length).toBeGreaterThan(0);
  });

  it("muestra la barra de cambios sin guardar, descarta y guarda", async () => {
    let enviado: Record<string, unknown> | null = null;
    preparar((c) => (enviado = c));
    render(<ModuleMiAgencia />);
    const nombre = await screen.findByLabelText(/Nombre comercial/);
    expect(screen.queryByRole("region", { name: "Cambios sin guardar" })).not.toBeInTheDocument();

    fireEvent.change(nombre, { target: { value: "Otro nombre" } });
    const barra = screen.getByRole("region", { name: "Cambios sin guardar" });
    fireEvent.click(within(barra).getByRole("button", { name: "Descartar" }));
    expect(nombre).toHaveValue("Viajes Caribe");
    expect(screen.queryByRole("region", { name: "Cambios sin guardar" })).not.toBeInTheDocument();

    fireEvent.change(nombre, { target: { value: "Caribe Azul" } });
    fireEvent.click(within(screen.getByRole("region", { name: "Cambios sin guardar" })).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(enviado).toMatchObject({ nombre_comercial: "Caribe Azul" }));
    await waitFor(() => expect(screen.queryByRole("region", { name: "Cambios sin guardar" })).not.toBeInTheDocument());
  });

  it("no guarda con errores: lleva a la sección y marca el campo de forma accesible", async () => {
    let llamadas = 0;
    preparar(() => llamadas++);
    render(<ModuleMiAgencia />);
    await screen.findByLabelText(/Nombre comercial/);
    fireEvent.click(screen.getByRole("button", { name: /Redes sociales/ }));
    fireEvent.change(screen.getByLabelText("Instagram"), { target: { value: "https://facebook.com/x" } });
    fireEvent.click(screen.getByRole("button", { name: /^Marca/ }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    const campo = await screen.findByLabelText("Instagram");
    expect(campo).toHaveAttribute("aria-invalid", "true");
    expect(campo).toHaveAccessibleDescription(/enlace https de Instagram/);
    expect(llamadas).toBe(0);
  });

  it("verifica el contraste AA en vivo y avisa cuando el color es muy claro", async () => {
    preparar();
    render(<ModuleMiAgencia seccionInicial="estilo" />);
    const hex = await screen.findByLabelText("Color principal");
    fireEvent.change(hex, { target: { value: "#0b5d7a" } });
    expect(within(screen.getByTestId("contraste")).getAllByText(/AA$/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/muy claro para llevar texto blanco/)).not.toBeInTheDocument();

    fireEvent.change(hex, { target: { value: "#ffd166" } });
    expect(screen.getByText(/muy claro para llevar texto blanco/)).toBeInTheDocument();
    expect(screen.getByText(/bajo AA/)).toBeInTheDocument();
    // La vista previa usa el color ya ajustado para que el botón se lea.
    const boton = screen.getByTestId("vp-boton");
    expect(boton.closest("[data-testid='vista-previa-marca']")).toHaveStyle({ "--primary": primarioLegible("#ffd166") });
  });

  it("calcula y ofrece el dígito de verificación del NIT", async () => {
    preparar();
    render(<ModuleMiAgencia seccionInicial="legal" />);
    fireEvent.change(await screen.findByLabelText("NIT sin dígito de verificación"), { target: { value: "900123456" } });
    expect(screen.getByText("Para este NIT el dígito de verificación es 8.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Usar 8 como dígito de verificación" }));
    expect(screen.getByLabelText("Dígito de verificación")).toHaveValue("8");
  });

  it("la dirección web queda en solo lectura si el plan no incluye dominio propio", async () => {
    preparar();
    const onIr = vi.fn();
    render(<ModuleMiAgencia seccionInicial="direccion" onIr={onIr} />);
    expect(await screen.findByTestId("url-sitio")).toHaveTextContent(DIRECCION.url_sitio);
    expect(screen.queryByLabelText("Dominio")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ver planes en Mi plan" }));
    expect(onIr).toHaveBeenCalledWith("suscripcion");
  });
});

describe("marcaAgencia", () => {
  it("oscurece lo justo un primario claro para cumplir AA con texto blanco", () => {
    expect(contraste("#ffffff", "#000000")).toBeCloseTo(21, 0);
    const ajustado = primarioLegible("#ffd166");
    expect(contraste(ajustado, "#ffffff")).toBeGreaterThanOrEqual(4.5);
    expect(primarioLegible("#0b5d7a")).toBe("#0b5d7a");
  });

  it("genera CSS solo con marca propia y respeta los temas de temporada", () => {
    expect(cssMarca({})).toBe("");
    const css = cssMarca({ color_primario: "#0b5d7a", tipografia: "lora", esquinas: "rectas" });
    expect(css).toContain(":not([data-tema-temporada])");
    expect(css).toContain("--primary: #0b5d7a");
    expect(css).toContain("--font-sitio:");
    expect(css).toContain("--radius: 0.125rem");
  });

  it("aplica y retira la marca del documento", () => {
    aplicarMarca({ color_primario: "#1f5f3f" });
    expect(document.documentElement.hasAttribute("data-marca-agencia")).toBe(true);
    expect(document.getElementById("marca-agencia-runtime")?.textContent).toContain("#1f5f3f");
    aplicarMarca({});
    expect(document.documentElement.hasAttribute("data-marca-agencia")).toBe(false);
    expect(document.getElementById("marca-agencia-runtime")).toBeNull();
  });

  it("mide el perfil completo y valida redes y colores", () => {
    expect(porcentajePerfil({})).toBe(0);
    expect(porcentajePerfil({ logo_url: "/l.png", whatsapp: "300" })).toBeGreaterThan(0);
    expect(errorCampo("color_primario", "rojo")).toMatch(/#RRGGBB/);
    expect(errorCampo("youtube_url", "https://youtu.be/x")).toBe("");
    expect(errorCampo("tiktok_url", "javascript:alert(1)")).toMatch(/TikTok/);
    expect(errorCampo("nit", "900123456-7")).toMatch(/es 8/);
  });
});
