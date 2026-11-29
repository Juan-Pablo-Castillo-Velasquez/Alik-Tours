import { aliasDe, AEROPUERTOS, normalizarLugar } from "../../data/aeropuertos";
import type { FacetaVuelo, LugarVuelo } from "../../services/vuelo.service";

export type TipoSugerencia = "lugar" | "aerolinea" | "sin-vuelos";

export interface Sugerencia {
  clave: string;
  /** Texto que queda escrito en el campo al elegirla. */
  valor: string;
  titulo: string;
  detalle?: string;
  codigo?: string | null;
  meta?: string;
  tipo: TipoSugerencia;
  /** Resalta la opción (p. ej. hay vuelo directo desde el origen elegido). */
  destacada?: boolean;
}

/** Minúsculas y sin tildes conservando el largo (para resaltar la coincidencia). */
export function plano(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** Puntaje de qué tan bien coincide `q` con un texto (0 = no coincide). */
function puntaje(q: string, texto: string | null | undefined, base: number): number {
  if (!texto) return 0;
  const t = normalizarLugar(texto);
  if (!t) return 0;
  if (t === q) return base + 30;
  if (t.startsWith(q)) return base + 20;
  if (t.split(" ").some((palabra) => palabra.startsWith(q))) return base + 10;
  if (q.length >= 3 && t.includes(q)) return base;
  return 0;
}

function plural(n: number, uno: string, varios: string) {
  return `${n} ${n === 1 ? uno : varios}`;
}

/**
 * Sugerencias de ciudad/aeropuerto para el campo Origen o Destino.
 * - Solo lugares con vuelos en esa dirección (salen de ahí / llegan ahí).
 * - Coincide por ciudad, código IATA, país, aeropuerto o nombre en inglés,
 *   sin importar tildes ni mayúsculas.
 * - En Destino, si ya hay origen, primero van las rutas que sí existen.
 * - Si lo escrito es una ciudad conocida sin vuelos, se dice claramente.
 */
export function sugerirLugares(
  consulta: string,
  lugares: LugarVuelo[],
  {
    rol,
    otroLado,
    rutas = [],
    max = 7,
  }: { rol: "origen" | "destino"; otroLado?: string; rutas?: [string, string][]; max?: number },
): Sugerencia[] {
  const q = normalizarLugar(consulta);
  const otro = otroLado ? normalizarLugar(otroLado) : "";
  const conVuelos = lugares.filter((l) => (rol === "origen" ? l.salidas : l.llegadas) > 0);

  // ¿El otro lado (origen ya elegido, o destino) coincide con esta ciudad?
  const iataDe = new Map(lugares.map((l) => [normalizarLugar(l.ciudad), (l.iata ?? "").toLowerCase()]));
  const esOtro = (ciudad: string) => {
    const c = normalizarLugar(ciudad);
    return c === otro || (!!iataDe.get(c) && iataDe.get(c) === otro);
  };
  const hayRuta = (l: LugarVuelo) =>
    !!otro &&
    rutas.some(([o, d]) =>
      rol === "destino"
        ? esOtro(o) && normalizarLugar(d) === normalizarLugar(l.ciudad)
        : esOtro(d) && normalizarLugar(o) === normalizarLugar(l.ciudad),
    );

  const puntuados = conVuelos
    .filter((l) => !otro || !esOtro(l.ciudad))
    .map((l) => {
      let p = 0;
      if (!q) p = 1;
      else {
        if (l.iata && l.iata.toLowerCase() === q) p = 120;
        p = Math.max(
          p,
          puntaje(q, l.iata, 70),
          puntaje(q, l.ciudad, 60),
          puntaje(q, l.aeropuerto, 30),
          puntaje(q, l.pais, 20),
          ...aliasDe(l.iata).map((a) => puntaje(q, a, 40)),
        );
      }
      const ruta = hayRuta(l);
      if (p > 0 && ruta) p += 35;
      return { l, p, ruta };
    })
    .filter((x) => x.p > 0)
    .sort((a, b) => b.p - a.p || b.l.salidas + b.l.llegadas - (a.l.salidas + a.l.llegadas));

  const res: Sugerencia[] = puntuados.slice(0, max).map(({ l, ruta }) => {
    const n = rol === "origen" ? l.salidas : l.llegadas;
    return {
      clave: `${l.iata ?? l.ciudad}`,
      valor: l.ciudad,
      titulo: l.ciudad,
      detalle: [l.aeropuerto, l.pais].filter(Boolean).join(" · "),
      codigo: l.iata,
      meta: ruta && otroLado ? (rol === "destino" ? `Con vuelos desde ${otroLado}` : `Con vuelos hacia ${otroLado}`) : plural(n, rol === "origen" ? "vuelo sale" : "vuelo llega", rol === "origen" ? "vuelos salen" : "vuelos llegan"),
      tipo: "lugar",
      destacada: ruta,
    };
  });

  // Ciudad conocida pero sin vuelos publicados en esa dirección: se avisa
  // en vez de dejar la lista vacía.
  if (q.length >= 3 && res.length < max) {
    const ya = new Set(res.map((r) => normalizarLugar(r.titulo)));
    const extra = AEROPUERTOS.filter(
      (a) =>
        !ya.has(normalizarLugar(a.ciudad)) &&
        !(otro && (esOtro(a.ciudad) || a.iata.toLowerCase() === otro)) &&
        (puntaje(q, a.ciudad, 1) > 0 || a.iata.toLowerCase() === q || aliasDe(a.iata).some((x) => puntaje(q, x, 1) > 0)),
    ).slice(0, Math.min(2, max - res.length));
    for (const a of extra) {
      ya.add(normalizarLugar(a.ciudad));
      res.push({
        clave: `sin-${a.iata}`,
        valor: a.ciudad,
        titulo: a.ciudad,
        detalle: `${a.aeropuerto} · ${a.pais}`,
        codigo: a.iata,
        meta: "Sin vuelos publicados por ahora",
        tipo: "sin-vuelos",
      });
    }
  }
  return res;
}

/** Sugerencias para "Palabra clave": aerolíneas, ciudades y países. */
export function sugerirPalabraClave(consulta: string, lugares: LugarVuelo[], aerolineas: FacetaVuelo[], max = 7): Sugerencia[] {
  const q = normalizarLugar(consulta);
  if (!q) {
    return aerolineas.slice(0, 4).map((a) => ({
      clave: `aer-${a.nombre}`,
      valor: a.nombre,
      titulo: a.nombre,
      meta: plural(a.total, "vuelo", "vuelos"),
      tipo: "aerolinea" as const,
    }));
  }
  const deAerolineas = aerolineas
    .map((a) => ({ a, p: puntaje(q, a.nombre, 50) }))
    .filter((x) => x.p > 0)
    .map(({ a, p }) => ({
      p,
      s: { clave: `aer-${a.nombre}`, valor: a.nombre, titulo: a.nombre, meta: plural(a.total, "vuelo", "vuelos"), tipo: "aerolinea" as const },
    }));
  const paises = new Map<string, number>();
  for (const l of lugares) if (l.pais) paises.set(l.pais, (paises.get(l.pais) ?? 0) + l.llegadas + l.salidas);
  const dePaises = [...paises.entries()]
    .map(([pais, n]) => ({ pais, n, p: puntaje(q, pais, 30) }))
    .filter((x) => x.p > 0)
    .map(({ pais, n, p }) => ({
      p,
      s: { clave: `pais-${pais}`, valor: pais, titulo: pais, detalle: "País", meta: plural(n, "vuelo", "vuelos"), tipo: "lugar" as const },
    }));
  const deLugares = lugares
    .map((l) => ({ l, p: Math.max(puntaje(q, l.ciudad, 40), puntaje(q, l.iata, 45), ...aliasDe(l.iata).map((a) => puntaje(q, a, 35))) }))
    .filter((x) => x.p > 0)
    .map(({ l, p }) => ({
      p,
      s: {
        clave: `lug-${l.iata ?? l.ciudad}`,
        valor: l.ciudad,
        titulo: l.ciudad,
        detalle: [l.aeropuerto, l.pais].filter(Boolean).join(" · "),
        codigo: l.iata,
        meta: plural(l.salidas + l.llegadas, "vuelo", "vuelos"),
        tipo: "lugar" as const,
      },
    }));
  return [...deAerolineas, ...dePaises, ...deLugares]
    .sort((a, b) => b.p - a.p)
    .slice(0, max)
    .map((x) => x.s);
}
