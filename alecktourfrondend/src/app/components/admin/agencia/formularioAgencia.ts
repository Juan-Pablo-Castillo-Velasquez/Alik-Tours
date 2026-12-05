// Estado y validación del formulario "Mi agencia". Mismas reglas que el
// backend (app/schemas/sitio_schema.py: SitioBase); el servidor vuelve a validar.
import type { Sitio, SitioFormData } from "../../../services/sitio.service";
import { esUrlSegura, tieneHtml } from "../../../utils/contenidoSeguro";
import { calcularDv, limpiarNit } from "../../../utils/nit";
import { esMapaValido } from "../../sitio/insercionesSeguras";
import { HEX, type SeccionMiAgencia } from "../../../utils/marcaAgencia";

export type Clave = keyof SitioFormData;

export const CLAVES: Clave[] = [
  "nombre_comercial", "eslogan", "descripcion", "logo_url", "logo_oscuro_url", "favicon_url",
  "color_primario", "color_secundario", "tipografia", "esquinas",
  "telefono", "whatsapp", "email_contacto", "direccion", "ciudad", "horario", "mapa_url",
  "razon_social", "nit", "rnt", "representante_legal",
  "instagram_url", "facebook_url", "tiktok_url", "youtube_url",
];

export const SECCION_DE: Record<Clave, SeccionMiAgencia> = {
  nombre_comercial: "marca", eslogan: "marca", descripcion: "marca", logo_url: "marca", logo_oscuro_url: "marca", favicon_url: "marca",
  color_primario: "estilo", color_secundario: "estilo", tipografia: "estilo", esquinas: "estilo",
  telefono: "contacto", whatsapp: "contacto", email_contacto: "contacto", direccion: "contacto", ciudad: "contacto", horario: "contacto", mapa_url: "contacto",
  razon_social: "legal", nit: "legal", rnt: "legal", representante_legal: "legal",
  instagram_url: "redes", facebook_url: "redes", tiktok_url: "redes", youtube_url: "redes",
};

export const MAXIMOS: Partial<Record<Clave, number>> = {
  nombre_comercial: 80, eslogan: 120, descripcion: 300, direccion: 200, ciudad: 80, horario: 200,
  razon_social: 150, representante_legal: 120, email_contacto: 150, telefono: 30, whatsapp: 30, rnt: 10,
};

export const REDES = [
  { clave: "instagram_url", nombre: "Instagram", ejemplo: "https://instagram.com/tu_agencia", dominio: /^https:\/\/(www\.)?instagram\.com(\/\S*)?$/i },
  { clave: "facebook_url", nombre: "Facebook", ejemplo: "https://facebook.com/tu_agencia", dominio: /^https:\/\/(www\.|m\.|web\.)?(facebook\.com|fb\.com)(\/\S*)?$/i },
  { clave: "tiktok_url", nombre: "TikTok", ejemplo: "https://tiktok.com/@tu_agencia", dominio: /^https:\/\/(www\.)?tiktok\.com(\/\S*)?$/i },
  { clave: "youtube_url", nombre: "YouTube", ejemplo: "https://youtube.com/@tu_agencia", dominio: /^https:\/\/(www\.|m\.)?(youtube\.com|youtu\.be)(\/\S*)?$/i },
] as const;

export function aFormulario(s: Sitio): SitioFormData {
  return Object.fromEntries(CLAVES.map((k) => [k, (s[k] as string | null | undefined) ?? ""])) as SitioFormData;
}

export function hayCambios(a: SitioFormData, b: SitioFormData): boolean {
  return CLAVES.some((k) => (a[k] ?? "").trim() !== (b[k] ?? "").trim());
}

/** Separa "900.123.456-8" en número y dígito de verificación. */
export function partesNit(nit: string): { numero: string; dv: string } {
  const i = nit.lastIndexOf("-");
  return i === -1 ? { numero: nit, dv: "" } : { numero: nit.slice(0, i), dv: nit.slice(i + 1) };
}

/** Mensaje de error de un campo, o "" si está bien. */
export function errorCampo(clave: Clave, valor: string): string {
  const v = (valor ?? "").trim();
  const max = MAXIMOS[clave];
  if (clave === "nombre_comercial" && v.length < 2) return "Escribe el nombre de la agencia (mínimo 2 caracteres).";
  if (!v) return "";
  if (max && v.length > max) return `Máximo ${max} caracteres.`;
  if (clave === "color_primario" || clave === "color_secundario") return HEX.test(v) ? "" : "Usa un color en formato #RRGGBB.";
  if (clave === "email_contacto") return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? "" : "Escribe un correo válido, p. ej. hola@miagencia.com.";
  if (clave === "telefono" || clave === "whatsapp") return /^\+?[\d\s\-().]{7,20}$/.test(v) ? "" : "Usa solo números, espacios, + y guiones (7 a 20).";
  if (clave === "rnt") return /^\d{3,10}$/.test(v) ? "" : "El RNT tiene solo números (3 a 10).";
  if (clave === "mapa_url") return esMapaValido(v) ? "" : "Pega el enlace «Insertar un mapa» de Google Maps (https://www.google.com/maps/embed?pb=…) u OpenStreetMap.";
  if (clave === "nit") {
    if (!/^[\d.\-\s]{5,20}$/.test(v)) return "El NIT lleva solo números, puntos y un guion.";
    const { numero, dv } = partesNit(v);
    if (dv) {
      const esperado = calcularDv(numero);
      if (!/^\d$/.test(dv.trim())) return "El dígito de verificación es un solo número.";
      if (esperado !== null && esperado !== Number(dv)) return `El dígito de verificación no corresponde: para ${limpiarNit(numero)} es ${esperado}.`;
    }
    return "";
  }
  const red = REDES.find((r) => r.clave === clave);
  if (red) return red.dominio.test(v) ? "" : `Usa un enlace https de ${red.nombre}, p. ej. ${red.ejemplo}.`;
  if (clave.endsWith("_url")) return esUrlSegura(v) ? "" : "Usa una dirección https://… o una ruta que empiece por /.";
  if (tieneHtml(v)) return "No se permite HTML: escribe solo texto.";
  return "";
}

export function validarFormulario(form: SitioFormData): Partial<Record<Clave, string>> {
  const errores: Partial<Record<Clave, string>> = {};
  for (const k of CLAVES) {
    const e = errorCampo(k, form[k] ?? "");
    if (e) errores[k] = e;
  }
  return errores;
}

/** "https://x.aliktours.com/" → "x.aliktours.com". */
export function dominioMostrado(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}
