import { useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, Building2, Check, Globe, Loader2, Palette, Phone, Scale, Share2, Store } from "lucide-react";
import { toast } from "sonner";
import { useSitio } from "../../../context/SitioContext";
import { sitioService, type Sitio, type SitioFormData } from "../../../services/sitio.service";
import { porcentajePerfil, puntosPerfil, type SeccionMiAgencia } from "../../../utils/marcaAgencia";
import type { Module } from "../types";
import { btnFantasma, btnPrimario } from "../sitio/estilosPanel";
import type { PropsSeccion } from "./CamposAgencia";
import { aFormulario, CLAVES, errorCampo, hayCambios, SECCION_DE, validarFormulario, type Clave } from "./formularioAgencia";
import { SeccionContacto, SeccionDireccion, SeccionEstilo, SeccionLegal, SeccionMarca, SeccionRedes } from "./SeccionesAgencia";
import VistaPreviaMarca from "./VistaPreviaMarca";

// Módulo "Mi agencia" (solo admin): marca, estilo, contacto, datos legales,
// redes y dirección web de la agencia, con vista previa en vivo y una barra
// de "cambios sin guardar". Reemplaza la antigua pestaña "Identidad" de
// "Sitio web". Al guardar, SitioContext vuelve a aplicar la marca (colores,
// letra y esquinas) al sitio público y al panel (utils/marcaAgencia.ts).

const SECCIONES: { id: SeccionMiAgencia; nombre: string; Icono: typeof Store }[] = [
  { id: "marca", nombre: "Marca", Icono: Store },
  { id: "estilo", nombre: "Colores y estilo", Icono: Palette },
  { id: "contacto", nombre: "Contacto y ubicación", Icono: Phone },
  { id: "legal", nombre: "Datos legales", Icono: Scale },
  { id: "redes", nombre: "Redes sociales", Icono: Share2 },
  { id: "direccion", nombre: "Dirección web", Icono: Globe },
];

interface Props {
  onIr?: (m: Module) => void;
  /** Sección con la que abre (p. ej. "estilo" desde la tarjeta del tablero). */
  seccionInicial?: SeccionMiAgencia;
}

