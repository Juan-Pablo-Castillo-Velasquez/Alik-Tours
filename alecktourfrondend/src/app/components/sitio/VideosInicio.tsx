import VideosPromocionales from "../comunidad/VideosPromocionales";

/** Bloque "Videos de la agencia" del inicio, con título y subtítulo editables. */
export default function VideosInicio({ datos }: { datos: Record<string, unknown> }) {
  const titulo = typeof datos.titulo === "string" && datos.titulo.trim() ? datos.titulo : undefined;
  const subtitulo = typeof datos.subtitulo === "string" && datos.subtitulo.trim() ? datos.subtitulo : undefined;
  return <VideosPromocionales inicio titulo={titulo} subtitulo={subtitulo} />;
}
