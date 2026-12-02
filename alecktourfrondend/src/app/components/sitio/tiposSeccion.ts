// Catálogo de tipos de sección del constructor de sitio. Espejo de
// TIPOS_SECCION en backend/app/schemas/sitio_schema.py (mismos nombres de
// campo y mismos límites): el editor del panel genera sus formularios a
// partir de `campos`, así un tipo nuevo solo se declara aquí y en el backend.
import { esUrlSegura, tieneHtml } from "../../utils/contenidoSeguro";

export type Campo =
  | { tipo: "texto"; nombre: string; etiqueta: string; max: number; ayuda?: string; obligatorio?: boolean }
  | { tipo: "area"; nombre: string; etiqueta: string; max: number; filas?: number; obligatorio?: boolean }
  | { tipo: "url"; nombre: string; etiqueta: string; ayuda?: string; obligatorio?: boolean }
  | { tipo: "opciones"; nombre: string; etiqueta: string; opciones: { valor: string; etiqueta: string }[] }
  | { tipo: "lista_textos"; nombre: string; etiqueta: string; etiquetaItem: string; max: number; maxItems: number }
  | { tipo: "lista"; nombre: string; etiqueta: string; etiquetaItem: string; maxItems: number; campos: Campo[] };

export interface TipoSeccionInfo {
  tipo: string;
  nombre: string;
  descripcion: string;
  grupo: "contenido" | "inicio";
  campos: Campo[];
}

const AYUDA_URL = "Una dirección https://… o una ruta del sitio que empiece por /, p. ej. /contact";

const TITULO: Campo = { tipo: "texto", nombre: "titulo", etiqueta: "Título", max: 120 };

export const TIPOS_SECCION: TipoSeccionInfo[] = [
  {
    tipo: "texto",
    nombre: "Texto",
    descripcion: "Un título y uno o varios párrafos.",
    grupo: "contenido",
    campos: [
      TITULO,
      { tipo: "lista_textos", nombre: "parrafos", etiqueta: "Párrafos", etiquetaItem: "Párrafo", max: 2000, maxItems: 20 },
    ],
  },
  {
    tipo: "imagen_texto",
    nombre: "Imagen y texto",
    descripcion: "Una imagen al lado de un texto, con botón opcional.",
    grupo: "contenido",
    campos: [
      { tipo: "url", nombre: "imagen_url", etiqueta: "URL de la imagen", ayuda: AYUDA_URL },
      { tipo: "texto", nombre: "alt", etiqueta: "Descripción de la imagen (para lectores de pantalla)", max: 160 },
      TITULO,
      { tipo: "area", nombre: "texto", etiqueta: "Texto", max: 2000, filas: 4 },
      {
        tipo: "opciones",
        nombre: "lado",
        etiqueta: "Lado de la imagen",
        opciones: [
          { valor: "izquierda", etiqueta: "Izquierda" },
          { valor: "derecha", etiqueta: "Derecha" },
        ],
      },
      { tipo: "texto", nombre: "boton_texto", etiqueta: "Texto del botón (opcional)", max: 40 },
      { tipo: "url", nombre: "boton_url", etiqueta: "Enlace del botón", ayuda: AYUDA_URL },
    ],
  },
  {
    tipo: "llamado_accion",
    nombre: "Llamado a la acción",
    descripcion: "Franja destacada con un mensaje y un botón.",
    grupo: "contenido",
    campos: [
      TITULO,
      { tipo: "area", nombre: "texto", etiqueta: "Texto", max: 500, filas: 3 },
      { tipo: "texto", nombre: "boton_texto", etiqueta: "Texto del botón", max: 40 },
      { tipo: "url", nombre: "boton_url", etiqueta: "Enlace del botón", ayuda: AYUDA_URL },
    ],
  },
  {
    tipo: "preguntas",
    nombre: "Preguntas frecuentes",
    descripcion: "Lista de preguntas que se despliegan al tocarlas.",
    grupo: "contenido",
    campos: [
      TITULO,
      {
        tipo: "lista",
        nombre: "items",
        etiqueta: "Preguntas",
        etiquetaItem: "Pregunta",
        maxItems: 30,
        campos: [
          { tipo: "texto", nombre: "pregunta", etiqueta: "Pregunta", max: 200, obligatorio: true },
          { tipo: "area", nombre: "respuesta", etiqueta: "Respuesta", max: 2000, filas: 3, obligatorio: true },
        ],
      },
    ],
  },
  {
    tipo: "tarjetas",
    nombre: "Tarjetas",
    descripcion: "Grupo de tarjetas con título, texto, imagen y enlace opcionales.",
    grupo: "contenido",
    campos: [
      TITULO,
      {
        tipo: "lista",
        nombre: "items",
        etiqueta: "Tarjetas",
        etiquetaItem: "Tarjeta",
        maxItems: 12,
        campos: [
          { tipo: "texto", nombre: "titulo", etiqueta: "Título", max: 120, obligatorio: true },
          { tipo: "area", nombre: "texto", etiqueta: "Texto", max: 500, filas: 2 },
          { tipo: "url", nombre: "imagen_url", etiqueta: "URL de la imagen (opcional)", ayuda: AYUDA_URL },
          { tipo: "url", nombre: "url", etiqueta: "Enlace (opcional)", ayuda: AYUDA_URL },
        ],
      },
    ],
  },
  {
    tipo: "galeria",
    nombre: "Galería",
    descripcion: "Cuadrícula de fotos.",
    grupo: "contenido",
    campos: [
      TITULO,
      {
        tipo: "lista",
        nombre: "imagenes",
        etiqueta: "Imágenes",
        etiquetaItem: "Imagen",
        maxItems: 24,
        campos: [
          { tipo: "url", nombre: "url", etiqueta: "URL de la imagen", ayuda: AYUDA_URL, obligatorio: true },
          { tipo: "texto", nombre: "alt", etiqueta: "Descripción (para lectores de pantalla)", max: 160 },
        ],
      },
    ],
  },
  // Bloques del inicio: muestran contenido que ya se administra en su
  // propio módulo (hoteles, banners, reseñas…). Aquí solo se ordenan u
  // ocultan; el de videos permite cambiar su título y subtítulo.
  { tipo: "inicio_hero", nombre: "Portada con buscador", descripcion: "Video de fondo y buscador de viajes.", grupo: "inicio", campos: [] },
  { tipo: "inicio_confianza", nombre: "Franja de confianza", descripcion: "Garantías y medios de pago de la agencia.", grupo: "inicio", campos: [] },
  { tipo: "inicio_ofertas_vuelos", nombre: "Ofertas de vuelos", descripcion: "Vuelos publicados en el módulo Vuelos.", grupo: "inicio", campos: [] },
  { tipo: "inicio_banner_combo", nombre: "Banner vuelo + hotel", descripcion: "Invitación a armar un viaje con vuelo y hotel.", grupo: "inicio", campos: [] },
  { tipo: "inicio_hoteles", nombre: "Destinos y hoteles", descripcion: "Cuadrícula de destinos con hoteles publicados.", grupo: "inicio", campos: [] },
  { tipo: "inicio_banners", nombre: "Banners promocionales", descripcion: "Carrusel del módulo Promociones y banners.", grupo: "inicio", campos: [] },
  { tipo: "inicio_promociones", nombre: "Promociones", descripcion: "Acordeón de promociones vigentes.", grupo: "inicio", campos: [] },
  { tipo: "inicio_ofertas_hoteles", nombre: "Ofertas de hoteles", descripcion: "Hoteles destacados con su precio.", grupo: "inicio", campos: [] },
  {
    tipo: "inicio_videos",
    nombre: "Videos de la agencia",
    descripcion: "Videos marcados «Mostrar en el inicio» en Comunidad y videos.",
    grupo: "inicio",
    campos: [
      { tipo: "texto", nombre: "titulo", etiqueta: "Título (vacío = el de siempre)", max: 120 },
      { tipo: "texto", nombre: "subtitulo", etiqueta: "Subtítulo", max: 200 },
    ],
  },
  { tipo: "inicio_resenas", nombre: "Reseñas de viajeros", descripcion: "Reseñas destacadas aprobadas.", grupo: "inicio", campos: [] },
  { tipo: "inicio_blog", nombre: "Guías de viaje", descripcion: "Guías y consejos para viajar.", grupo: "inicio", campos: [] },
];

