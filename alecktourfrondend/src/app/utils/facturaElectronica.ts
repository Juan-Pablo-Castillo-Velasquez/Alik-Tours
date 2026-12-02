import type { DocumentoDetalle, EstadoDocumento, TipoDocumento } from "../services/facturacion.service";

// Representación gráfica de la factura electrónica (y de sus notas) en el
// navegador. Reglas que no se negocian:
// - Un documento de prueba (proveedor simulado o ambiente de pruebas) lleva
//   SIEMPRE la marca "Documento de prueba — sin validez ante la DIAN".
// - Nunca se muestra un CUFE/CUDE que no venga de un proveedor real, y el
//   enlace de verificación (QR) solo aparece si hay CUFE real.
// jsPDF se carga bajo demanda (import dinámico): no pesa en el bundle de
// quien nunca descarga una factura.

export const LEYENDA_PRUEBA = "Documento de prueba — sin validez ante la DIAN";

type MarcaDoc = Pick<DocumentoDetalle, "es_prueba" | "cufe">;

/** Leyenda de prueba si el documento no es válido ante la DIAN; null si lo es. */
export function marcaDeAgua(doc: MarcaDoc): string | null {
  return doc.es_prueba || !doc.cufe ? LEYENDA_PRUEBA : null;
}

/** El QR/enlace de verificación solo con un CUFE real y la URL del proveedor. */
export function mostrarQr(doc: MarcaDoc & Pick<DocumentoDetalle, "qr_url">): boolean {
  return marcaDeAgua(doc) === null && Boolean(doc.qr_url);
}

export const TITULO_DOCUMENTO: Record<TipoDocumento, string> = {
  factura: "Factura electrónica de venta",
  nota_credito: "Nota crédito de la factura electrónica de venta",
  nota_debito: "Nota débito de la factura electrónica de venta",
};

export const TIPO_CORTO: Record<TipoDocumento, string> = {
  factura: "Factura",
  nota_credito: "Nota crédito",
  nota_debito: "Nota débito",
};

export const ETIQUETA_ESTADO: Record<EstadoDocumento, string> = {
  borrador: "Pendiente",
  emitida: "Emitida",
  aceptada: "Aceptada",
  rechazada: "Rechazada",
  anulada: "Anulada",
};

export function pesos(valor: number | null | undefined): string {
  return `$${Math.round(Number(valor ?? 0)).toLocaleString("es-CO")}`;
}

