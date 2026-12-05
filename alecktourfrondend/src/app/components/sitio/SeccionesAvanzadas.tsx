import { useEffect, useId, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { AlertTriangle, CheckCircle2, Loader2, MapPin, Quote } from "lucide-react";
import { resolverUrlImagen } from "../../context/sitioIdentidad";
import { contactoService } from "../../services/contacto.service";
import { useSeccion } from "./contextoSeccion";
import { cargarCatalogo, elegirDestacados, formatoPrecio, type FuenteCatalogo, type ItemCatalogo } from "./catalogoDestacados";
import { esMapaValido, urlInsercionVideo } from "./insercionesSeguras";
import { Contenedor, Enlace } from "./SeccionesGenericas";
import { BOTON, BOTON_SECUNDARIO, columnasDe, lista, txt, urlValida, type Datos } from "./utilSecciones";
import { TextoRico } from "./textoRico";

// Bloques del constructor avanzado. Mismas reglas que SeccionesGenericas:
// texto plano escapado por React, URLs revisadas otra vez al pintar y
// nada de HTML libre. Lo que solo debe ver el admin (avisos de bloques sin
// configurar) aparece únicamente dentro del editor visual.

export function AvisoEditor({ children }: { children: string }) {
  const { editor } = useSeccion();
  if (!editor) return null;
  return (
    <p className="flex items-start gap-2 rounded-xl border border-dashed border-[var(--gold)] bg-[var(--gold)]/10 px-4 py-3 text-sm text-foreground">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--gold)]" aria-hidden="true" />
      {children}
    </p>
  );
}

// ─── Portada ──────────────────────────────────────────────────────────────

export function SeccionHero({ datos }: { datos: Datos }) {
  const id = useId();
  const { centrado, variante, primera } = useSeccion();
  const Encabezado = primera ? "h1" : "h2";
  const titulo = txt(datos.titulo);
  const subtitulo = txt(datos.subtitulo);
  const imagen = urlValida(datos.imagen_url);
  const botones = [
    { texto: txt(datos.boton_texto), url: urlValida(datos.boton_url), clase: BOTON },
    { texto: txt(datos.boton2_texto), url: urlValida(datos.boton2_url), clase: BOTON_SECUNDARIO },
  ].filter((b) => b.texto && b.url);
  if (!titulo && !subtitulo && !imagen) return <AvisoEditor>Escribe el título de la portada.</AvisoEditor>;

  // Variante "fondo": la imagen va de fondo en la envoltura (RenderSecciones).
  const conFondo = variante === "fondo";
  const texto = (
    <div className={`${centrado || conFondo ? "mx-auto text-center" : ""} ${conFondo ? "max-w-3xl py-10 sm:py-16" : "max-w-xl"}`}>
      {titulo && (
        <Encabezado
          id={id}
          className="text-balance text-4xl font-extrabold leading-[1.05] tracking-[-0.03em] text-foreground sm:text-5xl lg:text-6xl"
        >
          {titulo}
        </Encabezado>
      )}
      {subtitulo && (
        <p className="mt-5 text-pretty text-lg leading-relaxed text-muted-foreground sm:text-xl">{subtitulo}</p>
      )}
      {botones.length > 0 && (
        <div className={`mt-8 flex flex-wrap gap-3 ${centrado || conFondo ? "justify-center" : ""}`}>
          {botones.map((b) => (
            <Enlace key={b.texto} url={b.url} className={b.clase}>
              {b.texto}
            </Enlace>
          ))}
        </div>
      )}
    </div>
  );
  if (conFondo || !imagen) {
    return <section aria-labelledby={titulo ? id : undefined}>{texto}</section>;
  }
  return (
    <section aria-labelledby={titulo ? id : undefined} className="grid items-center gap-10 md:grid-cols-[1.05fr_1fr] md:gap-14">
      {texto}
      <img
        src={resolverUrlImagen(imagen)}
        alt={txt(datos.alt)}
        // La portada suele ser lo primero que se ve: no se difiere.
        fetchPriority="high"
        decoding="async"
        className="aspect-[4/3] w-full rounded-[2rem] object-cover shadow-[0_30px_60px_-30px_rgb(0_0_0/0.45)] md:aspect-[5/6]"
      />
    </section>
  );
}