const POR_TIPO = new Map(TIPOS_SECCION.map((t) => [t.tipo, t]));

export function infoTipo(tipo: string): TipoSeccionInfo | undefined {
  return POR_TIPO.get(tipo);
}

/** Datos vacíos de un tipo (lo que se envía al agregar una sección nueva). */
export function datosVacios(campos: Campo[]): Record<string, unknown> {
  const datos: Record<string, unknown> = {};
  for (const c of campos) {
    if (c.tipo === "lista" || c.tipo === "lista_textos") datos[c.nombre] = [];
    else if (c.tipo === "opciones") datos[c.nombre] = c.opciones[0].valor;
    else datos[c.nombre] = "";
  }
  return datos;
}

/** Texto corto para reconocer una sección en la lista del editor. */
export function resumenSeccion(datos: Record<string, unknown>): string {
  const titulo = typeof datos.titulo === "string" ? datos.titulo.trim() : "";
  if (titulo) return titulo;
  for (const clave of ["items", "imagenes", "parrafos"]) {
    const lista = datos[clave];
    if (Array.isArray(lista) && lista.length) return `${lista.length} elemento${lista.length === 1 ? "" : "s"}`;
  }
  return "";
}

/** Errores de validación del lado del cliente (el backend vuelve a validar). */
export function validarDatos(campos: Campo[], datos: Record<string, unknown>, prefijo = ""): Record<string, string> {
  const errores: Record<string, string> = {};
  for (const c of campos) {
    const ruta = `${prefijo}${c.nombre}`;
    const valor = datos[c.nombre];
    if (c.tipo === "lista") {
      (Array.isArray(valor) ? valor : []).forEach((item, i) => {
        Object.assign(errores, validarDatos(c.campos, (item ?? {}) as Record<string, unknown>, `${ruta}.${i}.`));
      });
      continue;
    }
    if (c.tipo === "lista_textos") {
      (Array.isArray(valor) ? valor : []).forEach((t, i) => {
        if (typeof t === "string" && tieneHtml(t)) errores[`${ruta}.${i}`] = "No se permite HTML: escribe solo texto";
      });
      continue;
    }
    if (c.tipo === "opciones") continue;
    const texto = typeof valor === "string" ? valor.trim() : "";
    if ("obligatorio" in c && c.obligatorio && !texto) errores[ruta] = "Este campo es obligatorio";
    else if (c.tipo === "url" && !esUrlSegura(texto))
      errores[ruta] = "Usa una dirección https://… o una ruta que empiece por /";
    else if (c.tipo !== "url" && tieneHtml(texto)) errores[ruta] = "No se permite HTML: escribe solo texto";
  }
  return errores;
}
