// Página de venta de la plataforma: planes desde la API, ciclo anual,
// enlaces de prueba gratis, SEO propio y nada de testimonios inventados.
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { API } from "../../test/msw/handlers";
import { saasHandlers } from "../../test/msw/saas";
import { server } from "../../test/msw/server";
import ParaAgencias from "./ParaAgencias";

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function abrir() {
  return render(
    <MemoryRouter>
      <ParaAgencias />
    </MemoryRouter>,
  );
}

describe("ParaAgencias", () => {
  it("muestra los precios que entrega la API y cambia a anual", async () => {
    server.use(...saasHandlers());
    const user = userEvent.setup();
    abrir();
    const planes = screen.getAllByRole("list")[0];
    expect(await within(document.body).findByText("$ 139.000")).toBeInTheDocument();
    expect(planes).toBeTruthy();
    await user.click(screen.getByRole("radio", { name: /Anual/ }));
    expect(screen.getByText("$ 1.390.000")).toBeInTheDocument();
    expect(screen.getAllByText(/antes de IVA/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Valores de referencia/)).not.toBeInTheDocument();
  });

  it("sin la API de planes usa los valores de referencia y lo avisa", async () => {
    server.use(http.get(`${API}/api/planes`, () => HttpResponse.json({ detail: "Not Found" }, { status: 404 })));
    abrir();
    expect(screen.getByText("$ 129.000")).toBeInTheDocument();
    expect(await screen.findByText(/Valores de referencia/)).toBeInTheDocument();
  });

  it("llama a la prueba gratis, enlaza el registro con el plan y los legales", async () => {
    server.use(...saasHandlers());
    abrir();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Tu agencia de viajes en línea, lista en una tarde.");
    expect(screen.getByRole("link", { name: /Prueba gratis 14 días/ })).toHaveAttribute("href", "/registro-agencia");
    expect(screen.getByRole("link", { name: /plan Profesional/ })).toHaveAttribute("href", "/registro-agencia?plan=profesional");
    expect(screen.getAllByRole("link", { name: "Términos del servicio" })[0]).toHaveAttribute("href", "/terminos-plataforma");
    await waitFor(() => expect(document.title).toMatch(/\| AlikTours$/));
    expect(document.querySelector('script[data-seo="pagina"]')?.textContent).toContain("SoftwareApplication");
  });

  it("no inventa clientes: sin testimonios y la maqueta lleva la etiqueta Ejemplo", () => {
    server.use(...saasHandlers());
    abrir();
    expect(screen.queryByText(/testimonio/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/clientes satisfechos|confían en nosotros/i)).not.toBeInTheDocument();
    const maqueta = screen.getByRole("figure", { name: /Maqueta de ejemplo/ });
    expect(within(maqueta).getByText("Ejemplo")).toBeInTheDocument();
  });

  it("las preguntas frecuentes responden quién es responsable de los datos", () => {
    server.use(...saasHandlers());
    abrir();
    expect(screen.getByText("¿Quién es responsable de los datos de mis viajeros?")).toBeInTheDocument();
    expect(screen.getByText(/Tu agencia es la responsable del tratamiento y la plataforma es encargada/)).toBeInTheDocument();
  });
});
