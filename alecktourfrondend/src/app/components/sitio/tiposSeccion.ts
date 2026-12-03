// Catálogo de tipos de sección del constructor de sitio. Espejo de
// TIPOS_SECCION en backend/app/schemas/sitio_schema.py (mismos nombres de
// campo y mismos límites): el editor del panel genera sus formularios a
// partir de `campos`, así un tipo nuevo solo se declara aquí y en el backend.
import { esUrlSegura, tieneHtml } from "../../utils/contenidoSeguro";
import { esMapaValido, urlInsercionVideo } from "./insercionesSeguras";
import { errorTextoRico } from "./textoRicoReglas";

/** Mostrar el campo solo si otro campo del mismo nivel tiene uno de estos valores. */
type Condicion = { si?: { campo: string; valores: string[] } };

export type Campo = Condicion &
  (
    | { tipo: "texto"; nombre: string; etiqueta: string; max: number; ayuda?: string; obligatorio?: boolean }
    | { tipo: "area"; nombre: string; etiqueta: string; max: number; filas?: number; obligatorio?: boolean }
    | { tipo: "url"; nombre: string; etiqueta: string; ayuda?: string; obligatorio?: boolean }
    | { tipo: "imagen"; nombre: string; etiqueta: string; ayuda?: string; obligatorio?: boolean }
    | { tipo: "rico"; nombre: string; etiqueta: string; max: number; filas?: number }
    | { tipo: "insercion"; nombre: string; etiqueta: string; clase: "mapa" | "video"; ayuda: string }
    | { tipo: "booleano"; nombre: string; etiqueta: string; ayuda?: string }
    | { tipo: "numero"; nombre: string; etiqueta: string; min: number; max: number }
    | { tipo: "icono"; nombre: string; etiqueta: string }
    | { tipo: "catalogo"; nombre: string; etiqueta: string; campoFuente: string }
    | { tipo: "opciones"; nombre: string; etiqueta: string; opciones: { valor: string; etiqueta: string }[] }
    | { tipo: "lista_textos"; nombre: string; etiqueta: string; etiquetaItem: string; max: number; maxItems: number }
    | { tipo: "lista"; nombre: string; etiqueta: string; etiquetaItem: string; maxItems: number; campos: Campo[] }
  );

export type CategoriaBloque = "portada" | "texto" | "ventas" | "medios" | "contacto" | "estructura" | "inicio";

export const CATEGORIAS: { id: CategoriaBloque; nombre: string }[] = [
  { id: "portada", nombre: "Portada y llamados" },
  { id: "texto", nombre: "Texto" },
  { id: "ventas", nombre: "Viajes y confianza" },
  { id: "medios", nombre: "Fotos, video y mapa" },
  { id: "contacto", nombre: "Contacto y ayuda" },
  { id: "estructura", nombre: "Estructura" },
  { id: "inicio", nombre: "Bloques del inicio" },
];

export interface TipoSeccionInfo {
  tipo: string;
  nombre: string;
  descripcion: string;
  grupo: "contenido" | "inicio";
  categoria: CategoriaBloque;
  campos: Campo[];
  /** Datos con los que nace al insertarlo (todo lo de muestra dice "Ejemplo"). */
  inicial?: Record<string, unknown>;
}

const AYUDA_URL = "Una dirección https://… o una ruta del sitio que empiece por /, p. ej. /contact";

const TITULO: Campo = { tipo: "texto", nombre: "titulo", etiqueta: "Título", max: 120 };
const AYUDA_IMAGEN = "Elige una de la biblioteca de medios o pega una dirección https://…";

