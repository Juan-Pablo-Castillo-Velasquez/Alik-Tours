import { useId, type ReactNode } from "react";
import { Link } from "react-router";
import { ChevronDown } from "lucide-react";
import { resolverUrlImagen } from "../../context/sitioIdentidad";
import { esRutaInterna, esUrlSegura } from "../../utils/contenidoSeguro";

// Secciones genéricas de las páginas creadas en el panel ("Sitio web").
// Todo el contenido llega como texto plano y React lo escapa: nunca se usa
// dangerouslySetInnerHTML. Las URL se vuelven a revisar aquí (además del
// backend): una que no sea http(s) o ruta del sitio simplemente no se pinta.

type Datos = Record<string, unknown>;

const txt = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const lista = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const urlValida = (v: unknown): string => {
  const url = txt(v);
  return url && esUrlSegura(url) ? url : "";
};

function Enlace({ url, className, children }: { url: string; className?: string; children: ReactNode }) {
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

const BOTON =
  "inline-flex items-center justify-center rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2";

function Contenedor({ children, titulo, idTitulo }: { children: ReactNode; titulo?: string; idTitulo: string }) {
  return (
    <section className="mx-auto max-w-6xl px-4 py-12 sm:py-16" aria-labelledby={titulo ? idTitulo : undefined}>
      {titulo && (
        <h2 id={idTitulo} className="mb-6 text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">
          {titulo}
        </h2>
      )}
      {children}
    </section>
  );
}

export function SeccionTexto({ datos }: { datos: Datos }) {
  const id = useId();
  const parrafos = lista<unknown>(datos.parrafos).map(txt).filter(Boolean);
  if (!txt(datos.titulo) && parrafos.length === 0) return null;
  return (
    <Contenedor titulo={txt(datos.titulo)} idTitulo={id}>
      <div className="max-w-3xl space-y-4 text-base leading-relaxed text-foreground/85">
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
  const imagen = urlValida(datos.imagen_url);
  const botonUrl = urlValida(datos.boton_url);
  const botonTexto = txt(datos.boton_texto);
  const derecha = datos.lado === "derecha";
  if (!imagen && !txt(datos.titulo) && !txt(datos.texto)) return null;
  return (
    <section className="mx-auto max-w-6xl px-4 py-12 sm:py-16" aria-labelledby={txt(datos.titulo) ? id : undefined}>
      <div className="grid items-center gap-8 md:grid-cols-2">
        {imagen && (
          <img
            src={resolverUrlImagen(imagen)}
            alt={txt(datos.alt)}
            loading="lazy"
            decoding="async"
            className={`aspect-[4/3] w-full rounded-3xl object-cover ${derecha ? "md:order-last" : ""}`}
          />
        )}
        <div className={imagen ? "" : "md:col-span-2 max-w-3xl"}>
          {txt(datos.titulo) && (
            <h2 id={id} className="text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">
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
    <section className="mx-auto max-w-6xl px-4 py-12" aria-labelledby={txt(datos.titulo) ? id : undefined}>
      <div className="rounded-3xl border border-border bg-gradient-to-br from-primary/10 via-card to-[var(--gold)]/10 px-6 py-10 text-center sm:px-12">
        {txt(datos.titulo) && (
          <h2 id={id} className="text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">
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
  const items = lista<Datos>(datos.items).filter((i) => txt(i?.pregunta) && txt(i?.respuesta));
  if (items.length === 0) return null;
  return (
    <Contenedor titulo={txt(datos.titulo) || "Preguntas frecuentes"} idTitulo={id}>
      <div className="max-w-3xl divide-y divide-border rounded-2xl border border-border bg-card">
        {items.map((item, i) => (
          // <details> nativo: se abre con teclado y lectores de pantalla sin JavaScript extra.
          <details key={i} className="group px-5 py-4">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 rounded-md [&::-webkit-details-marker]:hidden">
              {txt(item.pregunta)}
              <ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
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
  const items = lista<Datos>(datos.items).filter((i) => txt(i?.titulo));
  if (items.length === 0) return null;
  return (
    <Contenedor titulo={txt(datos.titulo)} idTitulo={id}>
      <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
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
              <div className="p-5">
                <h3 className="text-lg font-bold text-foreground">{txt(item.titulo)}</h3>
                {txt(item.texto) && <p className="mt-2 text-sm text-foreground/75 whitespace-pre-line">{txt(item.texto)}</p>}
              </div>
            </>
          );
          const clase =
            "block h-full overflow-hidden rounded-2xl border border-border bg-card transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50";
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
  const imagenes = lista<Datos>(datos.imagenes)
    .map((i) => ({ url: urlValida(i?.url), alt: txt(i?.alt) }))
    .filter((i) => i.url);
  if (imagenes.length === 0) return null;
  return (
    <Contenedor titulo={txt(datos.titulo)} idTitulo={id}>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {imagenes.map((img, i) => (
          <li key={i}>
            <img
              src={resolverUrlImagen(img.url)}
              alt={img.alt}
              loading="lazy"
              decoding="async"
              className="aspect-square w-full rounded-2xl object-cover"
            />
          </li>
        ))}
      </ul>
    </Contenedor>
  );
}
