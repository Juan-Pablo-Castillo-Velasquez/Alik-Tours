// Catálogo de tipos de sección del constructor de sitio. Espejo de
// TIPOS_SECCION en backend/app/schemas/sitio_schema.py (mismos nombres de
// campo y mismos límites): el editor del panel genera sus formularios a
// partir de `campos`, así un tipo nuevo solo se declara aquí y en el backend.
import { esUrlSegura, tieneHtml } from "../../utils/contenidoSeguro";
import { esMapaValido, urlInsercionVideo } from "./insercionesSeguras";
import { errorTextoRico } from "./textoRicoReglas";

/** Mostrar el campo solo si otro campo del mismo nivel tiene uno de estos valores.
 * `avanzado`: el formulario lo guarda plegado en «Más opciones». */
type Condicion = { si?: { campo: string; valores: string[] }; avanzado?: boolean };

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

export type CategoriaBloque = "portada" | "texto" | "imagenes" | "galerias" | "viajes" | "contacto" | "inicio";

export const CATEGORIAS: { id: CategoriaBloque; nombre: string }[] = [
  { id: "portada", nombre: "Portadas" },
  { id: "texto", nombre: "Texto" },
  { id: "imagenes", nombre: "Imágenes" },
  { id: "galerias", nombre: "Galerías y carruseles" },
  { id: "viajes", nombre: "Viajes" },
  { id: "contacto", nombre: "Contacto" },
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
    categoria: "imagenes",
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
    categoria: "viajes",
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
    categoria: "galerias",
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
    categoria: "viajes",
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
    categoria: "viajes",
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
    categoria: "imagenes",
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
    categoria: "contacto",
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
    categoria: "texto",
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
  // ── Componentes del constructor simple (rama saas/mi-agencia) ──
  {
    tipo: "carrusel",
    categoria: "galerias",
    nombre: "Carrusel",
    descripcion: "Diapositivas con imagen, título y botón que pasan con flechas o deslizando.",
    grupo: "contenido",
    inicial: {
      diapositivas: [
        { imagen_url: "", alt: "", titulo: "Ejemplo: Playas del Caribe", texto: "Ejemplo: cambia la imagen y el texto de esta diapositiva.", boton_texto: "", boton_url: "" },
        { imagen_url: "", alt: "", titulo: "Ejemplo: Montañas y café", texto: "Ejemplo: una frase corta que invite a viajar.", boton_texto: "", boton_url: "" },
      ],
      intervalo: 6,
    },
    campos: [
      TITULO,
      {
        tipo: "lista",
        nombre: "diapositivas",
        etiqueta: "Diapositivas",
        etiquetaItem: "Diapositiva",
        maxItems: 10,
        campos: [
          { tipo: "imagen", nombre: "imagen_url", etiqueta: "Imagen", ayuda: AYUDA_IMAGEN },
          { tipo: "texto", nombre: "titulo", etiqueta: "Título", max: 120 },
          { tipo: "area", nombre: "texto", etiqueta: "Texto", max: 300, filas: 2 },
          { tipo: "texto", nombre: "alt", etiqueta: "Descripción de la imagen (para lectores de pantalla)", max: 160, avanzado: true },
          { tipo: "texto", nombre: "boton_texto", etiqueta: "Texto del botón", max: 40, avanzado: true },
          { tipo: "url", nombre: "boton_url", etiqueta: "Enlace del botón", ayuda: AYUDA_URL, avanzado: true },
        ],
      },
      { tipo: "booleano", nombre: "autoplay", etiqueta: "Pasar solas", ayuda: "Se detienen al pasar el mouse, al enfocar y si el visitante pidió reducir el movimiento.", avanzado: true },
      { tipo: "numero", nombre: "intervalo", etiqueta: "Segundos por diapositiva", min: 3, max: 15, avanzado: true, si: { campo: "autoplay", valores: ["true"] } },
      {
        tipo: "opciones",
        nombre: "alto",
        etiqueta: "Alto",
        avanzado: true,
        opciones: [
          { valor: "normal", etiqueta: "Normal" },
          { valor: "alto", etiqueta: "Alto" },
        ],
      },
    ],
  },
  {
    tipo: "imagen_con_fotos",
    categoria: "imagenes",
    nombre: "Imagen con fotos",
    descripcion: "Una imagen grande a un lado y un mosaico de 2 a 6 fotos al otro.",
    grupo: "contenido",
    inicial: { titulo: "Ejemplo: Así se viven nuestros viajes", texto: "Ejemplo: cuenta en dos líneas qué hace especial este destino.", fotos: [], lado: "izquierda" },
    campos: [
      TITULO,
      { tipo: "area", nombre: "texto", etiqueta: "Texto (opcional)", max: 1000, filas: 3 },
      { tipo: "imagen", nombre: "imagen_url", etiqueta: "Imagen grande", ayuda: AYUDA_IMAGEN },
      {
        tipo: "lista",
        nombre: "fotos",
        etiqueta: "Fotos del mosaico (2 a 6)",
        etiquetaItem: "Foto",
        maxItems: 6,
        campos: [
          { tipo: "imagen", nombre: "url", etiqueta: "Foto", obligatorio: true, ayuda: AYUDA_IMAGEN },
          { tipo: "texto", nombre: "alt", etiqueta: "Descripción (para lectores de pantalla)", max: 160 },
        ],
      },
      {
        tipo: "opciones",
        nombre: "lado",
        etiqueta: "Imagen grande a la",
        opciones: [
          { valor: "izquierda", etiqueta: "Izquierda" },
          { valor: "derecha", etiqueta: "Derecha" },
        ],
      },
      { tipo: "texto", nombre: "alt", etiqueta: "Descripción de la imagen grande", max: 160, avanzado: true },
      { tipo: "texto", nombre: "boton_texto", etiqueta: "Texto del botón (opcional)", max: 40, avanzado: true },
      { tipo: "url", nombre: "boton_url", etiqueta: "Enlace del botón", ayuda: AYUDA_URL, avanzado: true },
    ],
  },
  {
    tipo: "banner_imagen",
    categoria: "portada",
    nombre: "Banner con imagen",
    descripcion: "Imagen de ancho completo con texto encima y un botón.",
    grupo: "contenido",
    inicial: { titulo: "Ejemplo: Temporada de ballenas en el Pacífico", texto: "Ejemplo: cupos limitados de julio a octubre.", boton_texto: "Ver el plan", boton_url: "/packages" },
    campos: [
      { tipo: "imagen", nombre: "imagen_url", etiqueta: "Imagen de fondo", ayuda: AYUDA_IMAGEN },
      TITULO,
      { tipo: "area", nombre: "texto", etiqueta: "Texto", max: 300, filas: 2 },
      { tipo: "texto", nombre: "boton_texto", etiqueta: "Texto del botón", max: 40 },
      { tipo: "url", nombre: "boton_url", etiqueta: "Enlace del botón", ayuda: AYUDA_URL },
      {
        tipo: "opciones",
        nombre: "velo",
        etiqueta: "Oscurecer la imagen (para que el texto se lea)",
        avanzado: true,
        opciones: [
          { valor: "medio", etiqueta: "Medio" },
          { valor: "suave", etiqueta: "Suave" },
          { valor: "fuerte", etiqueta: "Fuerte" },
        ],
      },
      {
        tipo: "opciones",
        nombre: "alineacion",
        etiqueta: "Texto",
        avanzado: true,
        opciones: [
          { valor: "centro", etiqueta: "Centrado" },
          { valor: "izquierda", etiqueta: "A la izquierda" },
        ],
      },
      {
        tipo: "opciones",
        nombre: "alto",
        etiqueta: "Alto",
        avanzado: true,
        opciones: [
          { valor: "normal", etiqueta: "Normal" },
          { valor: "alto", etiqueta: "Alto" },
        ],
      },
      { tipo: "texto", nombre: "alt", etiqueta: "Descripción de la imagen", max: 160, avanzado: true },
    ],
  },
  {
    tipo: "cifras",
    categoria: "texto",
    nombre: "Cifras",
    descripcion: "De 2 a 4 números destacados de la agencia.",
    grupo: "contenido",
    inicial: {
      items: [
        { valor: "Ejemplo", etiqueta: "años de experiencia", detalle: "" },
        { valor: "Ejemplo", etiqueta: "viajeros felices", detalle: "" },
        { valor: "Ejemplo", etiqueta: "destinos", detalle: "" },
      ],
    },
    campos: [
      TITULO,
      {
        tipo: "lista",
        nombre: "items",
        etiqueta: "Cifras (2 a 4). Usa solo datos reales.",
        etiquetaItem: "Cifra",
        maxItems: 4,
        campos: [
          { tipo: "texto", nombre: "valor", etiqueta: "Número", max: 20, obligatorio: true, ayuda: "Ej.: 12, 3.000, +40" },
          { tipo: "texto", nombre: "etiqueta", etiqueta: "Qué significa", max: 80, obligatorio: true },
          { tipo: "texto", nombre: "detalle", etiqueta: "Detalle (opcional)", max: 160, avanzado: true },
        ],
      },
    ],
  },
  {
    tipo: "itinerario",
    categoria: "viajes",
    nombre: "Itinerario",
    descripcion: "Los días del viaje en una línea de tiempo, con foto opcional.",
    grupo: "contenido",
    inicial: {
      titulo: "Itinerario",
      dias: [
        { titulo: "Ejemplo: Día 1 · Llegada", descripcion: "Ejemplo: recepción en el aeropuerto y traslado al hotel.", imagen_url: "", alt: "" },
        { titulo: "Ejemplo: Día 2 · Recorrido", descripcion: "Ejemplo: tour guiado por el centro histórico.", imagen_url: "", alt: "" },
      ],
    },
    campos: [
      TITULO,
      { tipo: "area", nombre: "introduccion", etiqueta: "Introducción (opcional)", max: 500, filas: 2, avanzado: true },
      {
        tipo: "lista",
        nombre: "dias",
        etiqueta: "Días",
        etiquetaItem: "Día",
        maxItems: 30,
        campos: [
          { tipo: "texto", nombre: "titulo", etiqueta: "Título del día", max: 120, obligatorio: true },
          { tipo: "area", nombre: "descripcion", etiqueta: "Qué se hace", max: 1000, filas: 3 },
          { tipo: "imagen", nombre: "imagen_url", etiqueta: "Foto (opcional)", ayuda: AYUDA_IMAGEN, avanzado: true },
          { tipo: "texto", nombre: "alt", etiqueta: "Descripción de la foto", max: 160, avanzado: true },
        ],
      },
    ],
  },
  {
    tipo: "logos",
    categoria: "galerias",
    nombre: "Logos de aliados",
    descripcion: "Aerolíneas, hoteles o aliados. Solo marcas con permiso de uso.",
    grupo: "contenido",
    inicial: { titulo: "Viajamos con", items: [], permiso_confirmado: false },
    campos: [
      TITULO,
      {
        tipo: "lista",
        nombre: "items",
        etiqueta: "Logos",
        etiquetaItem: "Logo",
        maxItems: 24,
        campos: [
          { tipo: "imagen", nombre: "imagen_url", etiqueta: "Logo", obligatorio: true, ayuda: AYUDA_IMAGEN },
          { tipo: "texto", nombre: "nombre", etiqueta: "Nombre de la marca", max: 80, obligatorio: true },
          { tipo: "url", nombre: "enlace", etiqueta: "Enlace (opcional)", ayuda: AYUDA_URL, avanzado: true },
        ],
      },
      {
        tipo: "booleano",
        nombre: "permiso_confirmado",
        etiqueta: "Tengo permiso para usar estas marcas",
        ayuda: "Los logos son de sus dueños: sin esta confirmación el bloque no se muestra en el sitio.",
      },
    ],
  },
  {
    tipo: "equipo",
    categoria: "viajes",
    nombre: "Equipo",
    descripcion: "Las personas de la agencia, con foto, nombre y cargo.",
    grupo: "contenido",
    // Sin personas de muestra: el admin agrega las reales (con su permiso).
    inicial: { titulo: "Nuestro equipo", items: [] },
    campos: [
      TITULO,
      {
        tipo: "lista",
        nombre: "items",
        etiqueta: "Personas",
        etiquetaItem: "Persona",
        maxItems: 24,
        campos: [
          { tipo: "imagen", nombre: "foto_url", etiqueta: "Foto", ayuda: AYUDA_IMAGEN },
          { tipo: "texto", nombre: "nombre", etiqueta: "Nombre", max: 80, obligatorio: true },
          { tipo: "texto", nombre: "cargo", etiqueta: "Cargo", max: 80 },
          { tipo: "area", nombre: "texto", etiqueta: "Frase corta (opcional)", max: 300, filas: 2, avanzado: true },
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
