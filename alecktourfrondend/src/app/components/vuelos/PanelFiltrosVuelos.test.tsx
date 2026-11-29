import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { FacetasBusquedaVuelos, OfertaVuelo } from "../../services/vuelo.service";
import { vueloEncajaConEstadia } from "../reserva/AgregarVuelo";
import { crearPasajeros, pasajeroIncompleto, redimensionarPasajeros } from "../reserva/FormPasajeros";
import PanelFiltrosVuelos, { lista, pesosCorto } from "./PanelFiltrosVuelos";
import SelectorPasajeros from "./SelectorPasajeros";

const facetas: FacetasBusquedaVuelos = {
  aerolineas: [
    { nombre: "Avianca", total: 3, precio_min: 300000 },
    { nombre: "LATAM", total: 1, precio_min: 250000 },
  ],
  destinos: [],
  escalas: [
    { nombre: "Directo", clave: "0", total: 3, precio_min: 300000 },
    { nombre: "1 escala", clave: "1", total: 1, precio_min: 250000 },
  ],
  franjas: [{ nombre: "Mañana", clave: "manana", total: 2, precio_min: 300000 }],
  clases: [{ nombre: "Económica", clave: "economica", total: 4 }],
  con_equipaje: 2,
  precio_min: 250000,
  precio_max: 900000,
  histograma: [{ desde: 250000, hasta: 900000, total: 4 }],
};

describe("PanelFiltrosVuelos", () => {
  it("muestra cada opción con su conteo y precio desde", () => {
    render(<PanelFiltrosVuelos filtros={{}} facetas={facetas} aplicar={vi.fn()} />);
    expect(screen.getByRole("checkbox", { name: /^Directo \$300 mil 3 vuelos/ })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /^1 escala \$250 mil 1 vuelo$/ })).toBeInTheDocument();
    expect(screen.getByRole("switch")).toBeInTheDocument();
  });

  it("suma y quita valores de un filtro múltiple", () => {
    const aplicar = vi.fn();
    const { rerender } = render(<PanelFiltrosVuelos filtros={{}} facetas={facetas} aplicar={aplicar} />);
    fireEvent.click(screen.getByRole("checkbox", { name: /^1 escala/ }));
    expect(aplicar).toHaveBeenLastCalledWith({ escalas: "1", directos: null });
    rerender(<PanelFiltrosVuelos filtros={{ escalas: "0,1" }} facetas={facetas} aplicar={aplicar} />);
    fireEvent.click(screen.getByRole("checkbox", { name: /^Directo/ }));
    expect(aplicar).toHaveBeenLastCalledWith({ escalas: "1", directos: null });
    fireEvent.click(screen.getByRole("button", { name: /^Mañana/ }));
    expect(aplicar).toHaveBeenLastCalledWith({ franja: "manana" });
  });

  it("formatea precios cortos y listas", () => {
    expect(pesosCorto(249000)).toBe("$249 mil");
    expect(pesosCorto(2290000)).toBe("$2,3 M");
    expect(lista(" a, ,b ")).toEqual(["a", "b"]);
  });
});

describe("SelectorPasajeros", () => {
  it("no deja más bebés que adultos", () => {
    const onCambio = vi.fn();
    render(<SelectorPasajeros valor={{ adultos: 1, ninos: 0, infantes: 1 }} onCambio={onCambio} />);
    fireEvent.click(screen.getByRole("button", { name: /pasajeros/ }));
    expect(screen.getByRole("button", { name: "Agregar bebés" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Quitar adultos" })).toBeDisabled();
  });
});

describe("combos vuelo + hotel", () => {
  const vuelo = { fecha_salida: "2027-01-10", fecha_llegada: "2027-01-10", fecha_regreso: "2027-01-15" } as OfertaVuelo;

  it("un vuelo encaja si llega antes de la entrada y regresa después de la salida", () => {
    expect(vueloEncajaConEstadia(vuelo, "2027-01-10", "2027-01-15")).toBe(true);
    expect(vueloEncajaConEstadia(vuelo, "2027-01-09", "2027-01-12")).toBe(false);
    expect(vueloEncajaConEstadia(vuelo, "2027-01-11", "2027-01-16")).toBe(false);
    expect(vueloEncajaConEstadia({ ...vuelo, fecha_regreso: null }, "2027-01-11", "2027-01-20")).toBe(true);
  });

  it("los pasajeros conservan lo escrito al cambiar la cantidad", () => {
    const ps = crearPasajeros(1, 0);
    expect(pasajeroIncompleto(ps)).toBe(0);
    ps[0] = { ...ps[0], nombres: "Ana", apellidos: "Ruiz", fecha_nacimiento: "1990-01-01", numero_documento: "123" };
    expect(pasajeroIncompleto(ps)).toBe(-1);
    const dos = redimensionarPasajeros(ps, 1, 1);
    expect(dos).toHaveLength(2);
    expect(dos[0].nombres).toBe("Ana");
    expect(dos[1].tipo).toBe("nino");
    expect(pasajeroIncompleto(dos)).toBe(1);
  });
});
