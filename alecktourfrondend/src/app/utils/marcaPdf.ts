import { datoOPendiente, resolverUrlImagen } from "../context/sitioIdentidad";
import type { Sitio } from "../services/sitio.service";

// Identidad de la agencia para los PDFs que arma el navegador (comprobantes,
// términos): nombre, razón social, NIT, RNT y contacto salen de "Sitio web".
// Lo que falte se marca "[Pendiente: ...]"; nunca se inventa.

/** Líneas de identificación legal del emisor, para el encabezado. */
export function lineasEmisor(sitio: Sitio): string[] {
  const contacto = [sitio.telefono, sitio.email_contacto].filter((v) => v?.trim()).join(" · ");
  return [
    `${datoOPendiente(sitio.razon_social, "razón social")} · NIT ${datoOPendiente(sitio.nit, "NIT")}`,
    [`Agencia de viajes · RNT ${datoOPendiente(sitio.rnt, "RNT")}`, contacto].filter(Boolean).join(" · "),
  ];
}

export interface LogoPdf {
  dataUrl: string;
  formato: "PNG" | "JPEG";
}

/** Descarga el logo y lo deja listo para jsPDF.addImage (solo PNG o JPG;
 * WebP u otro formato, o cualquier error de red, devuelven null y el PDF
 * sale sin logo). */
export async function cargarLogoPdf(url: string | null | undefined, timeoutMs = 4000): Promise<LogoPdf | null> {
  if (!url || typeof fetch !== "function" || typeof FileReader === "undefined") return null;
  const control = new AbortController();
  const corte = setTimeout(() => control.abort(), timeoutMs);
  try {
    const res = await fetch(resolverUrlImagen(url), { signal: control.signal });
    if (!res.ok) return null;
    const blob = await res.blob();
    const formato = blob.type === "image/png" ? "PNG" : blob.type === "image/jpeg" ? "JPEG" : null;
    if (!formato) return null;
    const dataUrl = await new Promise<string>((ok, falla) => {
      const lector = new FileReader();
      lector.onload = () => ok(String(lector.result));
      lector.onerror = () => falla(lector.error);
      lector.readAsDataURL(blob);
    });
    return { dataUrl, formato };
  } catch {
    return null;
  } finally {
    clearTimeout(corte);
  }
}