export function fechaHora(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("es-CO", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

const REGIMEN: Record<string, string> = {
  responsable_iva: "Responsable de IVA",
  no_responsable_iva: "No responsable de IVA",
};

const INK: [number, number, number] = [30, 30, 30];
const MUTED: [number, number, number] = [110, 110, 110];
const ROJO: [number, number, number] = [176, 32, 32];

export function nombreArchivo(doc: Pick<DocumentoDetalle, "tipo" | "numero" | "id_factura" | "es_prueba" | "cufe">): string {
  const base = `${doc.tipo === "factura" ? "factura" : doc.tipo.replace("_", "-")}-${doc.numero ?? doc.id_factura}`;
  return marcaDeAgua(doc) ? `${base}-PRUEBA.pdf` : `${base}.pdf`;
}

export async function generarFacturaElectronicaPdf(doc: DocumentoDetalle): Promise<void> {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF();
  const x = 15;
  const derecha = 195;
  const marca = marcaDeAgua(doc);
  let y = 18;

  const pintarMarca = () => {
    if (!marca) return;
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(30);
    pdf.setTextColor(235, 205, 205);
    pdf.text("DOCUMENTO DE PRUEBA", 40, 200, { angle: 35 });
    pdf.setFontSize(14);
    pdf.text("SIN VALIDEZ ANTE LA DIAN", 70, 215, { angle: 35 });
  };
  const saltoSiHaceFalta = (alto: number) => {
    if (y + alto > 270) {
      pdf.addPage();
      pintarMarca();
      y = 20;
    }
  };

  pintarMarca();

  // Emisor
  const e = doc.emisor ?? {};
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(13);
  pdf.setTextColor(...INK);
  pdf.text(e.razon_social || "Emisor sin configurar", x, y);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8.5);
  pdf.setTextColor(...MUTED);
  const lineasEmisor = [
    e.nit ? `NIT ${e.nit}-${e.dv ?? ""}` : null,
    e.regimen_iva ? REGIMEN[e.regimen_iva] ?? e.regimen_iva : null,
    e.responsabilidades_fiscales?.length ? `Responsabilidades: ${e.responsabilidades_fiscales.join(", ")}` : null,
    [e.direccion, e.municipio, e.departamento].filter(Boolean).join(", ") || null,
    [e.telefono, e.correo].filter(Boolean).join(" · ") || null,
  ].filter((l): l is string => Boolean(l));
  lineasEmisor.forEach((linea) => {
    y += 4.5;
    pdf.text(linea, x, y);
  });

  // Título y número
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(11);
  pdf.setTextColor(...INK);
  pdf.text(TITULO_DOCUMENTO[doc.tipo], derecha, 18, { align: "right", maxWidth: 85 });
  pdf.setFontSize(14);
  pdf.text(`No. ${doc.numero ?? "sin número"}`, derecha, 30, { align: "right" });
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8.5);
  pdf.setTextColor(...MUTED);
  pdf.text(`Expedición: ${fechaHora(doc.fecha_emision)}`, derecha, 35, { align: "right" });

  y = Math.max(y, 38) + 6;
  if (marca) {
    pdf.setFillColor(253, 236, 236);
    pdf.rect(x, y - 4.5, derecha - x, 8, "F");
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(10);
    pdf.setTextColor(...ROJO);
    pdf.text(marca, x + 3, y + 1);
    y += 9;
  }

  // Resolución / referencia
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8);
  pdf.setTextColor(...MUTED);
  if (doc.tipo === "factura" && doc.resolucion) {
    const r = doc.resolucion;
    pdf.text(
      `Autorización de numeración DIAN No. ${r.numero} del ${r.fecha} · Prefijo ${r.prefijo || "—"} · Rango ${r.rango_desde} a ${r.rango_hasta} · Vigencia ${r.vigencia_desde} a ${r.vigencia_hasta}`,
      x,
      y,
      { maxWidth: derecha - x },
    );
    y += 8;
  }
  if (doc.tipo !== "factura") {
    pdf.text(`Factura que corrige: ${doc.numero_origen ?? "—"} · Motivo: ${doc.motivo_nota ?? "—"}`, x, y, {
      maxWidth: derecha - x,
    });
    y += 8;
  }

  // Adquirente
  const a = doc.adquirente ?? {};
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(10);
  pdf.setTextColor(...INK);
  pdf.text("Adquirente", x, y);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9);
  const lineasAdq = [
    a.nombre ?? "—",
    `${a.tipo_documento ?? "Documento"} ${a.numero_documento ?? "—"}${a.dv ? `-${a.dv}` : ""}`,
    [a.direccion, a.ciudad, a.departamento, a.pais].filter(Boolean).join(", ") || null,
    a.correo ?? null,
  ].filter((l): l is string => Boolean(l));
  lineasAdq.forEach((linea) => {
    y += 5;
    pdf.text(linea, x, y);
  });
  y += 9;

  // Líneas
  pdf.setFillColor(242, 242, 242);
  pdf.rect(x, y - 5, derecha - x, 7, "F");
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(8);
  pdf.setTextColor(70, 70, 70);
  pdf.text("Descripción", x + 2, y);
  pdf.text("Cant.", 112, y, { align: "right" });
  pdf.text("Base", 138, y, { align: "right" });
  pdf.text("IVA %", 152, y, { align: "right" });
  pdf.text("IVA", 170, y, { align: "right" });
  pdf.text("Total", derecha - 2, y, { align: "right" });
  y += 7;
  pdf.setFont("helvetica", "normal");
  pdf.setTextColor(...INK);
  (doc.lineas ?? []).forEach((li) => {
    saltoSiHaceFalta(12);
    const descripcion = li.para_terceros ? `${li.descripcion} (no es ingreso de la agencia)` : li.descripcion;
    pdf.text(descripcion, x + 2, y, { maxWidth: 82 });
    pdf.text(String(li.cantidad), 112, y, { align: "right" });
    pdf.text(pesos(li.base), 138, y, { align: "right" });
    pdf.text(`${li.porcentaje_iva}%`, 152, y, { align: "right" });
    pdf.text(pesos(li.valor_iva), 170, y, { align: "right" });
    pdf.text(pesos(li.total), derecha - 2, y, { align: "right" });
    y += 11;
  });

  // Totales
  saltoSiHaceFalta(40);
  pdf.setDrawColor(210, 210, 210);
  pdf.line(x, y - 4, derecha, y - 4);
  const filas: [string, string][] = [
    ["Subtotal (base gravable)", pesos(doc.subtotal)],
    ["IVA", pesos(doc.iva)],
  ];
  if (doc.valor_terceros) filas.push(["Recaudo para terceros", pesos(doc.valor_terceros)]);
  pdf.setFontSize(9);
  filas.forEach(([etiqueta, valor]) => {
    pdf.text(etiqueta, 130, y);
    pdf.text(valor, derecha - 2, y, { align: "right" });
    y += 5;
  });
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(11);
  pdf.text("Total", 130, y + 1);
  pdf.text(`${pesos(doc.total)} COP`, derecha - 2, y + 1, { align: "right" });
  y += 9;

  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8.5);
  pdf.setTextColor(...MUTED);
  pdf.text(
    `Forma de pago: ${doc.forma_pago === "credito" ? "Crédito" : "Contado"} · Medio de pago: ${doc.medio_pago ?? "—"}`,
    x,
    y,
  );
  y += 6;

  // CUFE/CUDE y verificación
  const codigo = doc.tipo === "factura" ? "CUFE" : "CUDE";
  if (marca) {
    pdf.text(`${codigo}: no aplica — documento de prueba sin validación de la DIAN.`, x, y, { maxWidth: derecha - x });
  } else {
    pdf.text(`${codigo}: ${doc.cufe}`, x, y, { maxWidth: derecha - x });
    if (mostrarQr(doc)) {
      y += 8;
      pdf.text(`Consulta en la DIAN: ${doc.qr_url}`, x, y, { maxWidth: derecha - x });
    }
  }

  pdf.setFontSize(7.5);
  pdf.text(
    marca
      ? `${marca}. Generado por el centro de facturación en modo simulado; no reemplaza la factura que expide un proveedor tecnológico habilitado.`
      : "Representación gráfica de la factura electrónica de venta.",
    x,
    285,
    { maxWidth: derecha - x },
  );

  pdf.save(nombreArchivo(doc));
}
