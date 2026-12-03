import { useId, type ReactNode } from "react";
import { Link } from "react-router";
import { ChevronDown } from "lucide-react";
import { resolverUrlImagen } from "../../context/sitioIdentidad";
import { esRutaInterna } from "../../utils/contenidoSeguro";
import { useSeccion } from "./contextoSeccion";
import { IconoSeccion } from "./iconosSeccion";
import { BOTON, columnasDe, lista, txt, urlValida, type Datos } from "./utilSecciones";

// Secciones genéricas de las páginas creadas en el panel ("Sitio web").
// Todo el contenido llega como texto plano y React lo escapa: nunca se usa
// dangerouslySetInnerHTML. Las URL se vuelven a revisar aquí (además del
// backend): una que no sea http(s) o ruta del sitio simplemente no se pinta.
//
// El fondo, el espaciado y el ancho los pone la envoltura de RenderSecciones
// (diseño por sección); aquí solo va la composición del bloque, que lee la
// alineación y la variante del contexto.

export function Enlace({ url, className, children }: { url: string; className?: string; children: ReactNode }) {
  if (esRutaInterna(url)) {
    return (
      <Link to={url} className={className}>
        {children}
      </Link>
    );
  }
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className={className}>
      {children}
    </a>
  );
}

export function TituloSeccion({ id, children }: { id: string; children: ReactNode }) {
  const { centrado } = useSeccion();
  return (
    <h2
      id={id}
      className={`mb-6 text-balance text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl ${centrado ? "text-center" : ""}`}
    >
      {children}
    </h2>
  );
}

export function Contenedor({ children, titulo, idTitulo }: { children: ReactNode; titulo?: string; idTitulo: string }) {
  return (
    <section aria-labelledby={titulo ? idTitulo : undefined}>
      {titulo && <TituloSeccion id={idTitulo}>{titulo}</TituloSeccion>}
      {children}
    </section>
  );
}

export function SeccionTexto({ datos }: { datos: Datos }) {
  const id = useId();
  const { centrado } = useSeccion();
  const parrafos = lista<unknown>(datos.parrafos).map(txt).filter(Boolean);
  if (!txt(datos.titulo) && parrafos.length === 0) return null;
  return (
    <Contenedor titulo={txt(datos.titulo)} idTitulo={id}>
      <div className={`max-w-3xl space-y-4 text-base leading-relaxed text-foreground/85 ${centrado ? "mx-auto text-center" : ""}`}>
        {parrafos.map((p, i) => (
          <p key={i} className="whitespace-pre-line">
            {p}
          </p>
        ))}
      </div>
    </Contenedor>
  );
}

export function SeccionImagenTexto({ datos }: { datos: Datos }) {
  const id = useId();
  const { centrado } = useSeccion();
  const imagen = urlValida(datos.imagen_url);
  const botonUrl = urlValida(datos.boton_url);
  const botonTexto = txt(datos.boton_texto);
  const derecha = datos.lado === "derecha";
  if (!imagen && !txt(datos.titulo) && !txt(datos.texto)) return null;
  return (
    <section aria-labelledby={txt(datos.titulo) ? id : undefined}>
      <div className="grid items-center gap-8 md:grid-cols-2 md:gap-12">
        {imagen && (
          <img
            src={resolverUrlImagen(imagen)}
            alt={txt(datos.alt)}
            loading="lazy"
            decoding="async"
            className={`aspect-[4/3] w-full rounded-3xl object-cover ${derecha ? "md:order-last" : ""}`}
          />
        )}
        <div className={`${imagen ? "" : "md:col-span-2 max-w-3xl"} ${centrado ? "text-center md:text-left" : ""}`}>
          {txt(datos.titulo) && (
            <h2 id={id} className="text-balance text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">
              {txt(datos.titulo)}
            </h2>
          )}
          {txt(datos.texto) && (
            <p className="mt-4 whitespace-pre-line text-base leading-relaxed text-foreground/85">{txt(datos.texto)}</p>
          )}
          {botonTexto && botonUrl && (
            <Enlace url={botonUrl} className={`${BOTON} mt-6`}>
              {botonTexto}
            </Enlace>
          )}
        </div>
      </div>
    </section>
  );
}

