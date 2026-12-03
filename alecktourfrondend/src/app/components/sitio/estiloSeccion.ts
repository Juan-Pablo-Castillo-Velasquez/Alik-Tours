// Diseño por sección del constructor de sitio. Espejo de EstiloSeccion y
// VARIANTES en backend/app/schemas/sitio_schema.py (lista blanca: el backend
// rechaza cualquier otro valor). Aquí se traduce a clases; nunca CSS libre.
import type { CSSProperties } from "react";
import { esUrlSegura } from "../../utils/contenidoSeguro";
import { resolverUrlImagen } from "../../context/sitioIdentidad";

export type Fondo = "ninguno" | "claro" | "marca" | "oscuro" | "imagen";
export type Espaciado = "compacto" | "normal" | "amplio";
export type Ancho = "normal" | "ancho" | "completo";

export interface EstiloSeccion {
  fondo: Fondo;
  fondo_imagen_url: string;
  superposicion: "suave" | "media" | "fuerte";
  espaciado: Espaciado;
  ancho: Ancho;
  alineacion: "izquierda" | "centro";
  variante: string;
  animacion: "ninguna" | "suave";
  ocultar_movil: boolean;
  ocultar_escritorio: boolean;
}

export const ESTILO_POR_DEFECTO: EstiloSeccion = {
  fondo: "ninguno",
  fondo_imagen_url: "",
  superposicion: "media",
  espaciado: "normal",
  ancho: "normal",
  alineacion: "izquierda",
  variante: "",
  animacion: "ninguna",
  ocultar_movil: false,
  ocultar_escritorio: false,
};

export interface OpcionVariante {
  valor: string;
  etiqueta: string;
}

/** Variantes por tipo ("" = la de siempre, primera de la lista). */
export const VARIANTES: Record<string, OpcionVariante[]> = {
  hero: [
    { valor: "dividido", etiqueta: "Texto e imagen lado a lado" },
    { valor: "fondo", etiqueta: "Imagen de fondo a todo lo ancho" },
  ],
  tarjetas: [
    { valor: "3", etiqueta: "3 columnas" },
    { valor: "2", etiqueta: "2 columnas" },
    { valor: "4", etiqueta: "4 columnas" },
  ],
  destacados: [
    { valor: "3", etiqueta: "3 columnas" },
    { valor: "2", etiqueta: "2 columnas" },
    { valor: "4", etiqueta: "4 columnas" },
  ],
  galeria: [
    { valor: "cuadricula", etiqueta: "Cuadrícula pareja" },
    { valor: "mosaico", etiqueta: "Mosaico con una foto grande" },
  ],
  testimonios: [
    { valor: "tarjetas", etiqueta: "Tarjetas" },
    { valor: "destacado", etiqueta: "Uno destacado a la vez" },
  ],
};

/** Bloques del inicio: traen su propio diseño, solo admiten esto. */
export const CLAVES_BLOQUES_INICIO: (keyof EstiloSeccion)[] = ["animacion", "ocultar_movil", "ocultar_escritorio"];

export function esBloqueInicio(tipo: string): boolean {
  return tipo.startsWith("inicio_");
}

/** Estilo completo (con valores por defecto) a partir de lo guardado. */
export function normalizarEstilo(estilo: unknown): EstiloSeccion {
  const e = (estilo && typeof estilo === "object" ? estilo : {}) as Partial<EstiloSeccion>;
  return { ...ESTILO_POR_DEFECTO, ...e };
}

/** Variante efectiva de una sección (la guardada o la primera del tipo). */
export function varianteDe(tipo: string, estilo: EstiloSeccion): string {
  const opciones = VARIANTES[tipo];
  if (!opciones) return "";
  return opciones.some((o) => o.valor === estilo.variante) ? estilo.variante : opciones[0].valor;
}

/** Errores del lado del cliente (el backend vuelve a validar). */
export function validarEstilo(estilo: EstiloSeccion): string | null {
  if (estilo.fondo === "imagen" && !estilo.fondo_imagen_url.trim()) return "Elige la imagen de fondo o cambia el tipo de fondo.";
  if (estilo.fondo === "imagen" && !esUrlSegura(estilo.fondo_imagen_url)) return "La imagen de fondo debe ser https://… o una ruta que empiece por /.";
  if (estilo.ocultar_movil && estilo.ocultar_escritorio) return "Si la ocultas en móvil y en escritorio no se verá nunca: usa «Ocultar sección».";
  return null;
}

const ESPACIADO: Record<Espaciado, string> = {
  compacto: "py-8 sm:py-10",
  normal: "py-12 sm:py-16",
  amplio: "py-20 sm:py-28",
};

const ANCHO: Record<Ancho, string> = {
  normal: "max-w-6xl",
  ancho: "max-w-7xl",
  completo: "max-w-none",
};

export interface ClasesSeccion {
  /** Envoltura a todo lo ancho: fondo, espaciado, visibilidad, animación. */
  exterior: string;
  /** Contenido: ancho máximo y márgenes laterales. */
  interior: string;
  /** Imagen de fondo (solo si es segura). */
  estiloExterior?: CSSProperties;
  centrado: boolean;
}

/** Clases de la envoltura de una sección según su diseño. */
export function clasesSeccion(tipo: string, estiloCrudo: unknown): ClasesSeccion {
  const e = normalizarEstilo(estiloCrudo);
  const visibilidad = [e.ocultar_movil ? "max-md:hidden" : "", e.ocultar_escritorio ? "md:hidden" : ""];
  const animacion = e.animacion === "suave" ? "sec-animar" : "";
  if (esBloqueInicio(tipo)) {
    // Los bloques del inicio se pintan tal cual (traen su propio espaciado).
    return { exterior: [...visibilidad, animacion].filter(Boolean).join(" "), interior: "", centrado: false };
  }
  let estiloExterior: CSSProperties | undefined;
  let fondo = e.fondo;
  if (fondo === "imagen") {
    const url = e.fondo_imagen_url.trim();
    if (url && esUrlSegura(url)) {
      // La URL ya pasó la lista blanca (sin comillas, espacios ni "\"): no
      // puede escaparse de url("...").
      estiloExterior = { backgroundImage: `url("${resolverUrlImagen(url)}")` };
    } else {
      fondo = "oscuro";
    }
  }
  const exterior = [
    fondo !== "ninguno" ? `sec-fondo-${fondo}` : "",
    fondo === "imagen" ? `sec-velo-${e.superposicion}` : "",
    ESPACIADO[e.espaciado] ?? ESPACIADO.normal,
    ...visibilidad,
    animacion,
  ];
  return {
    exterior: exterior.filter(Boolean).join(" "),
    interior: `sec-contenido mx-auto w-full px-4 sm:px-6 ${ANCHO[e.ancho] ?? ANCHO.normal}`,
    estiloExterior,
    centrado: e.alineacion === "centro",
  };
}
