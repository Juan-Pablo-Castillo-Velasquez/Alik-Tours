// Reglas del texto enriquecido (Markdown mínimo): análisis en bloques y
// validación del lado del cliente, espejo de _texto_rico_seguro del backend.
import { esUrlSegura } from "../../utils/contenidoSeguro";

export type BloqueRico =
  | { tipo: "parrafo"; lineas: string[] }
  | { tipo: "subtitulo"; texto: string }
  | { tipo: "lista"; ordenada: boolean; items: string[] };

const ITEM_LISTA = /^\s*[-*•]\s+(.*)$/;
const ITEM_NUMERADO = /^\s*\d{1,3}[.)]\s+(.*)$/;
const SUBTITULO = /^#{2,3}\s+(.*)$/;

/** Divide el texto en bloques (párrafos, listas, subtítulos). */
export function analizarTextoRico(texto: string): BloqueRico[] {
  const bloques: BloqueRico[] = [];
  const lineas = texto.replace(/\r\n?/g, "\n").split("\n");
  let parrafo: string[] = [];
  const cerrarParrafo = () => {
    if (parrafo.length) bloques.push({ tipo: "parrafo", lineas: parrafo });
    parrafo = [];
  };
  for (const linea of lineas) {
    const vineta = ITEM_LISTA.exec(linea);
    const numero = ITEM_NUMERADO.exec(linea);
    const subtitulo = SUBTITULO.exec(linea);
    if (!linea.trim()) {
      cerrarParrafo();
    } else if (subtitulo) {
      cerrarParrafo();
      bloques.push({ tipo: "subtitulo", texto: subtitulo[1].trim() });
    } else if (vineta || numero) {
      cerrarParrafo();
      const ordenada = !vineta;
      const contenido = (vineta ?? numero)![1].trim();
      const ultimo = bloques[bloques.length - 1];
      if (ultimo?.tipo === "lista" && ultimo.ordenada === ordenada) ultimo.items.push(contenido);
      else bloques.push({ tipo: "lista", ordenada, items: [contenido] });
    } else {
      // Una línea normal justo después de una lista empieza un párrafo nuevo.
      parrafo.push(linea.trim());
    }
  }
  cerrarParrafo();
  return bloques;
}

/** Validación del lado del cliente, espejo del backend. */
export function errorTextoRico(texto: string): string | null {
  if (/<\s*[a-zA-Z!/?]/.test(texto)) return "No se permite HTML: usa los botones de formato.";
  if (/!\[[^\]\n]*\]\(/.test(texto)) return "Las imágenes van en su propio bloque, no dentro del texto.";
  const enlaces = texto.matchAll(/\[([^\]\n]*)\]\(([^)\n]*)\)/g);
  for (const [, etiqueta, url] of enlaces) {
    if (!etiqueta.trim() || !url.trim()) return "Cada enlace necesita texto y dirección: [texto](https://…).";
    if (!esUrlSegura(url)) return "Enlace inválido: usa https://… o una ruta del sitio que empiece por /.";
  }
  return null;
}
