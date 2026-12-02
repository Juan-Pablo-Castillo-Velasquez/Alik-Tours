// Unidad: PDF de términos y condiciones (botón "Descargar" en /terms).
// Autor (semana 7, cierre: completar el frontend al 75%): Fernando Gutiérrez.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { terminosSecciones, TERMINOS_VERSION } from "../content/terminos";
import { SITIO_POR_DEFECTO } from "../context/sitioIdentidad";

const TERMINOS_SECCIONES = terminosSecciones(SITIO_POR_DEFECTO);

const pdf = vi.hoisted(() => {
  const estado = { textos: [] as string[], paginas: 1, guardado: "" };
  class DocFalso {
    text(t: string | string[]) {
      estado.textos.push(Array.isArray(t) ? t.join(" ") : t);
    }
    // Simula el corte de jsPDF: ~90 caracteres por línea.
    splitTextToSize(t: string) {
      return t.match(/.{1,90}(\s|$)/g) ?? [t];
    }
    addPage() {
      estado.paginas += 1;
    }
    save(nombre: string) {
      estado.guardado = nombre;
    }
    setFont() {}
    setFontSize() {}
    setTextColor() {}
  }
  return { estado, DocFalso };
});

vi.mock("jspdf", () => ({ jsPDF: pdf.DocFalso }));

import { descargarTerminosPdf, slugArchivo } from "./descargarTerminosPdf";

describe("descargarTerminosPdf", () => {
  beforeEach(() => {
    pdf.estado.textos = [];
    pdf.estado.paginas = 1;
    pdf.estado.guardado = "";
  });

  it("encabeza con el nombre de la agencia, la versión y el RNT", async () => {
    await descargarTerminosPdf();

    expect(pdf.estado.textos[0]).toBe("Términos y condiciones — Alik Tours");
    expect(pdf.estado.textos[1]).toContain(`Versión ${TERMINOS_VERSION}`);
    expect(pdf.estado.textos[1]).toContain("RNT 224224");
  });

  it("incluye el título de cada sección, en orden", async () => {
    await descargarTerminosPdf();

    const titulos = pdf.estado.textos.filter((t) => TERMINOS_SECCIONES.some((s) => s.titulo === t));
    expect(titulos).toEqual(TERMINOS_SECCIONES.map((s) => s.titulo));
  });

  it("agrega páginas cuando el texto no cabe en una", async () => {
    await descargarTerminosPdf();

    expect(pdf.estado.paginas).toBeGreaterThan(1);
  });

  it("guarda el archivo con un nombre legible y la versión", async () => {
    await descargarTerminosPdf();

    expect(pdf.estado.guardado).toBe(`terminos-y-condiciones-alik-tours-${TERMINOS_VERSION}.pdf`);
  });

  it("usa la identidad del sitio y marca como pendiente lo que falta", async () => {
    await descargarTerminosPdf({ ...SITIO_POR_DEFECTO, nombre_comercial: "Agencia Demo Ñandú", rnt: null, nit: "900123456-7" });

    expect(pdf.estado.textos[0]).toBe("Términos y condiciones — Agencia Demo Ñandú");
    expect(pdf.estado.textos[1]).toContain("RNT [Pendiente: RNT]");
    const todo = pdf.estado.textos.join(" ");
    expect(todo).not.toContain("Alik Tours");
    expect(todo).toContain("NIT: 900123456-7");
    expect(todo).toContain("[Pendiente: razón social]");
    expect(pdf.estado.guardado).toBe(`terminos-y-condiciones-agencia-demo-nandu-${TERMINOS_VERSION}.pdf`);
  });

  it("slugArchivo nunca devuelve vacío", () => {
    expect(slugArchivo("¡¡!!")).toBe("agencia");
  });
});
