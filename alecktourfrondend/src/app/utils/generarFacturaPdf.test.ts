// Unidad: comprobante de pago en PDF (perfil del cliente > Facturas).
// Autor (semana 2, capa Front): Juan Pablo Castillo.
//
// jsPDF se reemplaza por un doble que solo anota los textos y el nombre
// del archivo: lo que se prueba es QUÉ dice el comprobante, no cómo dibuja
// jsPDF (la librería ya tiene sus propios tests).
import { beforeEach, describe, expect, it, vi } from "vitest";

const pdf = vi.hoisted(() => {
  const textos: string[] = [];
  const guardados: string[] = [];
  const imagenes: unknown[][] = [];
  class DocFalso {
    text(t: string | string[]) {
      textos.push(Array.isArray(t) ? t.join(" ") : t);
    }
    save(nombre: string) {
      guardados.push(nombre);
    }
    setFont() {}
    setFontSize() {}
    setTextColor() {}
    setDrawColor() {}
    setLineWidth() {}
    setFillColor() {}
    line() {}
    rect() {}
    addImage(...args: unknown[]) {
      imagenes.push(args);
    }
  }
  return { textos, guardados, imagenes, DocFalso };
});

vi.mock("jspdf", () => ({ jsPDF: pdf.DocFalso }));

import { reiniciarSitioParaTests, SITIO_POR_DEFECTO } from "../context/sitioIdentidad";
import type { Sitio } from "../services/sitio.service";
import { generarFacturaPdf } from "./generarFacturaPdf";

// Sin logo: el comprobante no intenta descargar ninguna imagen.
const sinLogo: Sitio = { ...SITIO_POR_DEFECTO, logo_url: null };

const pagoBase = {
  id_pago: 45,
  id_reserva: 7,
  monto: 1250000,
  estado: "pagado",
  referencia: "REF-123",
  fecha_pago: "2026-11-02T15:30:00-05:00",
  numero_factura: "FAC-000045",
  metodo_pago: { nombre_metodo: "Tarjeta de crédito" },
};

