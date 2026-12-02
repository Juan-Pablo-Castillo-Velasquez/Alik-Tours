import type { Sitio } from "../services/sitio.service";

/**
 * Datos estructurados (schema.org en JSON-LD) y reglas de indexación.
 *
 * Todo lo de la agencia sale de /api/sitio (useSitio): nombre comercial,
 * logo, teléfono, redes, RNT y NIT. Nada de marca fija aquí, porque el
 * mismo frontend sirve a varias agencias.
 *
 * La URL base es VITE_SITE_URL si se define en el build; si no, el dominio
 * por el que entró la persona (window.location.origin), que es lo correcto
 * cuando cada agencia tiene su propio dominio.
 */

type Json = Record<string, unknown>;

export function origenSitio(): string {
  const env = (import.meta.env.VITE_SITE_URL as string | undefined)?.trim();
  if (env) return env.replace(/\/+$/, "");
  return typeof window !== "undefined" ? window.location.origin : "";
}

/** Ruta relativa ("/hotel/3") o archivo subido ("/uploads/x.jpg") a URL absoluta. */
export function urlAbsoluta(ruta: string | null | undefined, origen = origenSitio()): string | undefined {
  if (!ruta) return undefined;
  if (/^https?:\/\//i.test(ruta)) return ruta;
  return `${origen}${ruta.startsWith("/") ? "" : "/"}${ruta}`;
}

/** Quita null, undefined, "" y listas u objetos vacíos (Google marca los campos vacíos). */
export function limpiar<T>(valor: T): T {
  if (Array.isArray(valor)) {
    return valor.map(limpiar).filter((v) => !vacio(v)) as T;
  }
  if (valor && typeof valor === "object") {
    const salida: Json = {};
    for (const [k, v] of Object.entries(valor as Json)) {
      const limpio = limpiar(v);
      if (!vacio(limpio)) salida[k] = limpio;
    }
    return salida as T;
  }
  return valor;
}

function vacio(v: unknown): boolean {
  if (v === null || v === undefined) return true;
  if (typeof v === "string") return v.trim() === "";
  if (Array.isArray(v)) return v.length === 0;
  if (typeof v === "object") return Object.keys(v as Json).length === 0;
  return false;
}

const idAgencia = (origen: string) => `${origen}/#agencia`;

/** Agencia de viajes (inicio). */
export function esquemaAgencia(sitio: Sitio, origen = origenSitio()): Json {
  const identificadores = [
    sitio.rnt && { "@type": "PropertyValue", propertyID: "RNT", value: sitio.rnt },
    sitio.nit && { "@type": "PropertyValue", propertyID: "NIT", value: sitio.nit },
  ].filter(Boolean);
  const telefono = sitio.telefono || sitio.whatsapp;
  return limpiar({
    "@context": "https://schema.org",
    "@type": "TravelAgency",
    "@id": idAgencia(origen),
    name: sitio.nombre_comercial,
    legalName: sitio.razon_social,
    slogan: sitio.eslogan,
    url: `${origen}/`,
    logo: urlAbsoluta(sitio.logo_url, origen),
    image: urlAbsoluta(sitio.logo_url, origen),
    email: sitio.email_contacto,
    telephone: telefono,
    identifier: identificadores,
    address: sitio.direccion || sitio.ciudad ? {
      "@type": "PostalAddress",
      streetAddress: sitio.direccion,
      addressLocality: sitio.ciudad,
      addressCountry: "CO",
    } : undefined,
    contactPoint: telefono ? {
      "@type": "ContactPoint",
      telephone: telefono,
      email: sitio.email_contacto,
      contactType: "customer service",
      availableLanguage: ["es"],
    } : undefined,
    sameAs: [sitio.instagram_url, sitio.facebook_url, sitio.tiktok_url, sitio.youtube_url],
  });
}

/** El sitio web (inicio): habilita el nombre del sitio en Google. */
export function esquemaSitioWeb(sitio: Sitio, origen = origenSitio()): Json {
  return limpiar({
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${origen}/#sitio`,
    name: sitio.nombre_comercial,
    url: `${origen}/`,
    inLanguage: "es-CO",
    publisher: { "@id": idAgencia(origen) },
  });
}

/** Proveedor en las fichas: referencia a la agencia con su nombre. */
function proveedor(sitio: Sitio, origen: string): Json {
  return { "@type": "TravelAgency", "@id": idAgencia(origen), name: sitio.nombre_comercial, url: `${origen}/` };
}

export interface Miga {
  nombre: string;
  ruta: string;
}

/** Migas de pan: Inicio > Paquetes > Nombre del paquete. */
export function esquemaMigas(migas: Miga[], origen = origenSitio()): Json {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: migas.map((m, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: m.nombre,
      item: urlAbsoluta(m.ruta, origen),
    })),
  };
}

export interface DatosPaqueteSeo {
  id_paquete: number;
  nombre_paquete: string;
  descripcion?: string | null;
  precio_base: number;
  activo: boolean;
  duracion_dias?: number | null;
  vigencia_desde?: string | null;
  vigencia_hasta?: string | null;
  destinos?: string[];
  imagenes?: string[];
}