export default function ModuleMiAgencia({ onIr, seccionInicial = "marca" }: Props) {
  const { refrescarSitio } = useSitio();
  const [base, setBase] = useState<SitioFormData | null>(null);
  const [form, setForm] = useState<SitioFormData | null>(null);
  const [urlSitio, setUrlSitio] = useState(typeof window !== "undefined" ? window.location.origin : "");
  const [errorCarga, setErrorCarga] = useState("");
  const [errores, setErrores] = useState<Partial<Record<Clave, string>>>({});
  const [seccion, setSeccion] = useState<SeccionMiAgencia>(seccionInicial);
  const [guardando, setGuardando] = useState(false);
  const titulo = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    sitioService
      .getAdmin()
      .then((s) => {
        const f = aFormulario(s);
        setBase(f);
        setForm(f);
      })
      .catch((e) => setErrorCarga((e as Error).message || "No se pudo cargar la información de la agencia."));
    sitioService
      .direccion()
      .then((d) => setUrlSitio(d.url_sitio))
      .catch(() => {});
  }, []);

  const sucio = !!form && !!base && hayCambios(form, base);

  // Avisa antes de cerrar la pestaña con cambios sin guardar.
  useEffect(() => {
    if (!sucio) return;
    const avisar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [sucio]);

  const puntos = useMemo(() => (form ? puntosPerfil(form) : []), [form]);
  const porcentaje = form ? porcentajePerfil(form) : 0;
  const faltan = puntos.filter((p) => !p.hecho);

  if (errorCarga) {
    return (
      <p role="alert" className="flex items-center gap-2 rounded-xl bg-destructive/10 p-4 text-sm text-destructive">
        <AlertCircle className="h-4 w-4" aria-hidden="true" /> {errorCarga}
      </p>
    );
  }
  if (!form || !base) {
    return (
      <div className="flex items-center gap-2 p-8 text-sm text-muted-foreground" aria-live="polite">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Cargando tu agencia…
      </div>
    );
  }

  const cambiar = (clave: Clave, valor: string) => {
    setForm((f) => (f ? { ...f, [clave]: valor } : f));
    // Si el campo ya mostraba error, se revalida mientras se corrige.
    setErrores((e) => (e[clave] ? { ...e, [clave]: errorCampo(clave, valor) || undefined } : e));
  };
  const tocar = (clave: Clave) => setErrores((e) => ({ ...e, [clave]: errorCampo(clave, form[clave]) || undefined }));
  const props: PropsSeccion = { form, errores, cambiar, tocar };

  function irA(s: SeccionMiAgencia) {
    setSeccion(s);
    requestAnimationFrame(() => titulo.current?.focus());
  }

  // Logo/favicon se guardan al subirlos: se actualiza base y formulario.
  function alCambiarImagen(s: Sitio) {
    const nuevo = aFormulario(s);
    const campos: Clave[] = ["logo_url", "logo_oscuro_url", "favicon_url"];
    setBase((b) => (b ? { ...b, ...Object.fromEntries(campos.map((k) => [k, nuevo[k]])) } : b));
    setForm((f) => (f ? { ...f, ...Object.fromEntries(campos.map((k) => [k, nuevo[k]])) } : f));
    void refrescarSitio();
  }

  async function guardar() {
    if (!form) return;
    const e = validarFormulario(form);
    setErrores(e);
    const primera = CLAVES.find((k) => e[k]);
    if (primera) {
      setSeccion(SECCION_DE[primera]);
      toast.error("Revisa los campos marcados antes de guardar.");
      requestAnimationFrame(() => document.getElementById(`ma-${primera}`)?.focus());
      return;
    }
    setGuardando(true);
    try {
      const guardado = aFormulario(await sitioService.update(form));
      setBase(guardado);
      setForm(guardado);
      await refrescarSitio();
      toast.success("Cambios guardados. Ya se ven en tu sitio.");
    } catch (err) {
      toast.error((err as Error).message || "No se pudieron guardar los cambios");
    } finally {
      setGuardando(false);
    }
  }

  function descartar() {
    setForm(base);
    setErrores({});
  }

  const erroresPorSeccion = (s: SeccionMiAgencia) => CLAVES.some((k) => SECCION_DE[k] === s && errores[k]);
  const actual = SECCIONES.find((s) => s.id === seccion)!;

  return (
    <div className="space-y-5 pb-4">
      {/* Encabezado + medidor de perfil */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-2xl font-bold text-foreground">
            <Building2 className="h-6 w-6 text-primary" aria-hidden="true" /> Mi agencia
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">Tu marca, tus datos y cómo te ven tus clientes. Los cambios se ven en la vista previa antes de guardar.</p>
        </div>
        <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-3.5" data-testid="medidor-perfil">
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-sm font-semibold text-foreground">Perfil completo</p>
            <p className="text-sm font-bold tabular-nums text-foreground">{porcentaje} %</p>
          </div>
          <div
            role="progressbar"
            aria-label="Perfil de la agencia completo"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={porcentaje}
            className="mt-2 h-2 overflow-hidden rounded-full bg-muted"
          >
            <div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${porcentaje}%` }} />
          </div>
          {faltan.length > 0 ? (
            <p className="mt-2 text-xs text-muted-foreground">
              Falta:{" "}
              {faltan.slice(0, 4).map((p, i) => (
                <span key={p.id}>
                  {i > 0 && ", "}
                  <button type="button" onClick={() => irA(p.seccion)} className="font-medium text-foreground underline decoration-border underline-offset-2 hover:decoration-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50">
                    {p.etiqueta.toLowerCase()}
                  </button>
                </span>
              ))}
              {faltan.length > 4 && ` y ${faltan.length - 4} más`}.
            </p>
          ) : (
            <p className="mt-2 flex items-center gap-1 text-xs font-medium text-success">
              <Check className="h-3.5 w-3.5" aria-hidden="true" /> Todo listo.
            </p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[200px_minmax(0,1fr)] xl:grid-cols-[200px_minmax(0,1fr)_340px]">
        {/* Navegación por secciones: columna en escritorio, carril en móvil */}
        <nav aria-label="Secciones de Mi agencia" className="lg:sticky lg:top-4 lg:self-start">
          <ul className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0">
            {SECCIONES.map(({ id, nombre, Icono }) => {
              const activa = seccion === id;
              const conError = erroresPorSeccion(id);
              const pendientes = puntos.filter((p) => p.seccion === id && !p.hecho).length;
              return (
                <li key={id} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => irA(id)}
                    aria-current={activa ? "page" : undefined}
                    className={`flex min-h-10 w-full items-center gap-2.5 whitespace-nowrap rounded-xl px-3 py-2 text-left text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${
                      activa ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"
                    }`}
                  >
                    <Icono className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="flex-1">{nombre}</span>
                    {conError ? (
                      <AlertCircle className={`h-4 w-4 ${activa ? "" : "text-destructive"}`} aria-label="Tiene errores" />
                    ) : pendientes > 0 ? (
                      <span className={`h-1.5 w-1.5 rounded-full ${activa ? "bg-primary-foreground" : "bg-warning"}`} aria-label={`${pendientes} por completar`} />
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* Formulario de la sección */}
        <div className="min-w-0 rounded-2xl border border-border bg-card p-5 sm:p-6">
          <h2 ref={titulo} tabIndex={-1} className="mb-5 text-lg font-bold text-foreground focus:outline-none">
            {actual.nombre}
          </h2>
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              void guardar();
            }}
            className="space-y-6"
          >
            {seccion === "marca" && <SeccionMarca {...props} onImagen={alCambiarImagen} />}
            {seccion === "estilo" && <SeccionEstilo {...props} />}
            {seccion === "contacto" && <SeccionContacto {...props} />}
            {seccion === "legal" && <SeccionLegal {...props} />}
            {seccion === "redes" && <SeccionRedes {...props} />}
            {seccion === "direccion" && <SeccionDireccion onIr={onIr} />}
          </form>
        </div>

        {/* Vista previa en vivo */}
        <aside aria-label="Vista previa" className="min-w-0 lg:col-start-2 xl:col-start-auto xl:sticky xl:top-4 xl:self-start">
          <div className="rounded-2xl border border-border bg-card p-4">
            <p className="mb-3 flex items-center justify-between text-sm font-semibold text-foreground">
              Vista previa
              {sucio && <span className="rounded-full bg-warning/20 px-2 py-0.5 text-[11px] font-semibold text-foreground">Sin guardar</span>}
            </p>
            <VistaPreviaMarca form={form} urlSitio={urlSitio} />
          </div>
        </aside>
      </div>

      {/* Barra fija de cambios sin guardar */}
      {sucio && (
        <div role="region" aria-label="Cambios sin guardar" className="sticky bottom-3 z-30">
          <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-3 rounded-2xl border border-border bg-foreground px-4 py-3 text-background shadow-[0_12px_32px_-8px_rgba(0,0,0,0.35)]">
            <span className="h-2 w-2 shrink-0 rounded-full bg-warning" aria-hidden="true" />
            <p className="min-w-0 flex-1 text-sm font-semibold" aria-live="polite">Cambios sin guardar</p>
            <button type="button" onClick={descartar} disabled={guardando} className={`${btnFantasma} text-background/80 hover:bg-background/10 hover:text-background`}>
              Descartar
            </button>
            <button type="button" onClick={() => void guardar()} disabled={guardando} className={`${btnPrimario} focus-visible:ring-offset-foreground`}>
              {guardando && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {guardando ? "Guardando…" : "Guardar"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