describe("generarFacturaPdf", () => {
  beforeEach(() => {
    pdf.textos.length = 0;
    pdf.guardados.length = 0;
    pdf.imagenes.length = 0;
    reiniciarSitioParaTests();
  });

  it("muestra el total en pesos colombianos y guarda el archivo con el número de comprobante", async () => {
    // Act
    await generarFacturaPdf(pagoBase, undefined, undefined, sinLogo);
    // Assert
    expect(pdf.textos).toContain("$1.250.000 COP");
    expect(pdf.textos).toContain("FAC-000045");
    expect(pdf.guardados).toEqual(["comprobante-pago-FAC-000045.pdf"]);
  });

  it("sin número de comprobante usa el id del pago en el título y en el archivo", async () => {
    await generarFacturaPdf({ ...pagoBase, numero_factura: null }, undefined, undefined, sinLogo);

    expect(pdf.textos).toContain("#45");
    expect(pdf.guardados).toEqual(["comprobante-pago-45.pdf"]);
  });

  it("factura a nombre del cliente, con ciudad y país solo si existen", async () => {
    const cliente = { nombre: "Ana", apellido: "Pérez", cedula: "1020304050", correo: "ana@correo.com" };

    await generarFacturaPdf(pagoBase, undefined, { ...cliente, ciudad: "Medellín", pais: "Colombia" }, sinLogo);
    expect(pdf.textos).toEqual(expect.arrayContaining(["Ana Pérez", "Documento: 1020304050", "Medellín, Colombia"]));

    pdf.textos.length = 0;
    await generarFacturaPdf(pagoBase, undefined, { ...cliente, ciudad: null, pais: "Colombia" }, sinLogo);
    expect(pdf.textos).toContain("Colombia");
  });

  it("sin cliente ni reserva, el concepto es el número de reserva", async () => {
    await generarFacturaPdf({ ...pagoBase, metodo_pago: null, referencia: null }, undefined, undefined, sinLogo);

    expect(pdf.textos.filter((t) => t === "Reserva #7")).toHaveLength(2); // facturado a + concepto
    expect(pdf.textos).toContain("—"); // método de pago desconocido
    expect(pdf.textos).toContain("Referencia: —  ·  Estado: pagado");
  });

  it("las fechas del viaje salen en el día correcto en Colombia (no el día anterior)", async () => {
    // Arrange: fechas sin hora, tal como llegan de la reserva
    const reserva = { hotel_nombre: "Hotel Caribe", fecha_inicio: "2026-12-01", fecha_fin: "2026-12-05" };
    // Act
    await generarFacturaPdf(pagoBase, reserva, undefined, sinLogo);
    // Assert
    expect(pdf.textos).toContain("Hotel Caribe (01 de diciembre de 2026 - 05 de diciembre de 2026)");
  });

  it("una fecha inválida o vacía se muestra como guion", async () => {
    await generarFacturaPdf({ ...pagoBase, fecha_pago: "no-es-fecha" }, { destino: "Cartagena" }, undefined, sinLogo);

    expect(pdf.textos).toContain("Fecha de pago: —");
    expect(pdf.textos).toContain("Cartagena (— - —)");
  });

  it("el emisor es la agencia del sitio, no una marca fija", async () => {
    const demo: Sitio = {
      ...sinLogo,
      nombre_comercial: "Agencia Demo",
      razon_social: "Agencia Demo S.A.S.",
      nit: "900123456-7",
      rnt: "98765",
      telefono: "+57 300 000 0000",
      email_contacto: "hola@agenciademo.com",
    };
    await generarFacturaPdf(pagoBase, undefined, undefined, demo);

    const todo = pdf.textos.join(" | ");
    expect(pdf.textos[0]).toBe("Agencia Demo");
    expect(todo).toContain("Agencia Demo S.A.S. · NIT 900123456-7");
    expect(todo).toContain("RNT 98765 · +57 300 000 0000 · hola@agenciademo.com");
    expect(todo).toContain("transacción en Agencia Demo.");
    expect(todo).not.toContain("Alik Tours");
  });

  it("sin datos legales los marca como pendientes en vez de inventarlos", async () => {
    await generarFacturaPdf(pagoBase, undefined, undefined, { ...sinLogo, rnt: null, telefono: null });

    expect(pdf.textos).toContain("[Pendiente: razón social] · NIT [Pendiente: NIT]");
    expect(pdf.textos).toContain("Agencia de viajes · RNT [Pendiente: RNT]");
  });

  it("dibuja el logo PNG del sitio cuando se puede descargar", async () => {
    const png = new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" });
    const fetchFalso = vi.fn().mockResolvedValue({ ok: true, blob: async () => png });
    vi.stubGlobal("fetch", fetchFalso);
    try {
      await generarFacturaPdf(pagoBase, undefined, undefined, { ...sinLogo, logo_url: "https://cdn.test/logo.png" });
    } finally {
      vi.unstubAllGlobals();
    }
    expect(fetchFalso).toHaveBeenCalledWith("https://cdn.test/logo.png", expect.anything());
    expect(pdf.imagenes).toHaveLength(1);
    expect(pdf.imagenes[0][1]).toBe("PNG");
  });

  it("un logo WebP o una descarga fallida no rompen el PDF", async () => {
    const webp = new Blob(["x"], { type: "image/webp" });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce({ ok: true, blob: async () => webp }).mockResolvedValueOnce({ ok: false }).mockRejectedValueOnce(new Error("red")));
    try {
      for (let i = 0; i < 3; i++) {
        await generarFacturaPdf(pagoBase, undefined, undefined, { ...sinLogo, logo_url: "https://cdn.test/logo.webp" });
      }
    } finally {
      vi.unstubAllGlobals();
    }
    expect(pdf.imagenes).toHaveLength(0);
    expect(pdf.guardados).toHaveLength(3);
  });
});
