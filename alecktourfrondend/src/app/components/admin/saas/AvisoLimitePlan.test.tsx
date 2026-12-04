// 403 limite_plan de cualquier pantalla → aviso global con "Mejorar plan".
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { apiFetch } from "../../../api/v1/api";
import { API } from "../../../../test/msw/handlers";
import { server } from "../../../../test/msw/server";
import AvisoLimitePlan from "./AvisoLimitePlan";
import { act } from "react";

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function Ruta() {
  const l = useLocation();
  return <p data-testid="ruta">{l.pathname + l.search}</p>;
}

function abrir() {
  render(
    <MemoryRouter initialEntries={["/admin"]}>
      <AvisoLimitePlan />
      <Routes>
        <Route path="*" element={<Ruta />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("AvisoLimitePlan", () => {
  it("un 403 limite_plan abre el aviso con el mensaje y lleva a Mi plan", async () => {
    server.use(
      http.post(`${API}/api/hoteles/`, () =>
        HttpResponse.json(
          { detail: "Tu plan Inicial permite 30 productos. Mejora tu plan para agregar más.", codigo: "limite_plan", clave: "max_productos", limite: 30, uso: 30, plan: "inicial" },
          { status: 403 },
        ),
      ),
    );
    abrir();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await act(async () => {
      await apiFetch("/hoteles/", { method: "POST", body: {} }).catch(() => null);
    });
    const dialogo = await screen.findByRole("dialog", { name: "Llegaste al límite de tu plan" });
    expect(dialogo).toHaveTextContent("Tu plan Inicial permite 30 productos. Mejora tu plan para agregar más.");
    expect(screen.getByRole("button", { name: "Mejorar plan" })).toHaveFocus();
    await userEvent.click(screen.getByRole("button", { name: "Mejorar plan" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByTestId("ruta")).toHaveTextContent("/admin?modulo=suscripcion");
  });

  it("modulo_no_incluido usa otro título y Escape lo cierra", async () => {
    server.use(
      http.get(`${API}/api/vuelos`, () =>
        HttpResponse.json({ detail: "Vuelos no está en tu plan.", codigo: "modulo_no_incluido", clave: "modulo_vuelos", plan: "inicial" }, { status: 403 }),
      ),
    );
    abrir();
    await act(async () => {
      await apiFetch("/vuelos").catch(() => null);
    });
    expect(await screen.findByRole("dialog", { name: "Función no incluida en tu plan" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
