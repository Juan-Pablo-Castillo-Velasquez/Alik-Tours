import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type TouchEvent } from "react";
import { ChevronLeft, ChevronRight, ImageIcon, Pause, Play } from "lucide-react";
import { resolverUrlImagen } from "../../context/sitioIdentidad";
import { useSeccion } from "./contextoSeccion";
import { AvisoEditor } from "./SeccionesAvanzadas";
import { Contenedor, Enlace } from "./SeccionesGenericas";
import { BOTON, lista, txt, urlValida, type Datos } from "./utilSecciones";

// Componentes del constructor simple (rama saas/mi-agencia): carrusel,
// imagen con fotos, banner con imagen, cifras, itinerario, logos y equipo.
// Igual que el resto de bloques: solo texto plano (React escapa) y URLs
// revisadas otra vez aquí; las que no son http(s) o rutas del sitio no se pintan.

/** Hueco de imagen: en el editor invita a elegir una; el público no lo ve. */
function HuecoImagen({ className = "", texto = "Elige una imagen" }: { className?: string; texto?: string }) {
  const { editor } = useSeccion();
  if (!editor) return <div aria-hidden="true" className={`bg-muted ${className}`} />;
  return (
    <div className={`flex flex-col items-center justify-center gap-1.5 border-2 border-dashed border-border bg-muted/60 text-xs font-medium text-muted-foreground ${className}`}>
      <ImageIcon className="h-5 w-5" aria-hidden="true" />
      {texto}
    </div>
  );
}

function Imagen({ url, alt, className }: { url: string; alt: string; className: string }) {
  return <img src={resolverUrlImagen(url)} alt={alt} loading="lazy" decoding="async" className={className} />;
}

function useMovimientoReducido(): boolean {
  const [reducido, setReducido] = useState(
    () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
  );
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mq) return;
    const cambiar = () => setReducido(mq.matches);
    mq.addEventListener?.("change", cambiar);
    return () => mq.removeEventListener?.("change", cambiar);
  }, []);
  return reducido;
}

// ─── Carrusel ─────────────────────────────────────────────────────────────
// Patrón de carrusel de WAI-ARIA: región con aria-roledescription, cada
// diapositiva es un grupo "n de N", las ocultas son inert. Flechas y puntos
// con nombre, teclado (←/→, Inicio/Fin) y deslizar en táctil. Autoplay solo si
// el admin lo activa, con botón de pausa, y nunca con "reducir movimiento".

