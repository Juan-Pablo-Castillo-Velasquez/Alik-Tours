import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { PlaneLanding } from "lucide-react";
import CampoSugerencias from "./CampoSugerencias";
import type { Sugerencia } from "./sugerencias";

const OPCIONES: Sugerencia[] = [
  { clave: "CTG", valor: "Cartagena", titulo: "Cartagena", codigo: "CTG", tipo: "lugar", meta: "5 vuelos llegan" },
  { clave: "CUN", valor: "Cancún", titulo: "Cancún", codigo: "CUN", tipo: "lugar" },
];

function Prueba({ onElegir }: { onElegir: (s: Sugerencia) => void }) {
  const [v, setV] = useState("");
  return (
    <CampoSugerencias
      etiqueta="Destino"
      icono={PlaneLanding}
      valor={v}
      onCambio={setV}
      onElegir={(s) => {
        setV(s.valor);
        onElegir(s);
      }}
      sugerir={(q) => OPCIONES.filter((o) => o.titulo.toLowerCase().includes(q.toLowerCase()))}
      claseCampo=""
    />
  );
}

describe("CampoSugerencias", () => {
  it("muestra coincidencias al escribir y se elige con el teclado", () => {
    const elegir = vi.fn();
    render(<Prueba onElegir={elegir} />);
    const campo = screen.getByRole("combobox", { name: "Destino" });
    fireEvent.change(campo, { target: { value: "can" } });
    expect(screen.getByRole("listbox")).toBeInTheDocument();
    expect(screen.getAllByRole("option")).toHaveLength(1);
    expect(screen.getByRole("status")).toHaveTextContent("1 coincidencia");
    fireEvent.keyDown(campo, { key: "ArrowDown" });
    expect(campo).toHaveAttribute("aria-activedescendant");
    fireEvent.keyDown(campo, { key: "Enter" });
    expect(elegir).toHaveBeenCalledWith(expect.objectContaining({ valor: "Cancún" }));
    expect(campo).toHaveValue("Cancún");
  });

  it("dice cuando no hay coincidencias y Escape cierra la lista", () => {
    render(<Prueba onElegir={vi.fn()} />);
    const campo = screen.getByRole("combobox", { name: "Destino" });
    fireEvent.change(campo, { target: { value: "zzz" } });
    expect(screen.getByText(/No encontramos «zzz»/)).toBeInTheDocument();
    fireEvent.keyDown(campo, { key: "Escape" });
    expect(campo).toHaveAttribute("aria-expanded", "false");
  });

  it("el botón de borrar limpia el campo", () => {
    render(<Prueba onElegir={vi.fn()} />);
    const campo = screen.getByRole("combobox", { name: "Destino" });
    fireEvent.change(campo, { target: { value: "car" } });
    fireEvent.click(screen.getByRole("button", { name: "Borrar destino" }));
    expect(campo).toHaveValue("");
  });
});
