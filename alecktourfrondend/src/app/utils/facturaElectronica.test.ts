// Unidad: representación gráfica de la factura electrónica y la marca de
// documento de prueba. jsPDF se reemplaza por un doble que anota los textos.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DocumentoDetalle } from "../services/facturacion.service";

const pdf = vi.hoisted(() => {
  const textos: string[] = [];
  const guardados: string[] = [];
  let paginas = 1;
  class DocFalso {
    text(t: string | string[]) {
      textos.push(Array.isArray(t) ? t.join(" ") : t);
    }
    save(nombre: string) {
      guardados.push(nombre);
    }
    addPage() {
      paginas += 1;
    }
    setFont() {}
    setFontSize() {}
    setTextColor() {}
    setDrawColor() {}
    setFillColor() {}
    line() {}
    rect() {}
  }
  return {
    textos,
    guardados,
    DocFalso,
    paginas: () => paginas,
    reiniciar: () => {
      paginas = 1;
    },
  };
});

vi.mock("jspdf", () => ({ jsPDF: pdf.DocFalso }));

import {
  ETIQUETA_ESTADO,
  LEYENDA_PRUEBA,
  fechaHora,
  generarFacturaElectronicaPdf,
  marcaDeAgua,
  mostrarQr,
  nombreArchivo,
  pesos,
} from "./facturaElectronica";

const base: DocumentoDetalle = {
  id_factura: 3,
  tipo: "factura",
  numero: "SETT12",
  prefijo: "SETT",
  consecutivo: 12,
  estado: "emitida",
  es_prueba: true,
  leyenda: LEYENDA_PRUEBA,
  cufe: null,
  fecha_emision: "2026-12-01T10:00:00",
  fecha_creacion: "2026-12-01T10:00:00",
  adquirente_nombre: "Ana Pérez",
  adquirente_documento: "1012345678",
  subtotal: 100000,
  iva: 19000,
  valor_terceros: 0,
  total: 119000,
  id_reserva: 7,
  id_pago: 9,
  id_cliente: 1,
  id_factura_origen: null,
  numero_origen: null,
  adquirente: {
    tipo_documento: "CC",
    numero_documento: "1012345678",
    nombre: "Ana Pérez",
    correo: "ana@correo.com",
    ciudad: "Medellín",
  },
  emisor: {
    razon_social: "Agencia S.A.S.",
    nit: "800197268",
    dv: "4",
    regimen_iva: "responsable_iva",
    responsabilidades_fiscales: ["O-13"],
    direccion: "Calle 1",
    municipio: "Bogotá",
    correo: "facturas@agencia.co",
  },
  resolucion: {
    numero: "18760000001",
    fecha: "2026-11-01",
    prefijo: "SETT",
    rango_desde: 1,
    rango_hasta: 5000,
    vigencia_desde: "2026-11-01",
    vigencia_hasta: "2027-11-01",
  },
  lineas: [
    {
      descripcion: "Hotel Caribe — reserva #7",
      cantidad: 1,
      valor_unitario: 100000,
      base: 100000,
      porcentaje_iva: 19,
      valor_iva: 19000,
      total: 119000,
    },
  ],
  forma_pago: "contado",
  medio_pago: "Tarjeta",
  motivo_nota: null,
  ambiente: "pruebas",
  qr_url: null,
  referencia_proveedor: "SIM-ABC",
  xml_url: null,
  pdf_url: null,
};

describe("marca de documento de prueba", () => {
  it("un documento simulado siempre lleva la leyenda y nunca QR", () => {
    expect(marcaDeAgua(base)).toBe(LEYENDA_PRUEBA);
    expect(mostrarQr({ ...base, qr_url: "https://dian.example/qr" })).toBe(false);
  });

  it("aunque traiga un CUFE, si es de prueba se marca y no muestra QR", () => {
    const doc = { ...base, cufe: "abc123", qr_url: "https://dian.example/qr" };
    expect(marcaDeAgua(doc)).toBe(LEYENDA_PRUEBA);
    expect(mostrarQr(doc)).toBe(false);
  });

  it("sin CUFE real se marca como prueba aunque no diga es_prueba", () => {
    expect(marcaDeAgua({ es_prueba: false, cufe: null })).toBe(LEYENDA_PRUEBA);
  });

  it("solo un documento real con CUFE y URL muestra el QR", () => {
    const real = { ...base, es_prueba: false, cufe: "cufe-real", qr_url: "https://dian.example/qr" };
    expect(marcaDeAgua(real)).toBeNull();
    expect(mostrarQr(real)).toBe(true);
    expect(mostrarQr({ ...real, qr_url: null })).toBe(false);
  });

  it("el nombre del archivo avisa cuando es de prueba", () => {
    expect(nombreArchivo(base)).toBe("factura-SETT12-PRUEBA.pdf");
    expect(nombreArchivo({ ...base, es_prueba: false, cufe: "x" })).toBe("factura-SETT12.pdf");
    expect(nombreArchivo({ ...base, tipo: "nota_credito", numero: null })).toBe("nota-credito-3-PRUEBA.pdf");
  });
});