export function SeccionLlamadoAccion({ datos }: { datos: Datos }) {
  const id = useId();
  const botonUrl = urlValida(datos.boton_url);
  const botonTexto = txt(datos.boton_texto);
  if (!txt(datos.titulo) && !txt(datos.texto) && !(botonTexto && botonUrl)) return null;
  return (
    <section aria-labelledby={txt(datos.titulo) ? id : undefined}>
      <div className="rounded-3xl border border-border bg-gradient-to-br from-primary/10 via-card to-[var(--gold)]/10 px-6 py-10 text-center sm:px-12">
        {txt(datos.titulo) && (
          <h2 id={id} className="text-balance text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">
            {txt(datos.titulo)}
          </h2>
        )}
        {txt(datos.texto) && (
          <p className="mx-auto mt-3 max-w-2xl whitespace-pre-line text-base text-foreground/80">{txt(datos.texto)}</p>
        )}
        {botonTexto && botonUrl && (
          <Enlace url={botonUrl} className={`${BOTON} mt-6`}>
            {botonTexto}
          </Enlace>
        )}
      </div>
    </section>
  );
}

export function SeccionPreguntas({ datos }: { datos: Datos }) {
  const id = useId();
  const { centrado } = useSeccion();
  const items = lista<Datos>(datos.items).filter((i) => txt(i?.pregunta) && txt(i?.respuesta));
  if (items.length === 0) return null;
  return (
    <Contenedor titulo={txt(datos.titulo) || "Preguntas frecuentes"} idTitulo={id}>
      <div className={`max-w-3xl divide-y divide-border rounded-2xl border border-border bg-card ${centrado ? "mx-auto" : ""}`}>
        {items.map((item, i) => (
          // <details> nativo: se abre con teclado y lectores de pantalla sin JavaScript extra.
          <details key={i} className="group px-5 py-4">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-md font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 [&::-webkit-details-marker]:hidden">
              {txt(item.pregunta)}
              <ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180" />
            </summary>
            <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-foreground/80">{txt(item.respuesta)}</p>
          </details>
        ))}
      </div>
    </Contenedor>
  );
}

export function SeccionTarjetas({ datos }: { datos: Datos }) {
  const id = useId();
  const { centrado, variante } = useSeccion();
  const items = lista<Datos>(datos.items).filter((i) => txt(i?.titulo));
  if (items.length === 0) return null;
  return (
    <Contenedor titulo={txt(datos.titulo)} idTitulo={id}>
      <ul className={`grid gap-5 ${columnasDe(variante)}`}>
        {items.map((item, i) => {
          const imagen = urlValida(item.imagen_url);
          const url = urlValida(item.url);
          const contenido = (
            <>
              {imagen && (
                <img
                  src={resolverUrlImagen(imagen)}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="aspect-[16/10] w-full object-cover"
                />
              )}
              <div className={`p-5 ${centrado ? "text-center" : ""}`}>
                {!imagen && txt(item.icono) && (
                  <span
                    className={`mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary ${centrado ? "mx-auto" : ""}`}
                  >
                    <IconoSeccion nombre={item.icono} className="h-5 w-5" />
                  </span>
                )}
                <h3 className="text-lg font-bold text-foreground">{txt(item.titulo)}</h3>
                {txt(item.texto) && <p className="mt-2 whitespace-pre-line text-sm text-foreground/75">{txt(item.texto)}</p>}
              </div>
            </>
          );
          const clase =
            "block h-full overflow-hidden rounded-2xl border border-border bg-card transition-shadow duration-200 hover:shadow-[0_12px_32px_-18px_rgb(0_0_0/0.45)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50";
          return (
            <li key={i}>
              {url ? (
                <Enlace url={url} className={clase}>
                  {contenido}
                </Enlace>
              ) : (
                <div className={clase}>{contenido}</div>
              )}
            </li>
          );
        })}
      </ul>
    </Contenedor>
  );
}

export function SeccionGaleria({ datos }: { datos: Datos }) {
  const id = useId();
  const { variante } = useSeccion();
  const imagenes = lista<Datos>(datos.imagenes)
    .map((i) => ({ url: urlValida(i?.url), alt: txt(i?.alt) }))
    .filter((i) => i.url);
  if (imagenes.length === 0) return null;
  const mosaico = variante === "mosaico" && imagenes.length >= 3;
  return (
    <Contenedor titulo={txt(datos.titulo)} idTitulo={id}>
      <ul className={`grid grid-cols-2 gap-3 sm:grid-cols-3 ${mosaico ? "auto-rows-[minmax(0,1fr)]" : "lg:grid-cols-4"}`}>
        {imagenes.map((img, i) => (
          <li key={i} className={mosaico && i === 0 ? "col-span-2 row-span-2" : ""}>
            <img
              src={resolverUrlImagen(img.url)}
              alt={img.alt}
              loading="lazy"
              decoding="async"
              className="aspect-square h-full w-full rounded-2xl object-cover"
            />
          </li>
        ))}
      </ul>
    </Contenedor>
  );
}