// ─── Texto ────────────────────────────────────────────────────────────────

export function SeccionTextoEnriquecido({ datos }: { datos: Datos }) {
  const id = useId();
  const { centrado } = useSeccion();
  const contenido = txt(datos.contenido);
  if (!txt(datos.titulo) && !contenido) return null;
  return (
    <Contenedor titulo={txt(datos.titulo)} idTitulo={id}>
      <TextoRico
        texto={contenido}
        className={`max-w-[68ch] text-foreground/85 ${centrado ? "mx-auto text-center [&_ol]:text-left [&_ul]:text-left" : ""}`}
      />
    </Contenedor>
  );
}

export function SeccionColumnas({ datos }: { datos: Datos }) {
  const id = useId();
  const { centrado } = useSeccion();
  const columnas = lista<Datos>(datos.columnas).filter((c) => txt(c?.titulo) || txt(c?.contenido));
  if (columnas.length === 0) return <AvisoEditor>Agrega al menos una columna con texto.</AvisoEditor>;
  const grid = columnas.length === 3 ? "md:grid-cols-3" : columnas.length === 2 ? "md:grid-cols-2" : "";
  return (
    <Contenedor titulo={txt(datos.titulo)} idTitulo={id}>
      <div className={`grid gap-8 md:gap-10 ${grid} ${centrado ? "text-center" : ""}`}>
        {columnas.map((c, i) => (
          <div key={i}>
            {txt(c.titulo) && <h3 className="mb-3 text-lg font-bold text-foreground">{txt(c.titulo)}</h3>}
            <TextoRico texto={txt(c.contenido)} className="text-foreground/80" />
          </div>
        ))}
      </div>
    </Contenedor>
  );
}

// ─── Confianza ────────────────────────────────────────────────────────────

export function SeccionTestimonios({ datos }: { datos: Datos }) {
  const id = useId();
  const { variante, editor } = useSeccion();
  const items = lista<Datos>(datos.items).filter((i) => txt(i?.nombre) && txt(i?.texto));
  const permiso = datos.permiso_confirmado === true;
  // Sin la confirmación del admin (testimonios reales y con permiso) el
  // bloque no se muestra al público.
  if (!permiso || items.length === 0) {
    if (!editor) return null;
    return (
      <AvisoEditor>
        {items.length === 0
          ? "Agrega testimonios reales de tus viajeros. Este bloque no se publica vacío."
          : "No se mostrará en el sitio hasta que confirmes que los testimonios son reales y tienes permiso para publicarlos."}
      </AvisoEditor>
    );
  }
  const destacado = variante === "destacado";
  return (
    <Contenedor titulo={txt(datos.titulo)} idTitulo={id}>
      <ul className={destacado ? "mx-auto max-w-3xl space-y-10" : `grid gap-5 ${columnasDe(items.length >= 3 ? "3" : "2")}`}>
        {items.map((t, i) => {
          const foto = urlValida(t.foto_url);
          return (
            <li key={i}>
              <figure className={destacado ? "text-center" : "flex h-full flex-col rounded-2xl border border-border bg-card p-6"}>
                <Quote className={`h-6 w-6 text-primary/70 ${destacado ? "mx-auto" : ""}`} aria-hidden="true" />
                <blockquote
                  className={`mt-3 text-pretty text-foreground ${destacado ? "text-xl leading-relaxed sm:text-2xl" : "flex-1 text-base leading-relaxed"}`}
                >
                  {txt(t.texto)}
                </blockquote>
                <figcaption className={`mt-5 flex items-center gap-3 ${destacado ? "justify-center" : ""}`}>
                  {foto && (
                    <img src={resolverUrlImagen(foto)} alt="" loading="lazy" className="h-10 w-10 rounded-full object-cover" />
                  )}
                  <span className="text-left">
                    <span className="block text-sm font-semibold text-foreground">{txt(t.nombre)}</span>
                    {txt(t.detalle) && <span className="block text-xs text-muted-foreground">{txt(t.detalle)}</span>}
                  </span>
                </figcaption>
              </figure>
            </li>
          );
        })}
      </ul>
    </Contenedor>
  );
}

