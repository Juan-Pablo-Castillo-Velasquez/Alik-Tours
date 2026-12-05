import { describe, expect, it } from "vitest";
import { calcularChecklist, esEjemplo, progreso, type DatosActivacion } from "./checklistActivacion";

const completo: DatosActivacion = {
  correoVerificado: true,
  sitio: { nombre_comercial: "Viajes Sol", logo_url: "/uploads/logo.png", rnt: "12345", razon_social: "Viajes Sol SAS", nit: "900123456" },
  hoteles: [{ nombre_hotel: "Hotel Mar" }],
  paquetes: [],
  pasarela: "stripe",
  facturacionFaltantes: [],
  paginas: [
    { estado: "publicada", es_inicio: true },
    { estado: "publicada", es_inicio: false },
  ],
};

const paso = (d: DatosActivacion, id: string) => calcularChecklist(d).find((p) => p.id === id)!;

describe("checklist de activación", () => {
  it("una agencia nueva sin datos tiene todo pendiente y 0 %", () => {
    const pasos = calcularChecklist({});
    expect(pasos.map((p) => p.id)).toEqual(["marca", "legal", "producto", "pagos", "facturacion", "pagina", "publicar"]);
    expect(progreso(pasos)).toEqual({ hechos: 0, total: 7, porcentaje: 0 });
    expect(paso({}, "legal").falta).toBe("Falta: RNT, razón social, NIT");
    expect(paso({}, "publicar").falta).toMatch(/Completa primero/);
  });

  it("con todo configurado el progreso es 100 % y se puede publicar", () => {
    const pasos = calcularChecklist(completo);
    expect(pasos.every((p) => p.hecho)).toBe(true);
    expect(progreso(pasos).porcentaje).toBe(100);
  });

  it("calcula cada paso desde su dato real", () => {
    expect(paso({ ...completo, sitio: { ...completo.sitio, logo_url: null } }, "marca")).toMatchObject({ hecho: false, falta: "Falta el logo" });
    expect(paso({ ...completo, sitio: { ...completo.sitio, rnt: "" } }, "legal")).toMatchObject({ hecho: false, falta: "Falta: RNT" });
    // Productos de ejemplo e inactivos no cuentan.
    expect(
      paso({ ...completo, hoteles: [{ nombre_hotel: "Ejemplo: Hotel Demo" }], paquetes: [{ nombre_paquete: "Tour", activo: false }] }, "producto").hecho,
    ).toBe(false);
    expect(paso({ ...completo, hoteles: [], paquetes: [{ nombre_paquete: "Tour Eje", activo: true }] }, "producto").hecho).toBe(true);
    // Pagos: simulada pendiente pero confirmable a mano.
    expect(paso({ ...completo, pasarela: "simulada" }, "pagos")).toMatchObject({ hecho: false, confirmable: true });
    expect(paso({ ...completo, pasarela: "simulada", pagosConfirmadosAMano: true }, "pagos").hecho).toBe(true);
    // Facturación: opcional; sin dato o con faltantes, pendiente.
    expect(paso({ ...completo, facturacionFaltantes: ["nit", "resolucion"] }, "facturacion")).toMatchObject({
      hecho: false,
      obligatorio: false,
      falta: "Faltan 2 datos de facturación",
    });
    expect(paso({ ...completo, facturacionFaltantes: null }, "facturacion").falta).toBe("Sin configurar");
    // Página propia publicada, distinta del inicio.
    expect(paso({ ...completo, paginas: [{ estado: "publicada", es_inicio: true }, { estado: "borrador", es_inicio: false }] }, "pagina").hecho).toBe(false);
    expect(paso({ ...completo, paginas: [{ estado: "borrador", es_inicio: true }] }, "publicar").falta).toMatch(/inicio no está publicada/);
  });

  it("si el correo no está verificado, agrega ese paso primero", () => {
    const pasos = calcularChecklist({ ...completo, correoVerificado: false });
    expect(pasos[0]).toMatchObject({ id: "verificar", hecho: false, obligatorio: true });
    expect(pasos.find((p) => p.id === "publicar")?.hecho).toBe(false);
  });

  it("reconoce los nombres de ejemplo", () => {
    expect(esEjemplo("Ejemplo - Cartagena")).toBe(true);
    expect(esEjemplo("[Ejemplo] Tour")).toBe(true);
    expect(esEjemplo("Ejemplar tour")).toBe(false);
    expect(esEjemplo(null)).toBe(false);
  });
});
