import { lazy, type ComponentType } from "react";
import Hero from "../Hero";
import FranjaConfianza from "../inicio/FranjaConfianza";

// Rendimiento: solo el hero y la franja de confianza (primera pantalla) van
// en el paquete inicial. El resto de secciones se descargan aparte, en
// segundo plano apenas el navegador queda libre (precargarSecciones), así
// que al hacer scroll ya están listas.
const cargas = {
  banners: () => import("../BannersPromocionales"),
  blog: () => import("../BlogGuides"),
  hoteles: () => import("../DestinationsGrid"),
  combo: () => import("../inicio/BannerVueloHotel"),
  vuelos: () => import("../inicio/OfertasVuelosInicio"),
  ofertas: () => import("../OffersHighlight"),
  promos: () => import("../PromocionAccordeon"),
  resenas: () => import("../Testimonials"),
  videos: () => import("./VideosInicio"),
  genericas: () => import("./SeccionesGenericas"),
  avanzadas: () => import("./SeccionesAvanzadas"),
  componentes: () => import("./SeccionesComponentes"),
};
type Seccionable = ComponentType<{ datos: Record<string, unknown> }>;
const generica = (nombre: string) =>
  lazy(() => cargas.genericas().then((m) => ({ default: (m as unknown as Record<string, Seccionable>)[nombre] })));
const avanzada = (nombre: string) =>
  lazy(() => cargas.avanzadas().then((m) => ({ default: (m as unknown as Record<string, Seccionable>)[nombre] })));

const componente = (nombre: string) =>
  lazy(() => cargas.componentes().then((m) => ({ default: (m as unknown as Record<string, Seccionable>)[nombre] })));

/** Descarga en segundo plano todas las secciones diferidas. */
export function precargarSecciones(): void {
  Object.values(cargas).forEach((c) => c().catch(() => {}));
}

export type ComponenteSeccion = ComponentType<{ datos: Record<string, unknown> }>;
export type RegistroSecciones = Record<string, ComponenteSeccion>;

// Tipo de sección -> componente que la pinta. Los bloques "inicio_*" son
// los componentes de siempre del home (traen sus propios datos del API).
export const REGISTRO_SECCIONES: RegistroSecciones = {
  inicio_hero: Hero,
  inicio_confianza: FranjaConfianza,
  inicio_ofertas_vuelos: lazy(cargas.vuelos),
  inicio_banner_combo: lazy(cargas.combo),
  inicio_hoteles: lazy(cargas.hoteles),
  inicio_banners: lazy(cargas.banners),
  inicio_promociones: lazy(cargas.promos),
  inicio_ofertas_hoteles: lazy(cargas.ofertas),
  inicio_videos: lazy(cargas.videos),
  inicio_resenas: lazy(cargas.resenas),
  inicio_blog: lazy(cargas.blog),
  texto: generica("SeccionTexto"),
  imagen_texto: generica("SeccionImagenTexto"),
  llamado_accion: generica("SeccionLlamadoAccion"),
  preguntas: generica("SeccionPreguntas"),
  tarjetas: generica("SeccionTarjetas"),
  galeria: generica("SeccionGaleria"),
  hero: avanzada("SeccionHero"),
  texto_enriquecido: avanzada("SeccionTextoEnriquecido"),
  testimonios: avanzada("SeccionTestimonios"),
  destacados: avanzada("SeccionDestacados"),
  contacto: avanzada("SeccionContacto"),
  mapa: avanzada("SeccionMapa"),
  video: avanzada("SeccionVideo"),
  separador: avanzada("SeccionSeparador"),
  columnas: avanzada("SeccionColumnas"),
  carrusel: componente("SeccionCarrusel"),
  imagen_con_fotos: componente("SeccionImagenConFotos"),
  banner_imagen: componente("SeccionBannerImagen"),
  cifras: componente("SeccionCifras"),
  itinerario: componente("SeccionItinerario"),
  logos: componente("SeccionLogos"),
  equipo: componente("SeccionEquipo"),
};
