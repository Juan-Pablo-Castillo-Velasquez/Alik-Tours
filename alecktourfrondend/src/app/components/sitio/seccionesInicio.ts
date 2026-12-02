import type { Seccion } from "../../services/sitio.service";

// Orden del inicio tal como estaba antes del constructor de sitio (y como
// lo siembra la migración c3d8e5a1f7b2). Home.tsx lo usa mientras carga la
// configuración real o si el API falla: nunca queda una página en blanco.
export const TIPOS_INICIO_POR_DEFECTO = [
  "inicio_hero",
  "inicio_confianza",
  "inicio_ofertas_vuelos",
  "inicio_banner_combo",
  "inicio_hoteles",
  "inicio_banners",
  "inicio_promociones",
  "inicio_ofertas_hoteles",
  "inicio_videos",
  "inicio_resenas",
  "inicio_blog",
] as const;

export const SECCIONES_INICIO_POR_DEFECTO: Seccion[] = TIPOS_INICIO_POR_DEFECTO.map((tipo, orden) => ({
  // Ids negativos: no existen en la base de datos, solo sirven de key.
  id: -(orden + 1),
  tipo,
  orden,
  visible: true,
  datos: tipo === "inicio_videos" ? { subtitulo: "Lo que hacemos en cada viaje, contado por nuestro equipo." } : {},
}));
