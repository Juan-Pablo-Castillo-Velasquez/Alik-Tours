// Formulario de contacto: errores anunciados y foco en el mensaje de éxito
// cuando el formulario desaparece (WCAG 3.3.1, 2.4.3 y 4.1.3).
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { server } from "../../test/msw/server";
import { renderWithProviders } from "../../test/renderWithProviders";
import Contact from "./Contact";

// La barra y el pie traen tema, notificaciones, etc.: aquí solo importa el formulario.
vi.mock("../components/Navbar", () => ({ default: () => <nav aria-label="Principal" /> }));
vi.mock("../components/Footer", () => ({ default: () => <footer /> }));

beforeAll(() => server.listen({ onUnhandledRequest: "bypass" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe("Contacto (accesibilidad)", () => {
  it("anuncia los errores y, al enviar, lleva el foco al título del éxito", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Contact />, { ruta: "/contact" });
    expect(screen.getByRole("main")).toHaveAttribute("id", "contenido-principal");

    await user.click(screen.getByRole("button", { name: /enviar mensaje/i }));
    const alertas = await screen.findAllByRole("alert");
    expect(alertas.length).toBeGreaterThan(0);
    expect(screen.getByLabelText(/tu nombre completo/i)).toHaveAttribute("aria-invalid", "true");

    await user.type(screen.getByLabelText(/tu nombre completo/i), "Ana Pérez");
    await user.type(screen.getByLabelText(/correo electrónico/i), "ana@correo.com");
    await user.type(screen.getByLabelText(/asunto del mensaje/i), "Consulta de viaje");
    await user.type(screen.getByLabelText(/en qué podemos ayudarte/i), "Quiero cotizar un viaje a Cartagena.");
    await user.click(screen.getByRole("button", { name: /enviar mensaje/i }));

    const titulo = await screen.findByRole("heading", { name: /mensaje enviado con éxito/i });
    expect(titulo).toHaveFocus();
    expect(screen.getByRole("status")).toContainElement(titulo);
  });
});
