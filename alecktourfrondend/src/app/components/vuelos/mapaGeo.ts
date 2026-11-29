/**
 * Geometría del mapa de rutas (se carga aparte, solo cuando hace falta):
 * proyecta los países del mundo y la ruta en un rectángulo del tamaño del
 * mapa, encuadrando origen y destino con margen.
 */
import { geoGraticule10, geoMercator, geoPath } from "d3-geo";
import type { FeatureCollection, Geometry } from "geojson";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import mundo from "world-atlas/countries-110m.json";

const topo = mundo as unknown as Topology<{ countries: GeometryCollection }>;
const paises = feature(topo, topo.objects.countries) as FeatureCollection<Geometry>;

export interface Escena {
  paises: string;
  reticula: string;
  arco: string;
  a: [number, number];
  b: [number, number];
}

type Punto = { lat: number; lon: number };

export function escena(origen: Punto, destino: Punto, ancho: number, alto: number): Escena {
  // Caja que contiene los dos puntos, con margen y un tamaño mínimo para que
  // una ruta corta (Bogotá–Medellín) no quede como un zoom a un pueblo.
  const lonMin = Math.min(origen.lon, destino.lon);
  const lonMax = Math.max(origen.lon, destino.lon);
  const latMin = Math.min(origen.lat, destino.lat);
  const latMax = Math.max(origen.lat, destino.lat);
  const spanLon = Math.max(lonMax - lonMin, 9);
  const spanLat = Math.max(latMax - latMin, 6);
  const cLon = (lonMin + lonMax) / 2;
  const cLat = (latMin + latMax) / 2;
  const mLon = spanLon * 0.45;
  const mLat = spanLat * 0.55;
  const caja = {
    type: "Feature" as const,
    properties: {},
    geometry: {
      type: "MultiPoint" as const,
      coordinates: [
        [cLon - spanLon / 2 - mLon, Math.max(-80, cLat - spanLat / 2 - mLat)],
        [cLon + spanLon / 2 + mLon, Math.min(80, cLat + spanLat / 2 + mLat)],
      ],
    },
  };
  const proyeccion = geoMercator()
    .fitExtent(
      [
        [16, 16],
        [ancho - 16, alto - 16],
      ],
      caja,
    )
    .clipExtent([
      [-10, -10],
      [ancho + 10, alto + 10],
    ]);
  const ruta = geoPath(proyeccion);
  const a = proyeccion([origen.lon, origen.lat]) as [number, number];
  const b = proyeccion([destino.lon, destino.lat]) as [number, number];

  // Arco suave en pantalla: curva hacia arriba (norte), más alta cuanto más
  // lejos están los puntos.
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const d = Math.hypot(dx, dy) || 1;
  let nx = -dy / d;
  let ny = dx / d;
  if (ny > 0) {
    nx = -nx;
    ny = -ny;
  }
  const curva = Math.min(d * 0.28, 120);
  const cx = (a[0] + b[0]) / 2 + nx * curva;
  const cy = (a[1] + b[1]) / 2 + ny * curva;

  return {
    paises: ruta(paises) ?? "",
    reticula: ruta(geoGraticule10()) ?? "",
    arco: `M${a[0]},${a[1]} Q${cx},${cy} ${b[0]},${b[1]}`,
    a,
    b,
  };
}