export const TIPOS_SECCION: TipoSeccionInfo[] = [
  {
    tipo: "texto",
    categoria: "texto",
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
    categoria: "texto",
    nombre: "Imagen y texto",
    descripcion: "Una imagen al lado de un texto, con botón opcional.",
    grupo: "contenido",
    campos: [
      { tipo: "imagen", nombre: "imagen_url", etiqueta: "Imagen", ayuda: AYUDA_IMAGEN },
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
    categoria: "portada",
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
    categoria: "contacto",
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
    categoria: "ventas",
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
          { tipo: "imagen", nombre: "imagen_url", etiqueta: "Imagen (opcional)", ayuda: AYUDA_IMAGEN },
          { tipo: "icono", nombre: "icono", etiqueta: "Ícono (si no hay imagen)" },
          { tipo: "url", nombre: "url", etiqueta: "Enlace (opcional)", ayuda: AYUDA_URL },
        ],
      },
    ],
  },
  {
    tipo: "galeria",
    categoria: "medios",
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
          { tipo: "imagen", nombre: "url", etiqueta: "Imagen", ayuda: AYUDA_IMAGEN, obligatorio: true },
          { tipo: "texto", nombre: "alt", etiqueta: "Descripción (para lectores de pantalla)", max: 160 },
        ],
      },
    ],
  },
  {
    tipo: "hero",
    categoria: "portada",
    nombre: "Portada",
    descripcion: "Título grande, frase y botones, con imagen al lado o de fondo.",
    grupo: "contenido",
    inicial: { titulo: "Ejemplo: Tu próximo viaje empieza aquí", subtitulo: "Ejemplo: una frase que invite a viajar con la agencia.", boton_texto: "Ver paquetes", boton_url: "/packages" },
    campos: [
      { tipo: "texto", nombre: "titulo", etiqueta: "Título", max: 120 },
      { tipo: "area", nombre: "subtitulo", etiqueta: "Frase de apoyo", max: 300, filas: 2 },
      { tipo: "imagen", nombre: "imagen_url", etiqueta: "Imagen", ayuda: AYUDA_IMAGEN },
      { tipo: "texto", nombre: "alt", etiqueta: "Descripción de la imagen (para lectores de pantalla)", max: 160 },
      { tipo: "texto", nombre: "boton_texto", etiqueta: "Botón principal", max: 40 },
      { tipo: "url", nombre: "boton_url", etiqueta: "Enlace del botón principal", ayuda: AYUDA_URL },
      { tipo: "texto", nombre: "boton2_texto", etiqueta: "Botón secundario (opcional)", max: 40 },
      { tipo: "url", nombre: "boton2_url", etiqueta: "Enlace del botón secundario", ayuda: AYUDA_URL },
    ],
  },
  {
    tipo: "texto_enriquecido",
    categoria: "texto",
    nombre: "Texto con formato",
    descripcion: "Párrafos con negrita, cursiva, enlaces, listas y subtítulos.",
    grupo: "contenido",
    inicial: { titulo: "", contenido: "Ejemplo: escribe aquí el texto. Usa **negrita**, *cursiva* y listas:\n\n- Ejemplo uno\n- Ejemplo dos" },
    campos: [TITULO, { tipo: "rico", nombre: "contenido", etiqueta: "Contenido", max: 10000, filas: 10 }],
  },
  {
    tipo: "columnas",
    categoria: "texto",
    nombre: "Columnas",
    descripcion: "Dos o tres columnas de texto lado a lado.",
    grupo: "contenido",
    inicial: {
      columnas: [
        { titulo: "Ejemplo: Columna uno", contenido: "Ejemplo: texto de la primera columna." },
        { titulo: "Ejemplo: Columna dos", contenido: "Ejemplo: texto de la segunda columna." },
      ],
    },
    campos: [
      TITULO,
      {
        tipo: "lista",
        nombre: "columnas",
        etiqueta: "Columnas",
        etiquetaItem: "Columna",
        maxItems: 3,
        campos: [
          { tipo: "texto", nombre: "titulo", etiqueta: "Título", max: 120 },
          { tipo: "rico", nombre: "contenido", etiqueta: "Texto", max: 3000, filas: 5 },
        ],
      },
    ],
  },
  {
    tipo: "destacados",
    categoria: "ventas",
    nombre: "Destacados del catálogo",
    descripcion: "Paquetes, hoteles u ofertas de vuelo reales, elegidos por ti o por destino.",
    grupo: "contenido",
    inicial: { titulo: "Viajes destacados", fuente: "paquetes", modo: "recientes", limite: 6 },
    campos: [
      TITULO,
      {
        tipo: "opciones",
        nombre: "fuente",
        etiqueta: "Qué mostrar",
        opciones: [
          { valor: "paquetes", etiqueta: "Paquetes" },
          { valor: "hoteles", etiqueta: "Hoteles" },
          { valor: "vuelos", etiqueta: "Ofertas de vuelo" },
        ],
      },
      {
        tipo: "opciones",
        nombre: "modo",
        etiqueta: "Cuáles",
        opciones: [
          { valor: "recientes", etiqueta: "Los más recientes" },
          { valor: "filtro", etiqueta: "Por destino" },
          { valor: "seleccion", etiqueta: "Elegidos a mano" },
        ],
      },
      { tipo: "texto", nombre: "destino", etiqueta: "Destino (ciudad o palabra clave)", max: 80, si: { campo: "modo", valores: ["filtro"] } },
      { tipo: "catalogo", nombre: "ids", etiqueta: "Elementos elegidos", campoFuente: "fuente", si: { campo: "modo", valores: ["seleccion"] } },
      { tipo: "numero", nombre: "limite", etiqueta: "Cuántos mostrar", min: 1, max: 12, si: { campo: "modo", valores: ["recientes", "filtro"] } },
      { tipo: "texto", nombre: "boton_texto", etiqueta: "Botón al final (opcional)", max: 40 },
      { tipo: "url", nombre: "boton_url", etiqueta: "Enlace del botón", ayuda: AYUDA_URL },
    ],
  },
  {
    tipo: "testimonios",
    categoria: "ventas",
    nombre: "Testimonios",
    descripcion: "Opiniones reales de viajeros, con su permiso. No se publica hasta que lo confirmes.",
    grupo: "contenido",
    inicial: { titulo: "Lo que dicen nuestros viajeros", items: [], permiso_confirmado: false },
    campos: [
      TITULO,
      {
        tipo: "lista",
        nombre: "items",
        etiqueta: "Testimonios",
        etiquetaItem: "Testimonio",
        maxItems: 12,
        campos: [
          { tipo: "texto", nombre: "nombre", etiqueta: "Nombre del viajero", max: 80, obligatorio: true },
          { tipo: "area", nombre: "texto", etiqueta: "Lo que dijo", max: 600, filas: 3, obligatorio: true },
          { tipo: "texto", nombre: "detalle", etiqueta: "Detalle (destino o fecha del viaje)", max: 80 },
          { tipo: "imagen", nombre: "foto_url", etiqueta: "Foto (opcional, con permiso)", ayuda: AYUDA_IMAGEN },
        ],
      },
      {
        tipo: "booleano",
        nombre: "permiso_confirmado",
        etiqueta: "Confirmo que estos testimonios son reales y tengo permiso de cada persona para publicarlos",
        ayuda: "Nunca publiques testimonios inventados: es engañoso para tus clientes y puede tener consecuencias legales.",
      },
    ],
  },
  {
    tipo: "video",
    categoria: "medios",
    nombre: "Video",
    descripcion: "Un video de YouTube o Vimeo.",
    grupo: "contenido",
    campos: [
      TITULO,
      { tipo: "insercion", nombre: "url", etiqueta: "Enlace del video", clase: "video", ayuda: "Pega el enlace de YouTube (youtube.com/watch?v=… o youtu.be/…) o de Vimeo." },
      { tipo: "area", nombre: "descripcion", etiqueta: "Descripción (opcional)", max: 300, filas: 2 },
    ],
  },
  {
    tipo: "mapa",
    categoria: "medios",
    nombre: "Mapa",
    descripcion: "Mapa de Google Maps u OpenStreetMap insertado.",
    grupo: "contenido",
    campos: [
      TITULO,
      {
        tipo: "insercion",
        nombre: "url",
        etiqueta: "Enlace para insertar el mapa",
        clase: "mapa",
        ayuda: "En Google Maps: Compartir › Insertar un mapa › copia el código y pégalo aquí (tomamos solo la dirección).",
      },
      { tipo: "texto", nombre: "descripcion", etiqueta: "Descripción del lugar (opcional)", max: 160 },
      {
        tipo: "opciones",
        nombre: "alto",
        etiqueta: "Alto",
        opciones: [
          { valor: "normal", etiqueta: "Normal" },
          { valor: "alto", etiqueta: "Alto" },
        ],
      },
    ],
  },
  {
    tipo: "contacto",
    categoria: "contacto",
    nombre: "Formulario de contacto",
    descripcion: "Formulario que llega al correo de la agencia (el mismo de la página Contacto).",
    grupo: "contenido",
    inicial: { titulo: "Escríbenos", texto: "Te respondemos lo antes posible.", boton_texto: "Enviar mensaje" },
    campos: [
      TITULO,
      { tipo: "area", nombre: "texto", etiqueta: "Texto de apoyo", max: 500, filas: 2 },
      { tipo: "texto", nombre: "asunto", etiqueta: "Asunto fijo (vacío = lo escribe el visitante)", max: 150 },
      { tipo: "texto", nombre: "boton_texto", etiqueta: "Texto del botón", max: 40 },
    ],
  },
  {
    tipo: "separador",
    categoria: "estructura",
    nombre: "Separador",
    descripcion: "Una línea o un espacio para dar aire entre secciones.",
    grupo: "contenido",
    campos: [
      {
        tipo: "opciones",
        nombre: "forma",
        etiqueta: "Forma",
        opciones: [
          { valor: "linea", etiqueta: "Línea" },
          { valor: "espacio", etiqueta: "Solo espacio" },
        ],
      },
      {
        tipo: "opciones",
        nombre: "tamano",
        etiqueta: "Tamaño",
        opciones: [
          { valor: "mediano", etiqueta: "Mediano" },
          { valor: "pequeno", etiqueta: "Pequeño" },
          { valor: "grande", etiqueta: "Grande" },
        ],
      },
    ],
  },
  // Bloques del inicio: muestran contenido que ya se administra en su
  // propio módulo (hoteles, banners, reseñas…). Aquí solo se ordenan u
  // ocultan; el de videos permite cambiar su título y subtítulo.
  { tipo: "inicio_hero", nombre: "Portada con buscador", descripcion: "Video de fondo y buscador de viajes.", grupo: "inicio", categoria: "inicio", campos: [] },
  { tipo: "inicio_confianza", nombre: "Franja de confianza", descripcion: "Garantías y medios de pago de la agencia.", grupo: "inicio", categoria: "inicio", campos: [] },
  { tipo: "inicio_ofertas_vuelos", nombre: "Ofertas de vuelos", descripcion: "Vuelos publicados en el módulo Vuelos.", grupo: "inicio", categoria: "inicio", campos: [] },
  { tipo: "inicio_banner_combo", nombre: "Banner vuelo + hotel", descripcion: "Invitación a armar un viaje con vuelo y hotel.", grupo: "inicio", categoria: "inicio", campos: [] },
  { tipo: "inicio_hoteles", nombre: "Destinos y hoteles", descripcion: "Cuadrícula de destinos con hoteles publicados.", grupo: "inicio", categoria: "inicio", campos: [] },
  { tipo: "inicio_banners", nombre: "Banners promocionales", descripcion: "Carrusel del módulo Promociones y banners.", grupo: "inicio", categoria: "inicio", campos: [] },
  { tipo: "inicio_promociones", nombre: "Promociones", descripcion: "Acordeón de promociones vigentes.", grupo: "inicio", categoria: "inicio", campos: [] },
  { tipo: "inicio_ofertas_hoteles", nombre: "Ofertas de hoteles", descripcion: "Hoteles destacados con su precio.", grupo: "inicio", categoria: "inicio", campos: [] },
  {
    tipo: "inicio_videos",
    nombre: "Videos de la agencia",
    descripcion: "Videos marcados «Mostrar en el inicio» en Comunidad y videos.",
    grupo: "inicio",
    categoria: "inicio",
    campos: [
      { tipo: "texto", nombre: "titulo", etiqueta: "Título (vacío = el de siempre)", max: 120 },
      { tipo: "texto", nombre: "subtitulo", etiqueta: "Subtítulo", max: 200 },
    ],
  },
  { tipo: "inicio_resenas", nombre: "Reseñas de viajeros", descripcion: "Reseñas destacadas aprobadas.", grupo: "inicio", categoria: "inicio", campos: [] },
  { tipo: "inicio_blog", nombre: "Guías de viaje", descripcion: "Guías y consejos para viajar.", grupo: "inicio", categoria: "inicio", campos: [] },
];

