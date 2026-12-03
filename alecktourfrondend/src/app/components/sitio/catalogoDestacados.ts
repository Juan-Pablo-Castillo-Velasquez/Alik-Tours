// Bloque "Destacados del catálogo": paquetes, hoteles u ofertas de vuelo
// REALES del API (nunca de ejemplo), elegidos por los más recientes, por
// destino o uno a uno. Lo usan la sección pública y el selector del editor.
import { hotelService } from "../../services/hotel.service";
import { paqueteService } from "../../services/paquete.service";
import { vueloService } from "../../services/vuelo.service";
import { normalizarTexto } from "../../utils/normalizarTexto";

export type FuenteCatalogo = "paquetes" | "hoteles" | "vuelos";

export interface ItemCatalogo {
  id: number;
  titulo: string;
  lugar: string;
  imagen: string;
  /** Precio "desde" en pesos, si el catálogo lo tiene. */
  precio: number | null;
  url: string;
}

export const NOMBRE_FUENTE: Record<FuenteCatalogo, string> = {
  paquetes: "Paquetes",
  hoteles: "Hoteles",
  vuelos: "Ofertas de vuelo",
};

const texto = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export async function cargarCatalogo(fuente: FuenteCatalogo): Promise<ItemCatalogo[]> {
  if (fuente === "hoteles") {
    const hoteles = await hotelService.getAll(0, 100);
    return hoteles
      .filter((h) => h.publicado !== false)
      .map((h) => ({
        id: h.id_hotel,
        titulo: h.nombre_hotel,
        lugar: texto(h.ciudad),
        imagen: texto(h.imagen_url),
        precio: null,
        url: `/hotel/${h.id_hotel}`,
      }));
  }
  if (fuente === "vuelos") {
    const ofertas = await vueloService.listarPublicas({ limit: 100 });
    return ofertas.map((o) => ({
      id: o.id_oferta,
      titulo: o.titulo,
      lugar: [texto(o.origen_ciudad), texto(o.destino_ciudad)].filter(Boolean).join(" → "),
      imagen: texto(o.imagen_url),
      precio: typeof o.precio_adulto === "number" ? o.precio_adulto : null,
      url: `/vuelos/${o.id_oferta}`,
    }));
  }
  const paquetes = await paqueteService.getAll(0, 100);
  return paquetes
    .filter((p) => p.activo !== false)
    .map((p) => ({
      id: p.id_paquete,
      titulo: p.nombre_paquete,
      lugar: texto(p.destino_ciudad) || texto(p.ciudad_destino),
      imagen: texto(p.imagen_url),
      precio: typeof p.precio_base === "number" ? p.precio_base : null,
      url: `/package/${p.id_paquete}`,
    }));
}

export interface ConfigDestacados {
  modo: "recientes" | "filtro" | "seleccion";
  destino: string;
  ids: number[];
  limite: number;
}

/** Aplica el modo del bloque a la lista completa del catálogo. */
export function elegirDestacados(items: ItemCatalogo[], c: ConfigDestacados): ItemCatalogo[] {
  const limite = Math.min(Math.max(c.limite || 6, 1), 12);
  if (c.modo === "seleccion") {
    const porId = new Map(items.map((i) => [i.id, i]));
    // En el orden en que el admin los eligió; los que ya no existen se omiten.
    return c.ids.map((id) => porId.get(id)).filter((i): i is ItemCatalogo => !!i).slice(0, 12);
  }
  const ordenados = [...items].sort((a, b) => b.id - a.id);
  if (c.modo === "filtro" && c.destino.trim()) {
    const buscado = normalizarTexto(c.destino);
    return ordenados.filter((i) => normalizarTexto(`${i.lugar} ${i.titulo}`).includes(buscado)).slice(0, limite);
  }
  return ordenados.slice(0, limite);
}

export function formatoPrecio(valor: number): string {
  return new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(valor);
}
