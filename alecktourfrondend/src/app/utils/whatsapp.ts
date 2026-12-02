import { BRAND } from "../config/brand";
import { obtenerSitio } from "../context/sitioIdentidad";

/**
 * Número listo para wa.me: solo dígitos y con indicativo de país.
 * Los celulares de clientes se guardan casi siempre sin indicativo
 * ("3001234567"); wa.me/3001234567 abre un chat inexistente, así que a un
 * celular colombiano de 10 dígitos (empieza por 3) se le antepone el 57.
 * Devuelve null si no hay un número utilizable.
 */
export function numeroWhatsApp(numero: string | null | undefined): string | null {
  const digitos = (numero ?? "").replace(/\D/g, "");
  if (digitos.length === 10 && digitos.startsWith("3")) return `57${digitos}`;
  if (digitos.length < 10) return null;
  return digitos;
}

/** Enlace a un chat de WhatsApp, con mensaje inicial opcional. */
export function enlaceWhatsApp(numero: string | null | undefined, mensaje?: string): string | null {
  const n = numeroWhatsApp(numero);
  if (!n) return null;
  return mensaje ? `https://wa.me/${n}?text=${encodeURIComponent(mensaje)}` : `https://wa.me/${n}`;
}

/** Número de WhatsApp vigente de la agencia (módulo "Sitio web"); si el
 * admin lo dejó vacío se usa el teléfono, y si tampoco hay, el de siempre. */
export function whatsappAgencia(): string {
  const sitio = obtenerSitio();
  return sitio.whatsapp || sitio.telefono || BRAND.whatsapp;
}

/** Chat de WhatsApp con la agencia (número e identidad de SitioContext). */
export function enlaceWhatsAppAgencia(
  mensaje = `Hola ${obtenerSitio().nombre_comercial}, quiero información sobre un viaje.`,
): string {
  return (enlaceWhatsApp(whatsappAgencia(), mensaje) ?? enlaceWhatsApp(BRAND.whatsapp, mensaje)) as string;
}