const POR_TIPO = new Map(TIPOS_SECCION.map((t) => [t.tipo, t]));

export function infoTipo(tipo: string): TipoSeccionInfo | undefined {
  return POR_TIPO.get(tipo);
}

/** Datos vacíos de un tipo (lo que se envía al agregar una sección nueva). */
export function datosVacios(campos: Campo[]): Record<string, unknown> {
  const datos: Record<string, unknown> = {};
  for (const c of campos) {
    if (c.tipo === "lista" || c.tipo === "lista_textos" || c.tipo === "catalogo") datos[c.nombre] = [];
    else if (c.tipo === "opciones") datos[c.nombre] = c.opciones[0].valor;
    else if (c.tipo === "booleano") datos[c.nombre] = false;
    else if (c.tipo === "numero") datos[c.nombre] = Math.min(Math.max(6, c.min), c.max);
    else datos[c.nombre] = "";
  }
  return datos;
}

/** Datos con los que nace un bloque nuevo (vacíos + los de muestra). */
export function datosIniciales(info: TipoSeccionInfo): Record<string, unknown> {
  return { ...datosVacios(info.campos), ...(info.inicial ?? {}) };
}

/** ¿Se muestra este campo con los datos actuales? */
export function campoVisible(c: Campo, datos: Record<string, unknown>): boolean {
  if (!c.si) return true;
  return c.si.valores.includes(String(datos[c.si.campo] ?? ""));
}