// ─── Catálogo ─────────────────────────────────────────────────────────────

const FUENTES: FuenteCatalogo[] = ["paquetes", "hoteles", "vuelos"];

export function SeccionDestacados({ datos }: { datos: Datos }) {
  const id = useId();
  const { variante } = useSeccion();
  const fuente = FUENTES.includes(datos.fuente as FuenteCatalogo) ? (datos.fuente as FuenteCatalogo) : "paquetes";
  const [estado, setEstado] = useState<{ cargando: boolean; items: ItemCatalogo[] }>({ cargando: true, items: [] });

  useEffect(() => {
    let vigente = true;
    setEstado((e) => ({ ...e, cargando: true }));
    cargarCatalogo(fuente)
      .then((items) => vigente && setEstado({ cargando: false, items }))
      .catch(() => vigente && setEstado({ cargando: false, items: [] }));
    return () => {
      vigente = false;
    };
  }, [fuente]);

  const elegidos = elegirDestacados(estado.items, {
    modo: datos.modo === "seleccion" || datos.modo === "filtro" ? datos.modo : "recientes",
    destino: txt(datos.destino),
    ids: lista<number>(datos.ids).filter((n) => typeof n === "number"),
    limite: typeof datos.limite === "number" ? datos.limite : 6,
  });
  const botonUrl = urlValida(datos.boton_url);
  const botonTexto = txt(datos.boton_texto);

  if (estado.cargando) {
    return (
      <div className={`grid gap-5 ${columnasDe(variante)}`} aria-busy="true">
        {[0, 1, 2].map((i) => (
          <div key={i} className="aspect-[4/5] animate-pulse rounded-2xl bg-muted" />
        ))}
        <span className="sr-only">Cargando…</span>
      </div>
    );
  }
  if (elegidos.length === 0) {
    return <AvisoEditor>No hay elementos del catálogo que coincidan. Revisa el filtro o la selección.</AvisoEditor>;
  }
  return (
    <Contenedor titulo={txt(datos.titulo)} idTitulo={id}>
      <ul className={`grid gap-5 ${columnasDe(variante)}`}>
        {elegidos.map((item) => (
          <li key={item.id}>
            <Link
              to={item.url}
              className="group block h-full overflow-hidden rounded-2xl border border-border bg-card transition-shadow duration-200 hover:shadow-[0_16px_36px_-20px_rgb(0_0_0/0.5)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
            >
              <div className="aspect-[4/3] overflow-hidden bg-muted">
                {item.imagen && (
                  <img
                    src={resolverUrlImagen(item.imagen)}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                  />
                )}
              </div>
              <div className="p-5">
                {item.lugar && (
                  <p className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
                    <MapPin className="h-3.5 w-3.5" aria-hidden="true" /> {item.lugar}
                  </p>
                )}
                <h3 className="mt-1 text-lg font-bold leading-snug text-foreground">{item.titulo}</h3>
                {item.precio !== null && item.precio > 0 && (
                  <p className="mt-3 text-sm text-muted-foreground">
                    Desde <span className="text-base font-bold tabular-nums text-foreground">{formatoPrecio(item.precio)}</span>
                  </p>
                )}
              </div>
            </Link>
          </li>
        ))}
      </ul>
      {botonTexto && botonUrl && (
        <div className="mt-8 text-center">
          <Enlace url={botonUrl} className={BOTON_SECUNDARIO}>
            {botonTexto}
          </Enlace>
        </div>
      )}
    </Contenedor>
  );
}

// ─── Contacto ─────────────────────────────────────────────────────────────