/** Paquete turístico: TouristTrip con su oferta (precio base en COP). */
export function esquemaPaquete(pkg: DatosPaqueteSeo, sitio: Sitio, origen = origenSitio()): Json {
  const url = `${origen}/package/${pkg.id_paquete}`;
  return limpiar({
    "@context": "https://schema.org",
    "@type": "TouristTrip",
    "@id": `${url}#viaje`,
    name: pkg.nombre_paquete,
    description: pkg.descripcion,
    url,
    image: (pkg.imagenes ?? []).map((i) => urlAbsoluta(i, origen)),
    itinerary: pkg.destinos?.length
      ? {
          "@type": "ItemList",
          itemListElement: pkg.destinos.map((d, i) => ({ "@type": "ListItem", position: i + 1, item: { "@type": "Place", name: d } })),
        }
      : undefined,
    provider: proveedor(sitio, origen),
    offers: pkg.precio_base > 0 ? {
      "@type": "Offer",
      price: pkg.precio_base,
      priceCurrency: "COP",
      availability: pkg.activo ? "https://schema.org/InStock" : "https://schema.org/Discontinued",
      url,
      validFrom: pkg.vigencia_desde,
      priceValidUntil: pkg.vigencia_hasta,
      seller: { "@id": idAgencia(origen) },
    } : undefined,
  });
}

export interface DatosHotelSeo {
  id_hotel: number;
  nombre_hotel: string;
  descripcion?: string | null;
  ciudad?: string | null;
  pais?: string | null;
  departamento?: string | null;
  direccion?: string | null;
  codigo_postal?: string | null;
  telefono?: string | null;
  imagenes?: string[];
  latitud?: number | null;
  longitud?: number | null;
  hora_checkin?: string | null;
  hora_checkout?: string | null;
  /** Precio por noche más bajo de las habitaciones publicadas (si hay). */
  precioDesde?: number | null;
}

/** Ficha de hotel. Sin calificación agregada: solo si hay reseñas reales (no se inventa). */
export function esquemaHotel(hotel: DatosHotelSeo, origen = origenSitio()): Json {
  const url = `${origen}/hotel/${hotel.id_hotel}`;
  return limpiar({
    "@context": "https://schema.org",
    "@type": "Hotel",
    "@id": `${url}#hotel`,
    name: hotel.nombre_hotel,
    description: hotel.descripcion,
    url,
    image: (hotel.imagenes ?? []).map((i) => urlAbsoluta(i, origen)),
    telephone: hotel.telefono,
    address: {
      "@type": "PostalAddress",
      streetAddress: hotel.direccion,
      addressLocality: hotel.ciudad,
      addressRegion: hotel.departamento,
      postalCode: hotel.codigo_postal,
      addressCountry: hotel.pais,
    },
    geo:
      hotel.latitud != null && hotel.longitud != null
        ? { "@type": "GeoCoordinates", latitude: hotel.latitud, longitude: hotel.longitud }
        : undefined,
    checkinTime: hotel.hora_checkin,
    checkoutTime: hotel.hora_checkout,
    priceRange: hotel.precioDesde ? `Desde $${Math.round(hotel.precioDesde).toLocaleString("es-CO")} COP por noche` : undefined,
  });
}

/** Agrega calificación solo cuando hay reseñas reales publicadas. */
export function conCalificacion(esquema: Json, promedio: number | null | undefined, total: number): Json {
  if (!promedio || total <= 0) return esquema;
  return {
    ...esquema,
    aggregateRating: { "@type": "AggregateRating", ratingValue: Number(promedio.toFixed(1)), reviewCount: total, bestRating: 5, worstRating: 1 },
  };
}

/**
 * Rutas que no deben indexarse: cuenta, reserva, pago y panel. Es la misma
 * lista que va a robots.txt (scripts/generar-sitemap.mjs la repite).
 */
export const RUTAS_PRIVADAS = [
  "/admin",
  "/profile",
  "/preferences",
  "/checkout/",
  "/confirmation",
  "/pagar/",
  "/pago/",
  "/personalize/",
  "/reset-password",
  "/verify",
  "/login",
  "/register",
];

export function esRutaPrivada(ruta: string): boolean {
  if (/^\/(package|vuelos)\/[^/]+\/reservar\/?$/.test(ruta)) return true;
  return RUTAS_PRIVADAS.some((p) => (p.endsWith("/") ? ruta.startsWith(p) : ruta === p || ruta.startsWith(`${p}/`)));
}

/** Texto plano de una línea, cortado en una palabra (para meta description). */
export function recortar(texto: string | null | undefined, max: number): string | undefined {
  const limpio = (texto ?? "").replace(/\s+/g, " ").trim();
  if (!limpio) return undefined;
  if (limpio.length <= max) return limpio;
  const corte = limpio.slice(0, max - 1);
  const espacio = corte.lastIndexOf(" ");
  return `${(espacio > max * 0.6 ? corte.slice(0, espacio) : corte).replace(/[.,;:\s]+$/, "")}…`;
}
