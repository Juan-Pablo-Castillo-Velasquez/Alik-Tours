// Mapas y videos insertados: solo proveedores conocidos y por URL validada.
// Espejo de _MAPA_* , _YOUTUBE y _VIMEO en backend/app/schemas/sitio_schema.py.

const MAPA_GOOGLE = /^https:\/\/www\.google\.com\/maps\/embed\?pb=[A-Za-z0-9!.%_\-:,+*]{10,2000}$/;
const MAPA_GOOGLE_Q = /^https:\/\/(www\.|maps\.)?google\.com\/maps\?(?:[A-Za-z0-9=&.,%_\-+]*&)?output=embed(?:&[A-Za-z0-9=&.,%_\-+]*)?$/;
const MAPA_OSM = /^https:\/\/www\.openstreetmap\.org\/export\/embed\.html\?[A-Za-z0-9=&.,%_-]{5,500}$/;
const YOUTUBE =
  /^https:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})(?:[?&][A-Za-z0-9=&_%.-]*)?$/;
const VIMEO = /^https:\/\/(?:www\.|player\.)?vimeo\.com\/(?:video\/)?(\d{5,12})(?:[?/][A-Za-z0-9=&_%.-]*)?$/;

export function esMapaValido(url: string): boolean {
  const u = url.trim();
  return MAPA_GOOGLE.test(u) || MAPA_GOOGLE_Q.test(u) || MAPA_OSM.test(u);
}

/** Dirección para el iframe del video, o "" si la URL no es de YouTube/Vimeo. */
export function urlInsercionVideo(url: string): string {
  const u = url.trim();
  const yt = YOUTUBE.exec(u);
  if (yt) return `https://www.youtube-nocookie.com/embed/${yt[1]}`;
  const vimeo = VIMEO.exec(u);
  if (vimeo) return `https://player.vimeo.com/video/${vimeo[1]}?dnt=1`;
  return "";
}

/** Si pegan el código <iframe ...> completo, toma solo su src. */
export function extraerSrcIframe(texto: string): string {
  const m = /<iframe[^>]*\ssrc=["']([^"']+)["']/i.exec(texto);
  return (m ? m[1] : texto).replace(/&amp;/g, "&").trim();
}
