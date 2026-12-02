import type { ComponentType } from "react";
import BannersPromocionales from "../BannersPromocionales";
import BlogGuides from "../BlogGuides";
import DestinationsGrid from "../DestinationsGrid";
import Hero from "../Hero";
import BannerVueloHotel from "../inicio/BannerVueloHotel";
import FranjaConfianza from "../inicio/FranjaConfianza";
import OfertasVuelosInicio from "../inicio/OfertasVuelosInicio";
import OffersHighlight from "../OffersHighlight";
import PromocionAccordeon from "../PromocionAccordeon";
import Testimonials from "../Testimonials";
import {
  SeccionGaleria,
  SeccionImagenTexto,
  SeccionLlamadoAccion,
  SeccionPreguntas,
  SeccionTarjetas,
  SeccionTexto,
} from "./SeccionesGenericas";
import VideosInicio from "./VideosInicio";

export type ComponenteSeccion = ComponentType<{ datos: Record<string, unknown> }>;
export type RegistroSecciones = Record<string, ComponenteSeccion>;

// Tipo de sección -> componente que la pinta. Los bloques "inicio_*" son
// los componentes de siempre del home (traen sus propios datos del API).
export const REGISTRO_SECCIONES: RegistroSecciones = {
  inicio_hero: Hero,
  inicio_confianza: FranjaConfianza,
  inicio_ofertas_vuelos: OfertasVuelosInicio,
  inicio_banner_combo: BannerVueloHotel,
  inicio_hoteles: DestinationsGrid,
  inicio_banners: BannersPromocionales,
  inicio_promociones: PromocionAccordeon,
  inicio_ofertas_hoteles: OffersHighlight,
  inicio_videos: VideosInicio,
  inicio_resenas: Testimonials,
  inicio_blog: BlogGuides,
  texto: SeccionTexto,
  imagen_texto: SeccionImagenTexto,
  llamado_accion: SeccionLlamadoAccion,
  preguntas: SeccionPreguntas,
  tarjetas: SeccionTarjetas,
  galeria: SeccionGaleria,
};