export function SeccionCarrusel({ datos }: { datos: Datos }) {
  const id = useId();
  const { editor } = useSeccion();
  const reducido = useMovimientoReducido();
  const diapositivas = lista<Datos>(datos.diapositivas)
    .map((d) => ({
      imagen: urlValida(d?.imagen_url),
      alt: txt(d?.alt),
      titulo: txt(d?.titulo),
      texto: txt(d?.texto),
      boton: txt(d?.boton_texto),
      enlace: urlValida(d?.boton_url),
    }))
    .filter((d) => d.imagen || d.titulo || d.texto);
  const total = diapositivas.length;
  const [actual, setActual] = useState(0);
  const [pausado, setPausado] = useState(false);
  const [enfocado, setEnfocado] = useState(false);
  const inicioToque = useRef<number | null>(null);
  const intervalo = Math.min(Math.max(Number(datos.intervalo) || 6, 3), 15) * 1000;
  const autoplay = datos.autoplay === true && total > 1 && !reducido && !editor;
  const corriendo = autoplay && !pausado && !enfocado;

  const ir = useCallback((i: number) => setActual(((i % total) + total) % total), [total]);
  useEffect(() => {
    if (actual >= total && total > 0) setActual(0);
  }, [actual, total]);
  useEffect(() => {
    if (!corriendo) return;
    const t = window.setInterval(() => setActual((a) => (a + 1) % total), intervalo);
    return () => window.clearInterval(t);
  }, [corriendo, intervalo, total]);

  if (total === 0) return editor ? <AvisoEditor>Agrega al menos una diapositiva con imagen o texto.</AvisoEditor> : null;

  const titulo = txt(datos.titulo);
  const alto = datos.alto === "alto" ? "aspect-[4/5] sm:aspect-[16/9]" : "aspect-[4/5] sm:aspect-[21/9]";

  function teclado(e: KeyboardEvent<HTMLElement>) {
    const destino = { ArrowLeft: actual - 1, ArrowRight: actual + 1, Home: 0, End: total - 1 }[e.key];
    if (destino === undefined) return;
    e.preventDefault();
    ir(destino);
  }
  const alTocar = (e: TouchEvent) => {
    inicioToque.current = e.touches[0]?.clientX ?? null;
  };
  const alSoltar = (e: TouchEvent) => {
    const fin = e.changedTouches[0]?.clientX;
    if (inicioToque.current === null || fin === undefined) return;
    const dx = fin - inicioToque.current;
    inicioToque.current = null;
    if (Math.abs(dx) > 40) ir(actual + (dx < 0 ? 1 : -1));
  };

  return (
    <Contenedor titulo={titulo} idTitulo={id}>
      {/* Las flechas del teclado llegan desde los botones del carrusel (que son
          interactivos); la región solo las recoge. */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
      <section
        aria-roledescription="carrusel"
        aria-label={titulo || "Carrusel de imágenes"}
        onKeyDown={teclado}
        onFocus={() => setEnfocado(true)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setEnfocado(false);
        }}
        onMouseEnter={() => setPausado((p) => p || autoplay)}
        onMouseLeave={() => autoplay && setPausado(false)}
        className="relative"
        data-testid="carrusel"
      >
        <div
          className={`relative overflow-hidden rounded-[calc(var(--radius)+0.75rem)] bg-muted ${alto} touch-pan-y`}
          onTouchStart={alTocar}
          onTouchEnd={alSoltar}
          onTouchCancel={() => (inicioToque.current = null)}
        >
          <div
            aria-live={corriendo ? "off" : "polite"}
            className="flex h-full transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
            style={{ transform: `translateX(-${actual * 100}%)` }}
          >
            {diapositivas.map((d, i) => {
              const activa = i === actual;
              return (
                <div
                  key={i}
                  role="group"
                  aria-roledescription="diapositiva"
                  aria-label={`${i + 1} de ${total}${d.titulo ? `: ${d.titulo}` : ""}`}
                  aria-hidden={!activa}
                  {...(activa ? {} : ({ inert: "" } as Record<string, string>))}
                  className="relative h-full w-full shrink-0"
                >
                  {d.imagen ? (
                    <Imagen url={d.imagen} alt={d.alt} className="absolute inset-0 h-full w-full object-cover" />
                  ) : (
                    <HuecoImagen className="absolute inset-0 !border-0 bg-primary/15" />
                  )}
                  {(d.titulo || d.texto || d.boton) && (
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/45 to-transparent px-5 pb-14 pt-24 sm:px-10 sm:pb-16">
                      <div className="max-w-xl text-white">
                        {d.titulo && <p className="text-balance text-2xl font-extrabold leading-tight tracking-tight sm:text-4xl">{d.titulo}</p>}
                        {d.texto && <p className="mt-2 max-w-prose text-sm text-white/90 sm:text-base">{d.texto}</p>}
                        {d.boton && d.enlace && (
                          <Enlace url={d.enlace} className={`${BOTON} mt-4`}>
                            {d.boton}
                          </Enlace>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {total > 1 && (
            <>
              <button
                type="button"
                onClick={() => ir(actual - 1)}
                aria-label="Diapositiva anterior"
                className="absolute left-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-neutral-900 shadow-[0_6px_18px_-6px_rgb(0_0_0/0.45)] transition-[transform,background-color] duration-150 hover:bg-white active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black/40"
              >
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => ir(actual + 1)}
                aria-label="Diapositiva siguiente"
                className="absolute right-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-neutral-900 shadow-[0_6px_18px_-6px_rgb(0_0_0/0.45)] transition-[transform,background-color] duration-150 hover:bg-white active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black/40"
              >
                <ChevronRight className="h-5 w-5" aria-hidden="true" />
              </button>
              <div className="absolute inset-x-0 bottom-4 flex items-center justify-center gap-2">
                {autoplay && (
                  <button
                    type="button"
                    onClick={() => setPausado((p) => !p)}
                    aria-label={pausado ? "Reanudar el carrusel" : "Pausar el carrusel"}
                    className="mr-1 flex h-8 w-8 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                  >
                    {pausado ? <Play className="h-3.5 w-3.5" aria-hidden="true" /> : <Pause className="h-3.5 w-3.5" aria-hidden="true" />}
                  </button>
                )}
                {diapositivas.map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => ir(i)}
                    aria-label={`Ir a la diapositiva ${i + 1}`}
                    aria-current={i === actual ? "true" : undefined}
                    className="group flex h-6 min-w-6 items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-full"
                  >
                    <span
                      className={`block h-2 rounded-full transition-[width,background-color] duration-300 ${i === actual ? "w-6 bg-white" : "w-2 bg-white/55 group-hover:bg-white/80"}`}
                    />
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </section>
    </Contenedor>
  );
}

// ─── Imagen con fotos ─────────────────────────────────────────────────────

export function SeccionImagenConFotos({ datos }: { datos: Datos }) {
  const id = useId();
  const { centrado, editor } = useSeccion();
  const principal = urlValida(datos.imagen_url);
  const fotos = lista<Datos>(datos.fotos)
    .map((f) => ({ url: urlValida(f?.url), alt: txt(f?.alt) }))
    .filter((f) => f.url)
    .slice(0, 6);
  const titulo = txt(datos.titulo);
  const texto = txt(datos.texto);
  const boton = txt(datos.boton_texto);
  const enlace = urlValida(datos.boton_url);
  if (!principal && fotos.length === 0 && !titulo && !texto) return null;
  const derecha = datos.lado === "derecha";
  // Huecos de muestra en el editor hasta tener al menos 2 fotos.
  const huecos = editor ? Math.max(0, 2 - fotos.length) : 0;
  const n = fotos.length + huecos;
  const impar = n % 2 === 1;

  return (
    <Contenedor titulo={titulo} idTitulo={id}>
      {(texto || (boton && enlace)) && (
        <div className={`-mt-2 mb-6 max-w-2xl ${centrado ? "mx-auto text-center" : ""}`}>
          {texto && <p className="whitespace-pre-line text-base leading-relaxed text-foreground/85">{texto}</p>}
          {boton && enlace && (
            <Enlace url={enlace} className={`${BOTON} mt-4`}>
              {boton}
            </Enlace>
          )}
        </div>
      )}
      <div className="grid gap-3 sm:gap-4 md:grid-cols-2" data-testid="imagen-con-fotos">
        <div className={derecha ? "md:order-2" : ""}>
          {principal ? (
            <Imagen url={principal} alt={txt(datos.alt)} className="aspect-[4/5] h-full w-full rounded-[calc(var(--radius)+0.5rem)] object-cover md:aspect-auto md:min-h-[26rem]" />
          ) : (
            <HuecoImagen className="aspect-[4/5] h-full w-full rounded-[calc(var(--radius)+0.5rem)] md:aspect-auto md:min-h-[26rem]" texto="Elige la imagen grande" />
          )}
        </div>
        {n > 0 && (
          <ul className={`grid grid-cols-2 gap-3 sm:gap-4 ${n > 4 ? "auto-rows-fr" : "auto-rows-fr"}`} aria-label="Fotos">
            {fotos.map((f, i) => (
              <li key={i} className={impar && i === 0 ? "col-span-2" : ""}>
                <Imagen url={f.url} alt={f.alt} className={`h-full w-full rounded-[var(--radius)] object-cover ${impar && i === 0 ? "aspect-[2/1]" : "aspect-square"}`} />
              </li>
            ))}
            {Array.from({ length: huecos }, (_, i) => (
              <li key={`h${i}`} className={impar && fotos.length === 0 && i === 0 ? "col-span-2" : ""}>
                <HuecoImagen className="aspect-square h-full w-full rounded-[var(--radius)]" texto="Agrega una foto" />
              </li>
            ))}
          </ul>
        )}
      </div>
    </Contenedor>
  );
}

// ─── Banner con imagen ────────────────────────────────────────────────────

const VELO: Record<string, string> = {
  suave: "from-black/55 via-black/25 to-black/10",
  medio: "from-black/75 via-black/45 to-black/25",
  fuerte: "from-black/85 via-black/65 to-black/50",
};

export function SeccionBannerImagen({ datos }: { datos: Datos }) {
  const { primera } = useSeccion();
  const imagen = urlValida(datos.imagen_url);
  const titulo = txt(datos.titulo);
  const texto = txt(datos.texto);
  const boton = txt(datos.boton_texto);
  const enlace = urlValida(datos.boton_url);
  if (!imagen && !titulo && !texto) return null;
  const centro = datos.alineacion !== "izquierda";
  const alto = datos.alto === "alto" ? "min-h-[30rem] sm:min-h-[36rem]" : "min-h-[20rem] sm:min-h-[24rem]";
  const Encabezado = primera ? "h1" : "h2";
  return (
    <section className={`relative isolate flex overflow-hidden rounded-[calc(var(--radius)+1rem)] bg-primary ${alto}`} data-testid="banner-imagen">
      {imagen ? (
        <Imagen url={imagen} alt={txt(datos.alt)} className="absolute inset-0 -z-10 h-full w-full object-cover" />
      ) : (
        <HuecoImagen className="absolute inset-0 -z-10 !border-0 !bg-primary/90 text-primary-foreground" texto="Elige la imagen de fondo" />
      )}
      <div aria-hidden="true" className={`absolute inset-0 -z-10 bg-gradient-to-t ${VELO[String(datos.velo)] ?? VELO.medio}`} />
      <div className={`flex w-full flex-col justify-end gap-3 p-6 sm:p-12 ${centro ? "items-center text-center sm:justify-center" : "items-start"}`}>
        {titulo && <Encabezado className="max-w-3xl text-balance text-3xl font-extrabold leading-[1.1] tracking-tight text-white sm:text-5xl">{titulo}</Encabezado>}
        {texto && <p className="max-w-xl text-base text-white/90 sm:text-lg">{texto}</p>}
        {boton && enlace && (
          <Enlace url={enlace} className={`${BOTON} mt-2`}>
            {boton}
          </Enlace>
        )}
      </div>
    </section>
  );
}

// ─── Cifras ───────────────────────────────────────────────────────────────

export function SeccionCifras({ datos }: { datos: Datos }) {
  const id = useId();
  const { centrado } = useSeccion();
  const items = lista<Datos>(datos.items)
    .map((c) => ({ valor: txt(c?.valor), etiqueta: txt(c?.etiqueta), detalle: txt(c?.detalle) }))
    .filter((c) => c.valor && c.etiqueta)
    .slice(0, 4);
  if (items.length === 0) return null;
  const cols = { 1: "sm:grid-cols-1", 2: "sm:grid-cols-2", 3: "sm:grid-cols-3", 4: "sm:grid-cols-2 lg:grid-cols-4" }[items.length];
  return (
    <Contenedor titulo={txt(datos.titulo)} idTitulo={id}>
      <dl className={`grid gap-y-8 sm:divide-x sm:divide-border ${cols} ${centrado ? "text-center" : ""}`}>
        {items.map((c, i) => (
          <div key={i} className="flex flex-col gap-1 sm:px-6 first:sm:pl-0">
            <dt className="order-2 text-sm font-medium text-muted-foreground">{c.etiqueta}</dt>
            <dd className="order-1 text-4xl font-extrabold tracking-tight text-primary tabular-nums sm:text-5xl">{c.valor}</dd>
            {c.detalle && <dd className="order-3 text-sm text-foreground/75">{c.detalle}</dd>}
          </div>
        ))}
      </dl>
    </Contenedor>
  );
}

// ─── Itinerario ───────────────────────────────────────────────────────────

export function SeccionItinerario({ datos }: { datos: Datos }) {
  const id = useId();
  const dias = lista<Datos>(datos.dias)
    .map((d) => ({ titulo: txt(d?.titulo), descripcion: txt(d?.descripcion), imagen: urlValida(d?.imagen_url), alt: txt(d?.alt) }))
    .filter((d) => d.titulo);
  if (dias.length === 0) return null;
  const intro = txt(datos.introduccion);
  return (
    <Contenedor titulo={txt(datos.titulo)} idTitulo={id}>
      {intro && <p className="-mt-2 mb-6 max-w-2xl text-base text-foreground/85">{intro}</p>}
      <ol className="relative space-y-6 before:absolute before:bottom-4 before:left-[1.1875rem] before:top-4 before:w-px before:bg-border">
        {dias.map((d, i) => (
          <li key={i} className="relative grid grid-cols-[2.5rem_minmax(0,1fr)] gap-4">
            <span aria-hidden="true" className="z-10 flex h-10 w-10 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground ring-4 ring-background tabular-nums">
              {i + 1}
            </span>
            <div className={`grid gap-4 pb-1 pt-1.5 ${d.imagen ? "md:grid-cols-[minmax(0,1fr)_14rem]" : ""}`}>
              <div>
                <h3 className="text-lg font-bold text-foreground">
                  <span className="sr-only">{`Día ${i + 1}: `}</span>
                  {d.titulo}
                </h3>
                {d.descripcion && <p className="mt-1 max-w-prose whitespace-pre-line text-base leading-relaxed text-foreground/80">{d.descripcion}</p>}
              </div>
              {d.imagen && <Imagen url={d.imagen} alt={d.alt} className="aspect-[4/3] w-full rounded-[var(--radius)] object-cover" />}
            </div>
          </li>
        ))}
      </ol>
    </Contenedor>
  );
}

// ─── Logos ────────────────────────────────────────────────────────────────

export function SeccionLogos({ datos }: { datos: Datos }) {
  const id = useId();
  const { editor } = useSeccion();
  const items = lista<Datos>(datos.items)
    .map((l) => ({ url: urlValida(l?.imagen_url), nombre: txt(l?.nombre), enlace: urlValida(l?.enlace) }))
    .filter((l) => l.url && l.nombre);
  if (datos.permiso_confirmado !== true || items.length === 0) {
    if (!editor) return null;
    return (
      <AvisoEditor>
        {items.length === 0
          ? "Agrega los logos de tus aliados. Usa solo marcas que te hayan autorizado."
          : "No se mostrará en el sitio hasta que confirmes que tienes permiso para usar estas marcas."}
      </AvisoEditor>
    );
  }
  return (
    <Contenedor titulo={txt(datos.titulo)} idTitulo={id}>
      <ul className="flex flex-wrap items-center justify-center gap-x-10 gap-y-6">
        {items.map((l, i) => {
          const img = <Imagen url={l.url} alt={l.nombre} className="h-10 w-auto max-w-[9rem] object-contain opacity-80 grayscale transition-[filter,opacity] duration-200 hover:opacity-100 hover:grayscale-0 sm:h-12" />;
          return <li key={i}>{l.enlace ? <Enlace url={l.enlace} className="block rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50">{img}</Enlace> : img}</li>;
        })}
      </ul>
    </Contenedor>
  );
}

// ─── Equipo ───────────────────────────────────────────────────────────────

export function SeccionEquipo({ datos }: { datos: Datos }) {
  const id = useId();
  const { centrado, editor } = useSeccion();
  const personas = lista<Datos>(datos.items)
    .map((p) => ({ nombre: txt(p?.nombre), cargo: txt(p?.cargo), foto: urlValida(p?.foto_url), texto: txt(p?.texto) }))
    .filter((p) => p.nombre);
  if (personas.length === 0) {
    return editor ? <AvisoEditor>Agrega a las personas de tu equipo, con su permiso para mostrar nombre y foto.</AvisoEditor> : null;
  }
  return (
    <Contenedor titulo={txt(datos.titulo)} idTitulo={id}>
      <ul className={`grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4 ${centrado ? "text-center" : ""}`}>
        {personas.map((p, i) => (
          <li key={i}>
            {p.foto ? (
              <Imagen url={p.foto} alt={`Foto de ${p.nombre}`} className="aspect-square w-full rounded-[calc(var(--radius)+0.5rem)] object-cover" />
            ) : (
              <span aria-hidden="true" className="flex aspect-square w-full items-center justify-center rounded-[calc(var(--radius)+0.5rem)] bg-primary/10 text-3xl font-bold text-primary">
                {p.nombre.replace(/^Ejemplo:\s*/i, "").charAt(0).toUpperCase()}
              </span>
            )}
            <p className="mt-3 font-bold text-foreground">{p.nombre}</p>
            {p.cargo && <p className="text-sm text-muted-foreground">{p.cargo}</p>}
            {p.texto && <p className="mt-1 text-sm text-foreground/80">{p.texto}</p>}
          </li>
        ))}
      </ul>
    </Contenedor>
  );
}