/** Texto corto para reconocer una sección en la lista del editor. */
export function resumenSeccion(datos: Record<string, unknown>): string {
  const titulo = typeof datos.titulo === "string" ? datos.titulo.trim() : "";
  if (titulo) return titulo;
  for (const clave of ["items", "imagenes", "parrafos", "columnas"]) {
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
    if (c.tipo === "opciones" || c.tipo === "booleano" || c.tipo === "icono" || c.tipo === "catalogo") continue;
    if (!campoVisible(c, datos)) continue;
    if (c.tipo === "numero") {
      const n = Number(valor);
      if (!Number.isInteger(n) || n < c.min || n > c.max) errores[ruta] = `Usa un número entre ${c.min} y ${c.max}`;
      continue;
    }
    const texto = typeof valor === "string" ? valor.trim() : "";
    if (c.tipo === "rico") {
      const e = errorTextoRico(texto);
      if (e) errores[ruta] = e;
      else if (texto.length > c.max) errores[ruta] = `Máximo ${c.max} caracteres`;
      continue;
    }
    if (c.tipo === "insercion") {
      const valido = c.clase === "mapa" ? esMapaValido(texto) : !!urlInsercionVideo(texto);
      if (texto && !valido)
        errores[ruta] = c.clase === "mapa" ? "Solo enlaces para insertar de Google Maps u OpenStreetMap" : "Solo enlaces de YouTube o Vimeo";
      continue;
    }
    if ("obligatorio" in c && c.obligatorio && !texto) errores[ruta] = "Este campo es obligatorio";
    else if ((c.tipo === "url" || c.tipo === "imagen") && !esUrlSegura(texto))
      errores[ruta] = "Usa una dirección https://… o una ruta que empiece por /";
    else if (c.tipo !== "url" && c.tipo !== "imagen" && tieneHtml(texto)) errores[ruta] = "No se permite HTML: escribe solo texto";
  }
  return errores;
}
