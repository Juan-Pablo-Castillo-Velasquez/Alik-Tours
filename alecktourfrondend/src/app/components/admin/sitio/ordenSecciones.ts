// Reordenamiento de secciones del editor de páginas ("Sitio web").

/** Devuelve una copia con el elemento `indice` movido `delta` posiciones
 * (-1 sube, +1 baja). Fuera de rango devuelve la misma lista. */
export function moverSeccion<T>(lista: T[], indice: number, delta: number): T[] {
  const destino = indice + delta;
  if (indice < 0 || indice >= lista.length || destino < 0 || destino >= lista.length) return lista;
  const copia = [...lista];
  const [movido] = copia.splice(indice, 1);
  copia.splice(destino, 0, movido);
  return copia;
}

/** Dirección pública de una página del sitio. */
export function urlPublica(p: { slug: string; es_inicio: boolean }): string {
  return p.es_inicio ? "/" : `/p/${p.slug}`;
}
