// Agencia suspendida o cancelada: su sitio muestra "Sitio temporalmente no
// disponible" (no el de Alik Tours por defecto) y deja abiertos el panel y
// las páginas de la plataforma. Hallazgo de QA e2e.
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithProviders } from "../../../test/renderWithProviders";
import { AuthModalProvider } from "../../context/AuthModalContext";
import { sitioFueraDeLinea } from "../../hooks/useFuncionesAgencia";
import SitioNoDisponible from "./SitioNoDisponible";

describe("sitio de una agencia suspendida", () => {
  it("solo las rutas públicas de la agencia quedan fuera de línea", () => {
    expect(sitioFueraDeLinea("suspendida", "/")).toBe(true);
    expect(sitioFueraDeLinea("cancelada", "/vuelos")).toBe(true);
    expect(sitioFueraDeLinea("suspendida", "/p/promo")).toBe(true);
    expect(sitioFueraDeLinea("suspendida", "/admin")).toBe(false);
    expect(sitioFueraDeLinea("suspendida", "/verify")).toBe(false);
    expect(sitioFueraDeLinea("suspendida", "/para-agencias")).toBe(false);
    expect(sitioFueraDeLinea("prueba", "/")).toBe(false);
    expect(sitioFueraDeLinea("activa", "/")).toBe(false);
    expect(sitioFueraDeLinea(undefined, "/")).toBe(false);
  });

  it("muestra el nombre de la agencia y ofrece iniciar sesión a su admin", () => {
    renderWithProviders(
      <AuthModalProvider>
        <SitioNoDisponible nombre="Viajes Sol" />
      </AuthModalProvider>,
    );
    expect(screen.getByRole("heading", { name: "Sitio temporalmente no disponible" })).toBeInTheDocument();
    expect(screen.getByText("Viajes Sol")).toBeInTheDocument();
    expect(screen.queryByText(/Alik Tours/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Inicia sesión para reactivarla" })).toBeInTheDocument();
  });
});
