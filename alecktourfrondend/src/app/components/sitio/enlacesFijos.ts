// Enlaces fijos del sitio que el admin puede poner en el menú «Más» y en el
// pie. Espejo de ENLACES_FIJOS en backend/app/schemas/sitio_schema.py
// (clave -> ruta). La etiqueta por defecto sale del diccionario de idiomas.
export interface EnlaceFijo {
  clave: string;
  ruta: string;
  /** Clave del diccionario (i18n/es.ts) para la etiqueta por defecto. */
  i18n: string;
  etiqueta: string;
}

export const ENLACES_FIJOS: EnlaceFijo[] = [
  { clave: "inicio", ruta: "/", i18n: "footer.inicio", etiqueta: "Inicio" },
  { clave: "paquetes", ruta: "/packages", i18n: "nav.paquetes", etiqueta: "Paquetes" },
  { clave: "vuelos", ruta: "/vuelos", i18n: "nav.vuelos", etiqueta: "Vuelos" },
  { clave: "buscar", ruta: "/search", i18n: "footer.buscar", etiqueta: "Buscar destinos" },
  { clave: "comunidad", ruta: "/comunidad", i18n: "nav.comunidad", etiqueta: "Comunidad" },
  { clave: "contacto", ruta: "/contact", i18n: "nav.contacto", etiqueta: "Contáctanos" },
  { clave: "faq", ruta: "/faq", i18n: "nav.faq", etiqueta: "Preguntas frecuentes" },
  { clave: "como_reservar", ruta: "/como-reservar", i18n: "nav.comoReservar", etiqueta: "Cómo reservar" },
  { clave: "corporativos", ruta: "/corporate", i18n: "footer.corporativos", etiqueta: "Viajes corporativos" },
  { clave: "beneficios", ruta: "/benefits", i18n: "nav.beneficios", etiqueta: "Beneficios" },
  { clave: "info_viaje", ruta: "/travel-info", i18n: "nav.infoViaje", etiqueta: "Info de viaje" },
  { clave: "pqr", ruta: "/pqr", i18n: "footer.pqrLargo", etiqueta: "Peticiones, quejas y reclamos" },
];

const POR_CLAVE = new Map(ENLACES_FIJOS.map((e) => [e.clave, e]));

export function enlaceFijo(clave: string | null | undefined): EnlaceFijo | undefined {
  return clave ? POR_CLAVE.get(clave) : undefined;
}

/** Etiqueta de un enlace del menú público: la del admin o la traducida. */
export function etiquetaEnlace(
  enlace: { etiqueta: string; clave: string | null },
  t: (clave: string) => string,
): string {
  if (enlace.etiqueta.trim()) return enlace.etiqueta;
  const fijo = enlaceFijo(enlace.clave);
  return fijo ? t(fijo.i18n) : "";
}
