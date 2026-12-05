// Texto enriquecido del constructor de sitio: un Markdown mínimo convertido
// en elementos React (nunca innerHTML). Misma sintaxis que valida el backend
// (_texto_rico_seguro en backend/app/schemas/sitio_schema.py):
//   **negrita**, *cursiva*, [texto](https://… o /ruta), listas "- " y "1. ",
//   subtítulos "## " y párrafos separados por una línea en blanco.
// Cualquier otra cosa se muestra como texto tal cual. Un enlace con una URL
// que no pase la lista blanca se pinta como texto plano.
import { Fragment, type ReactNode } from "react";
import { Link } from "react-router";
import { esRutaInterna, esUrlSegura } from "../../utils/contenidoSeguro";
import { analizarTextoRico } from "./textoRicoReglas";

const ENLACE = /\[([^\]\n]+)\]\(([^)\s]+)\)/;
const NEGRITA = /\*\*([^*\n]+)\*\*/;
const CURSIVA = /(?:^|[^*\w])[*_]([^*_\n]+)[*_](?![*\w])/;

type Coincidencia = { inicio: number; fin: number; nodo: (clave: string) => ReactNode };

function primera(texto: string): Coincidencia | null {
  const candidatos: Coincidencia[] = [];
  const enlace = ENLACE.exec(texto);
  if (enlace) {
    const [completo, etiqueta, url] = enlace;
    candidatos.push({
      inicio: enlace.index,
      fin: enlace.index + completo.length,
      nodo: (k) => <EnlaceRico key={k} url={url} texto={etiqueta} />,
    });
  }
  const negrita = NEGRITA.exec(texto);
  if (negrita) {
    candidatos.push({
      inicio: negrita.index,
      fin: negrita.index + negrita[0].length,
      nodo: (k) => <strong key={k} className="font-semibold">{enLinea(negrita[1], k)}</strong>,
    });
  }
  const cursiva = CURSIVA.exec(texto);
  if (cursiva) {
    // El grupo puede incluir el carácter anterior (inicio de palabra).
    const desfase = cursiva[0].length - cursiva[1].length - 2;
    candidatos.push({
      inicio: cursiva.index + desfase,
      fin: cursiva.index + cursiva[0].length,
      nodo: (k) => <em key={k}>{enLinea(cursiva[1], k)}</em>,
    });
  }
  if (candidatos.length === 0) return null;
  return candidatos.sort((a, b) => a.inicio - b.inicio)[0];
}

function EnlaceRico({ url, texto }: { url: string; texto: string }) {
  const clase = "font-medium text-primary underline underline-offset-4 decoration-primary/40 hover:decoration-primary";
  if (!esUrlSegura(url) || !url.trim()) return <>{texto}</>;
  if (esRutaInterna(url)) {
    return (
      <Link to={url} className={clase}>
        {texto}
      </Link>
    );
  }
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className={clase}>
      {texto}
    </a>
  );
}

/** Negrita, cursiva y enlaces dentro de una línea. */
function enLinea(texto: string, prefijo = "i"): ReactNode[] {
  const nodos: ReactNode[] = [];
  let resto = texto;
  let n = 0;
  while (resto) {
    const m = primera(resto);
    if (!m) {
      nodos.push(resto);
      break;
    }
    if (m.inicio > 0) nodos.push(resto.slice(0, m.inicio));
    nodos.push(m.nodo(`${prefijo}-${n++}`));
    resto = resto.slice(m.fin);
  }
  return nodos;
}

/** Pinta texto enriquecido como elementos React. */
export function TextoRico({ texto, className = "" }: { texto: string; className?: string }) {
  const bloques = analizarTextoRico(texto);
  if (bloques.length === 0) return null;
  return (
    <div className={`space-y-4 text-base leading-relaxed ${className}`}>
      {bloques.map((b, i) => {
        const k = `b${i}`;
        if (b.tipo === "subtitulo") {
          return (
            <h3 key={k} className="pt-2 text-xl font-bold tracking-tight text-foreground">
              {enLinea(b.texto, k)}
            </h3>
          );
        }
        if (b.tipo === "lista") {
          const Lista = b.ordenada ? "ol" : "ul";
          return (
            <Lista key={k} className={`space-y-1.5 pl-5 ${b.ordenada ? "list-decimal" : "list-disc"} marker:text-primary`}>
              {b.items.map((item, j) => (
                <li key={j}>{enLinea(item, `${k}-${j}`)}</li>
              ))}
            </Lista>
          );
        }
        return (
          <p key={k}>
            {b.lineas.map((l, j) => (
              <Fragment key={j}>
                {j > 0 && <br />}
                {enLinea(l, `${k}-${j}`)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}