describe("formatos", () => {
  it("pesos enteros con separador colombiano", () => {
    expect(pesos(1250000.4)).toBe("$1.250.000");
    expect(pesos(null)).toBe("$0");
  });

  it("fecha vacía o inválida como guion", () => {
    expect(fechaHora(null)).toBe("—");
    expect(fechaHora("no-es-fecha")).toBe("—");
    expect(fechaHora("2026-12-01T10:00:00")).not.toBe("—");
  });

  it("estados con nombre para personas", () => {
    expect(ETIQUETA_ESTADO.borrador).toBe("Pendiente");
  });
});

describe("generarFacturaElectronicaPdf", () => {
  beforeEach(() => {
    pdf.textos.length = 0;
    pdf.guardados.length = 0;
    pdf.reiniciar();
  });

  it("factura simulada: marca de agua, leyenda, sin CUFE y datos obligatorios", async () => {
    await generarFacturaElectronicaPdf(base);
    const todo = pdf.textos.join("\n");
    expect(pdf.textos).toContain("DOCUMENTO DE PRUEBA");
    expect(pdf.textos).toContain(LEYENDA_PRUEBA);
    expect(todo).toContain("Factura electrónica de venta");
    expect(todo).toContain("No. SETT12");
    expect(todo).toContain("NIT 800197268-4");
    expect(todo).toContain("Autorización de numeración DIAN No. 18760000001");
    expect(todo).toContain("CC 1012345678");
    expect(todo).toContain("$119.000 COP");
    expect(todo).toContain("CUFE: no aplica");
    expect(todo).not.toContain("Consulta en la DIAN");
    expect(pdf.guardados).toEqual(["factura-SETT12-PRUEBA.pdf"]);
  });

  it("documento real: CUFE y enlace de verificación, sin marca", async () => {
    await generarFacturaElectronicaPdf({
      ...base,
      es_prueba: false,
      cufe: "cufe-real-123",
      qr_url: "https://dian.example/qr",
    });
    const todo = pdf.textos.join("\n");
    expect(pdf.textos).not.toContain("DOCUMENTO DE PRUEBA");
    expect(todo).toContain("CUFE: cufe-real-123");
    expect(todo).toContain("Consulta en la DIAN: https://dian.example/qr");
  });

  it("nota crédito: referencia la factura, usa CUDE y separa terceros", async () => {
    const lineas = Array.from({ length: 25 }, (_, i) => ({
      ...base.lineas[0],
      descripcion: `Línea ${i}`,
      para_terceros: i === 0,
    }));
    await generarFacturaElectronicaPdf({
      ...base,
      tipo: "nota_credito",
      numero: "NC1",
      numero_origen: "SETT12",
      motivo_nota: "Reembolso",
      valor_terceros: 50000,
      resolucion: null,
      emisor: {},
      adquirente: {},
      forma_pago: "credito",
      lineas,
    });
    const todo = pdf.textos.join("\n");
    expect(todo).toContain("Nota crédito de la factura electrónica de venta");
    expect(todo).toContain("Factura que corrige: SETT12 · Motivo: Reembolso");
    expect(todo).toContain("CUDE: no aplica");
    expect(todo).toContain("Recaudo para terceros");
    expect(todo).toContain("(no es ingreso de la agencia)");
    expect(todo).toContain("Emisor sin configurar");
    expect(todo).toContain("Forma de pago: Crédito");
    expect(pdf.paginas()).toBeGreaterThan(1);
  });
});
