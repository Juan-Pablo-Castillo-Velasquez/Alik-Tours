import { describe, expect, it } from "vitest";
import type { LugarVuelo } from "../../services/vuelo.service";
import { sugerirLugares, sugerirPalabraClave } from "./sugerencias";
import { buscarAeropuerto, distanciaKm } from "../../data/aeropuertos";

const L = (ciudad: string, iata: string, pais: string, salidas: number, llegadas: number, aeropuerto = ""): LugarVuelo => ({
  ciudad,
  iata,
  pais,
  aeropuerto,
  salidas,
  llegadas,
});

const lugares = [
  L("Bogotá", "BOG", "Colombia", 10, 1, "El Dorado"),
  L("Medellín", "MDE", "Colombia", 3, 2, "José María Córdova"),
  L("Cartagena", "CTG", "Colombia", 0, 5, "Rafael Núñez"),
  L("Cancún", "CUN", "México", 0, 2, "Internacional de Cancún"),
];
const rutas: [string, string][] = [
  ["Bogotá", "Cartagena"],
  ["Medellín", "Cancún"],
];

describe("sugerencias del buscador de vuelos", () => {
  it("encuentra la ciudad sin tildes y por código", () => {
    expect(sugerirLugares("bogo", lugares, { rol: "origen" })[0].titulo).toBe("Bogotá");
    expect(sugerirLugares("mde", lugares, { rol: "origen" })[0].titulo).toBe("Medellín");
    expect(sugerirLugares("medellin", lugares, { rol: "origen" })[0].codigo).toBe("MDE");
  });

  it("en origen solo sugiere ciudades de donde salen vuelos", () => {
    const titulos = sugerirLugares("", lugares, { rol: "origen" }).map((s) => s.titulo);
    expect(titulos).toEqual(expect.arrayContaining(["Bogotá", "Medellín"]));
    expect(titulos).not.toContain("Cartagena");
  });

  it("en destino pone primero las rutas que existen desde el origen", () => {
    const s = sugerirLugares("ca", lugares, { rol: "destino", otroLado: "Bogotá", rutas });
    expect(s[0].titulo).toBe("Cartagena");
    expect(s[0].destacada).toBe(true);
    expect(s[0].meta).toBe("Con vuelos desde Bogotá");
    expect(s.find((x) => x.titulo === "Cancún")?.destacada).toBeFalsy();
  });

  it("no sugiere como destino la misma ciudad de origen", () => {
    expect(sugerirLugares("bog", lugares, { rol: "destino", otroLado: "BOG" }).some((s) => s.titulo === "Bogotá")).toBe(false);
  });

  it("avisa cuando la ciudad existe pero no tiene vuelos publicados", () => {
    const s = sugerirLugares("paris", lugares, { rol: "destino" });
    expect(s[0]).toMatchObject({ titulo: "París", tipo: "sin-vuelos", codigo: "CDG" });
  });

  it("palabra clave sugiere aerolíneas, países y ciudades", () => {
    const aer = [{ nombre: "Avianca", total: 4 }, { nombre: "LATAM", total: 2 }];
    expect(sugerirPalabraClave("avi", lugares, aer)[0]).toMatchObject({ titulo: "Avianca", tipo: "aerolinea" });
    expect(sugerirPalabraClave("mexi", lugares, aer)[0].titulo).toBe("México");
    expect(sugerirPalabraClave("", lugares, aer).map((s) => s.titulo)).toEqual(["Avianca", "LATAM"]);
  });
});

describe("aeropuertos", () => {
  it("reconoce ciudades con o sin tildes, en inglés y por código", () => {
    expect(buscarAeropuerto("Bogota")?.iata).toBe("BOG");
    expect(buscarAeropuerto("new york")?.iata).toBe("JFK");
    expect(buscarAeropuerto("ctg")?.ciudad).toBe("Cartagena");
    expect(buscarAeropuerto("Pueblo inventado")).toBeNull();
  });
  it("calcula la distancia en línea recta", () => {
    const km = distanciaKm(buscarAeropuerto("BOG")!, buscarAeropuerto("CTG")!);
    expect(km).toBeGreaterThan(600);
    expect(km).toBeLessThan(700);
  });
});