const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function SeccionContacto({ datos }: { datos: Datos }) {
  const id = useId();
  const { centrado, editor } = useSeccion();
  const asuntoFijo = txt(datos.asunto);
  const [form, setForm] = useState({ nombre: "", correo: "", asunto: asuntoFijo, mensaje: "" });
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [estado, setEstado] = useState<"listo" | "enviando" | "enviado" | "error">("listo");

  function validar() {
    const e: Record<string, string> = {};
    if (form.nombre.trim().length < 2) e.nombre = "Escribe tu nombre.";
    if (!CORREO.test(form.correo.trim())) e.correo = "Escribe un correo válido, por ejemplo nombre@correo.com.";
    if (form.asunto.trim().length < 3) e.asunto = "Cuéntanos el tema en pocas palabras.";
    if (form.mensaje.trim().length < 10) e.mensaje = "El mensaje debe tener al menos 10 caracteres.";
    return e;
  }

  async function enviar(ev: FormEvent) {
    ev.preventDefault();
    if (editor) return; // En el editor el formulario es solo de muestra.
    const e = validar();
    setErrores(e);
    if (Object.keys(e).length) return;
    setEstado("enviando");
    try {
      await contactoService.enviar({
        nombre: form.nombre.trim(),
        correo: form.correo.trim(),
        asunto: form.asunto.trim(),
        mensaje: form.mensaje.trim(),
      });
      setEstado("enviado");
    } catch {
      setEstado("error");
    }
  }

  const campo = "w-full rounded-xl border border-border bg-card px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50";
  const etiqueta = "mb-1.5 block text-sm font-medium text-foreground";
  const error = (k: string) =>
    errores[k] ? (
      <p id={`${id}-${k}-error`} className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">
        {errores[k]}
      </p>
    ) : null;
  const describe = (k: string) => (errores[k] ? `${id}-${k}-error` : undefined);

  return (
    <Contenedor titulo={txt(datos.titulo)} idTitulo={id}>
      <div className={`max-w-2xl ${centrado ? "mx-auto" : ""}`}>
        {txt(datos.texto) && (
          <p className={`-mt-2 mb-6 text-base text-muted-foreground ${centrado ? "text-center" : ""}`}>{txt(datos.texto)}</p>
        )}
        {estado === "enviado" ? (
          <p role="status" className="flex items-start gap-3 rounded-2xl border border-border bg-card p-5 text-foreground">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
            Recibimos tu mensaje. Te responderemos al correo que nos dejaste.
          </p>
        ) : (
          <form noValidate onSubmit={enviar} className="grid gap-4 rounded-2xl border border-border bg-card p-5 sm:grid-cols-2 sm:p-6">
            <div>
              <label htmlFor={`${id}-nombre`} className={etiqueta}>Nombre</label>
              <input id={`${id}-nombre`} className={campo} autoComplete="name" maxLength={100} value={form.nombre}
                aria-invalid={!!errores.nombre} aria-describedby={describe("nombre")}
                onChange={(e) => setForm({ ...form, nombre: e.target.value })} />
              {error("nombre")}
            </div>
            <div>
              <label htmlFor={`${id}-correo`} className={etiqueta}>Correo</label>
              <input id={`${id}-correo`} type="email" className={campo} autoComplete="email" maxLength={150} value={form.correo}
                aria-invalid={!!errores.correo} aria-describedby={describe("correo")}
                onChange={(e) => setForm({ ...form, correo: e.target.value })} />
              {error("correo")}
            </div>
            {!asuntoFijo && (
              <div className="sm:col-span-2">
                <label htmlFor={`${id}-asunto`} className={etiqueta}>Asunto</label>
                <input id={`${id}-asunto`} className={campo} maxLength={150} value={form.asunto}
                  aria-invalid={!!errores.asunto} aria-describedby={describe("asunto")}
                  onChange={(e) => setForm({ ...form, asunto: e.target.value })} />
                {error("asunto")}
              </div>
            )}
            <div className="sm:col-span-2">
              <label htmlFor={`${id}-mensaje`} className={etiqueta}>Mensaje</label>
              <textarea id={`${id}-mensaje`} rows={4} className={campo} maxLength={2000} value={form.mensaje}
                aria-invalid={!!errores.mensaje} aria-describedby={describe("mensaje")}
                onChange={(e) => setForm({ ...form, mensaje: e.target.value })} />
              {error("mensaje")}
            </div>
            {estado === "error" && (
              <p role="alert" className="text-sm text-red-600 sm:col-span-2 dark:text-red-400">
                No pudimos enviar tu mensaje. Revisa tu conexión e inténtalo de nuevo.
              </p>
            )}
            <div className="sm:col-span-2">
              <button type="submit" className={BOTON} disabled={estado === "enviando"}>
                {estado === "enviando" && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
                {estado === "enviando" ? "Enviando…" : txt(datos.boton_texto) || "Enviar mensaje"}
              </button>
            </div>
          </form>
        )}
      </div>
    </Contenedor>
  );
}

// ─── Mapa y video ─────────────────────────────────────────────────────────

export function SeccionMapa({ datos }: { datos: Datos }) {
  const id = useId();
  const url = txt(datos.url);
  if (!url || !esMapaValido(url)) return <AvisoEditor>Pega el enlace para insertar de Google Maps u OpenStreetMap.</AvisoEditor>;
  const titulo = txt(datos.titulo);
  return (
    <Contenedor titulo={titulo} idTitulo={id}>
      <div className={`overflow-hidden rounded-3xl border border-border bg-muted ${datos.alto === "alto" ? "h-[520px]" : "h-[360px]"}`}>
        <iframe
          src={url}
          title={titulo || txt(datos.descripcion) || "Mapa de ubicación"}
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          // Sin permisos extra: el mapa no puede navegar la página ni abrir ventanas emergentes.
          sandbox="allow-scripts allow-same-origin"
          className="h-full w-full border-0"
        />
      </div>
      {txt(datos.descripcion) && <p className="mt-3 text-sm text-muted-foreground">{txt(datos.descripcion)}</p>}
    </Contenedor>
  );
}

export function SeccionVideo({ datos }: { datos: Datos }) {
  const id = useId();
  const { centrado } = useSeccion();
  const embed = urlInsercionVideo(txt(datos.url));
  if (!embed) return <AvisoEditor>Pega el enlace de un video de YouTube o Vimeo.</AvisoEditor>;
  const titulo = txt(datos.titulo);
  return (
    <Contenedor titulo={titulo} idTitulo={id}>
      <div className={`max-w-4xl ${centrado ? "mx-auto" : ""}`}>
        <div className="aspect-video overflow-hidden rounded-3xl bg-black shadow-[0_24px_48px_-28px_rgb(0_0_0/0.6)]">
          <iframe
            src={embed}
            title={titulo || "Video"}
            loading="lazy"
            allow="encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            sandbox="allow-scripts allow-same-origin allow-presentation"
            className="h-full w-full border-0"
          />
        </div>
        {txt(datos.descripcion) && (
          <p className={`mt-4 text-base text-muted-foreground ${centrado ? "text-center" : ""}`}>{txt(datos.descripcion)}</p>
        )}
      </div>
    </Contenedor>
  );
}

// ─── Estructura ───────────────────────────────────────────────────────────

const ALTO_SEPARADOR: Record<string, string> = { pequeno: "h-4", mediano: "h-10", grande: "h-20" };

export function SeccionSeparador({ datos }: { datos: Datos }) {
  const alto = ALTO_SEPARADOR[txt(datos.tamano)] ?? ALTO_SEPARADOR.mediano;
  if (datos.forma === "espacio") return <div className={alto} aria-hidden="true" />;
  return (
    <div className={`flex items-center ${alto}`} aria-hidden="true">
      <hr className="w-full border-0 border-t border-border" />
    </div>
  );
}
