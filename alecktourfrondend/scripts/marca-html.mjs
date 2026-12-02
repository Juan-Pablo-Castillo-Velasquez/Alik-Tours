// Nombre de la agencia en el HTML estático (index.html), resuelto en el
// build con VITE_NOMBRE_SITIO (por defecto "Alik Tours").
//
// - %NOMBRE_SITIO% se reemplaza por el nombre (escapado para HTML).
// - Lo que va entre <!--marca-por-defecto--> y <!--/marca-por-defecto-->
//   son datos de la agencia por defecto (RNT, teléfono, fundador, JSON-LD):
//   se publican solo si el build es de esa agencia. Con otro nombre se
//   quitan, para no mostrar datos legales ajenos.
//
// Limitación: es HTML estático. Lo que el admin cambie después en "Sitio
// web" solo se ve cuando la app carga (sitioIdentidad.ts actualiza título,
// metas y manifest desde /api/sitio). Los rastreadores que no ejecutan JS
// y las vistas previas de enlaces (WhatsApp, Facebook) ven el nombre del
// build: para cambiarlo ahí hay que volver a construir con la variable.
export const NOMBRE_POR_DEFECTO = "Alik Tours";

export function nombreDelBuild(env = {}) {
  return (env.VITE_NOMBRE_SITIO ?? "").trim() || NOMBRE_POR_DEFECTO;
}

function escaparHtml(texto) {
  return texto.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function aplicarMarcaHtml(html, nombre) {
  const esPorDefecto = nombre === NOMBRE_POR_DEFECTO;
  const sinBloques = esPorDefecto
    ? html.replace(/<!--\/?marca-por-defecto-->\n?/g, "")
    : html.replace(/<!--marca-por-defecto-->[\s\S]*?<!--\/marca-por-defecto-->\n?/g, "");
  return sinBloques.split("%NOMBRE_SITIO%").join(escaparHtml(nombre));
}

/** Plugin de Vite: aplica la marca a index.html en dev y en build. */
export function marcaHtml() {
  let nombre = NOMBRE_POR_DEFECTO;
  return {
    name: "marca-html",
    configResolved(config) {
      nombre = nombreDelBuild({ ...config.env, ...process.env });
    },
    transformIndexHtml(html) {
      return aplicarMarcaHtml(html, nombre);
    },
  };
}
