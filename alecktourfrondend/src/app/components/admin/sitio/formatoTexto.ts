// Botones de formato del campo de texto enriquecido: envuelven la selección
// en la sintaxis de Markdown mínimo que admite el backend.

export type Formato = "negrita" | "cursiva" | "enlace" | "lista" | "numerada" | "subtitulo";

/** Aplica un formato a la selección de un textarea (devuelve texto y nueva selección). */
export function aplicarFormato(
  texto: string,
  inicio: number,
  fin: number,
  formato: Formato,
): { texto: string; inicio: number; fin: number } {
  const elegido = texto.slice(inicio, fin);
  const envolver = (antes: string, despues: string, relleno: string) => {
    const cuerpo = elegido || relleno;
    const nuevo = `${texto.slice(0, inicio)}${antes}${cuerpo}${despues}${texto.slice(fin)}`;
    return { texto: nuevo, inicio: inicio + antes.length, fin: inicio + antes.length + cuerpo.length };
  };
  if (formato === "negrita") return envolver("**", "**", "texto en negrita");
  if (formato === "cursiva") return envolver("*", "*", "texto en cursiva");
  if (formato === "enlace") {
    const cuerpo = elegido || "texto del enlace";
    const nuevo = `${texto.slice(0, inicio)}[${cuerpo}](https://)${texto.slice(fin)}`;
    const url = inicio + cuerpo.length + 3;
    return { texto: nuevo, inicio: url, fin: url + 8 };
  }
  // Formatos de línea: se aplican a cada línea de la selección.
  const desde = texto.lastIndexOf("\n", inicio - 1) + 1;
  const hastaSalto = texto.indexOf("\n", fin);
  const hasta = hastaSalto === -1 ? texto.length : hastaSalto;
  const lineas = texto.slice(desde, hasta).split("\n");
  const marcadas = lineas.map((l, i) => {
    const limpia = l.replace(/^(\s*([-*•]|\d{1,3}[.)])\s+|#{2,3}\s+)/, "");
    if (formato === "lista") return `- ${limpia}`;
    if (formato === "numerada") return `${i + 1}. ${limpia}`;
    return `## ${limpia}`;
  });
  const bloque = marcadas.join("\n");
  return { texto: `${texto.slice(0, desde)}${bloque}${texto.slice(hasta)}`, inicio: desde, fin: desde + bloque.length };
}

