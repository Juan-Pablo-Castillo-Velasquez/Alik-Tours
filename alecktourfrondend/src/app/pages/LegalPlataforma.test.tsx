import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { DPA_PLATAFORMA, TERMINOS_PLATAFORMA } from "../content/legalPlataforma";
import { TerminosPlataforma, TratamientoDatosPlataforma } from "./LegalPlataforma";

const abrir = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe("Legales de la plataforma", () => {
  it("los términos muestran versión, fecha, la nota de borrador y todas las cláusulas", () => {
    abrir(<TerminosPlataforma />);
    expect(screen.getByRole("heading", { level: 1, name: "Términos del servicio" })).toBeInTheDocument();
    expect(screen.getByText(/Versión 2026-12-02-borrador · 2 de diciembre de 2026/)).toBeInTheDocument();
    expect(screen.getByText("Borrador: debe revisarlo un abogado antes de publicarse.")).toBeInTheDocument();
    expect(TERMINOS_PLATAFORMA).toHaveLength(19);
    expect(screen.getByRole("heading", { level: 2, name: /19\. Acuerdo de tratamiento de datos/ })).toBeInTheDocument();
    expect(screen.getByText(/Ley 1336 de 2009/)).toBeInTheDocument();
  });

  it("el acuerdo de datos deja a la agencia como responsable y a la plataforma como encargada", () => {
    abrir(<TratamientoDatosPlataforma />);
    expect(DPA_PLATAFORMA).toHaveLength(15);
    expect(screen.getByText(/la Agencia, como Responsable del tratamiento/)).toBeInTheDocument();
    expect(screen.getByText(/como Encargada, en los términos de la Ley 1581 de 2012/)).toBeInTheDocument();
    for (const enlace of screen.getAllByRole("link", { name: "Términos del servicio" })) {
      expect(enlace).toHaveAttribute("href", "/terminos-plataforma");
    }
    // No inventa los datos de la empresa: quedan pendientes.
    expect(screen.getAllByText(/\[Pendiente: razón social y NIT/).length).toBeGreaterThan(0);
  });
});
