import { describe, expect, it } from "vitest";
import { esRutaPlataforma } from "./rutasPlataforma";

describe("esRutaPlataforma", () => {
  it("reconoce las rutas de la plataforma y no las de la agencia", () => {
    expect(esRutaPlataforma("/para-agencias")).toBe(true);
    expect(esRutaPlataforma("/registro-agencia")).toBe(true);
    expect(esRutaPlataforma("/terminos-plataforma")).toBe(true);
    expect(esRutaPlataforma("/")).toBe(false);
    expect(esRutaPlataforma("/terms")).toBe(false);
    expect(esRutaPlataforma("/para-agencias-x")).toBe(false);
  });
});
