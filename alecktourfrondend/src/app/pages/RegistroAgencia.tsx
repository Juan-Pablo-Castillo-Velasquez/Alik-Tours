import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { ArrowLeft, Check, CircleAlert, Globe, Loader2, MailCheck } from "lucide-react";
import MarcoPlataforma from "../components/plataforma/MarcoPlataforma";
import { BotonPrincipal, CampoSelect, CampoTexto, ErrorFormulario } from "../components/forms/Campos";
import { useSeoMeta } from "../hooks/useSeoMeta";
import { DIAS_PRUEBA, NOMBRE_PLAN, NOMBRE_PLATAFORMA, dominioPlataforma } from "../content/plataforma";
import { DPA_PLATAFORMA_VERSION, TERMINOS_PLATAFORMA_VERSION } from "../content/legalPlataforma";
import { codigoError, datoError, saasService, type RegistroAgenciaRespuesta, type VersionesLegales } from "../services/saas.service";
import { estadoHttp } from "../api/v1/api";
import { problemaSlug, sugerirSlug } from "../utils/slugAgencia";
import {
  CAMPOS_POR_PASO,
  campoDeErrorServidor,
  enmascararCorreo,
  normalizarCelular,
  validarCampo,
  validarPaso,
  type CampoRegistro,
  type DatosRegistroAgencia,
  type ErroresRegistro,
} from "../utils/registroAgencia";

// Registro público de una agencia en la plataforma (docs/SAAS-PRODUCTO.md 3.2):
// agencia → administrador → confirmación. La cuenta siempre arranca en la
// prueba gratis; el "plan de interés" solo se guarda para el seguimiento.

const PASOS = ["Tu agencia", "Administrador", "Confirmación"];
const PLANES_INTERES = ["inicial", "profesional", "empresarial"];
const PAISES = ["Colombia", "Ecuador", "Perú", "México", "Panamá", "Chile", "Argentina", "España", "Estados Unidos", "Otro"];

type EstadoSlug = "inactivo" | "verificando" | "disponible" | "ocupado" | "error";

const VACIO: DatosRegistroAgencia = {
  nombre_agencia: "",
  slug: "",
  pais: "Colombia",
  ciudad: "",
  nombre: "",
  apellido: "",
  correo_electronico: "",
  celular: "",
  password: "",
  confirmar_password: "",
  plan_interes: "profesional",
  acepta_terminos: false,
  acepta_tratamiento_datos: false,
};

function IndicadorPasos({ actual }: { actual: number }) {
  return (
    <ol className="flex items-center gap-2 text-sm" aria-label="Pasos del registro">
      {PASOS.map((p, i) => {
        const hecho = i < actual;
        const activo = i === actual;
        return (
          <li key={p} className="flex items-center gap-2" aria-current={activo ? "step" : undefined}>
            <span
              className={`cifras flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
                activo
                  ? "bg-primary text-primary-foreground"
                  : hecho
                    ? "bg-secondary text-secondary-foreground"
                    : "border border-border text-muted-foreground"
              }`}
            >
              {hecho ? <Check className="h-3.5 w-3.5" aria-hidden /> : i + 1}
            </span>
            <span className={`hidden sm:inline ${activo ? "font-semibold text-foreground" : "text-muted-foreground"}`}>
              {p}
              {hecho && <span className="sr-only"> (completo)</span>}
            </span>
            {i < PASOS.length - 1 && <span className="mx-1 h-px w-6 bg-border sm:w-10" aria-hidden />}
          </li>
        );
      })}
    </ol>
  );
}

function RevisaTuCorreo({ registro }: { registro: RegistroAgenciaRespuesta }) {
  const [estado, setEstado] = useState<"listo" | "enviando" | "enviado" | "error">("listo");
  const [mensaje, setMensaje] = useState("");
  const tituloRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => tituloRef.current?.focus(), []);

  const reenviar = async () => {
    setEstado("enviando");
    try {
      await saasService.reenviarVerificacion(registro.correo, registro.slug);
      setEstado("enviado");
      setMensaje("Te enviamos un correo nuevo. Revisa también la carpeta de spam o promociones.");
    } catch (e) {
      setEstado("error");
      setMensaje(
        estadoHttp(e) === 429
          ? "Ya pediste varios correos en la última hora. Espera un momento antes de intentarlo otra vez."
          : (e as Error).message || "No pudimos reenviar el correo. Inténtalo de nuevo.",
      );
    }
  };

  return (
    <div className="mx-auto max-w-xl px-4 py-16 text-center sm:px-6">
      <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-secondary text-primary">
        <MailCheck className="h-8 w-8" aria-hidden />
      </span>
      <h1 ref={tituloRef} tabIndex={-1} className="titular mt-6 text-[clamp(2rem,4vw,2.75rem)] text-foreground outline-none">
        Revisa tu correo
      </h1>
      <p className="mt-4 leading-relaxed text-muted-foreground">
        Enviamos un enlace de confirmación a <strong className="text-foreground">{enmascararCorreo(registro.correo)}</strong>.
        Ábrelo en las próximas 24 horas para activar tu cuenta. Tus {DIAS_PRUEBA} días de prueba empiezan al confirmar.
      </p>
      <div className="mt-8 rounded-2xl border border-border bg-card p-5 text-left">
        <p className="text-sm text-muted-foreground">La dirección de tu sitio será</p>
        <p className="cifras mt-1 break-all font-semibold text-foreground">
          {registro.slug}.{dominioPlataforma()}
        </p>
      </div>
      <div className="mt-8">
        <button
          type="button"
          onClick={reenviar}
          disabled={estado === "enviando"}
          aria-busy={estado === "enviando" || undefined}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-border px-5 text-sm font-semibold text-foreground transition-colors hover:border-primary hover:text-primary disabled:opacity-50"
        >
          {estado === "enviando" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          ¿No te llegó? Reenviar el correo
        </button>
        <p role="status" className={`mt-3 text-sm ${estado === "error" ? "text-destructive" : "text-muted-foreground"}`}>
          {mensaje}
        </p>
      </div>
    </div>
  );
}

export default function RegistroAgencia() {
  const [params] = useSearchParams();
  const planUrl = params.get("plan");
  const [datos, setDatos] = useState<DatosRegistroAgencia>(() => ({
    ...VACIO,
    plan_interes: planUrl && PLANES_INTERES.includes(planUrl) ? planUrl : VACIO.plan_interes,
  }));
  const [honeypot, setHoneypot] = useState("");
  const [paso, setPaso] = useState(0);
  const [errores, setErrores] = useState<ErroresRegistro>({});
  const [tocados, setTocados] = useState<Partial<Record<CampoRegistro, boolean>>>({});
  const [slugEditado, setSlugEditado] = useState(false);
  const [estadoSlug, setEstadoSlug] = useState<EstadoSlug>("inactivo");
  const [motivoSlug, setMotivoSlug] = useState<string | null>(null);
  const [sugerencias, setSugerencias] = useState<string[]>([]);
  const [versiones, setVersiones] = useState<VersionesLegales>({
    terminos_version: TERMINOS_PLATAFORMA_VERSION,
    tratamiento_datos_version: DPA_PLATAFORMA_VERSION,
  });
  const [enviando, setEnviando] = useState(false);
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [registro, setRegistro] = useState<RegistroAgenciaRespuesta | null>(null);
  const tituloPasoRef = useRef<HTMLHeadingElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const primeraVez = useRef(true);

  useSeoMeta({
    title: "Crea tu agencia: prueba gratis",
    description: `Registra tu agencia de viajes en ${NOMBRE_PLATAFORMA} y prueba gratis ${DIAS_PRUEBA} días: sitio, reservas, pagos y facturación electrónica. Sin tarjeta.`,
    path: "/registro-agencia",
    nombreSitio: NOMBRE_PLATAFORMA,
  });

  // El subdominio se sugiere del nombre hasta que la persona lo edite.
  const cambiar = <K extends CampoRegistro>(campo: K, valor: DatosRegistroAgencia[K]) => {
    const nuevo = { ...datos, [campo]: valor };
    if (campo === "nombre_agencia" && !slugEditado) nuevo.slug = sugerirSlug(String(valor));
    setDatos(nuevo);
    // Validación en vivo de lo ya tocado (y de su pareja: contraseña ↔ confirmación).
    const revisar: CampoRegistro[] = [campo];
    if (campo === "password") revisar.push("confirmar_password");
    if (campo === "nombre_agencia" && !slugEditado) revisar.push("slug");
    setErrores((e) => {
      const sig = { ...e };
      for (const c of revisar) if (tocados[c] || e[c]) sig[c] = validarCampo(c, nuevo);
      return sig;
    });
  };

  const salir = (campo: CampoRegistro) => {
    setTocados((t) => ({ ...t, [campo]: true }));
    setErrores((e) => ({ ...e, [campo]: validarCampo(campo, datos) }));
  };

  // Versiones vigentes de los documentos legales (se envían con la aceptación).
  const cargarVersiones = () =>
    saasService
      .versionesLegales()
      .then((v) => v?.terminos_version && setVersiones(v))
      .catch(() => {
        /* se quedan las de content/legalPlataforma.ts */
      });
  useEffect(() => {
    cargarVersiones();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Disponibilidad del subdominio en vivo (con espera de 400 ms al escribir).
  useEffect(() => {
    const slug = datos.slug;
    if (problemaSlug(slug)) {
      setEstadoSlug("inactivo");
      setMotivoSlug(null);
      setSugerencias([]);
      return;
    }
    let vivo = true;
    setEstadoSlug("verificando");
    const t = setTimeout(() => {
      saasService
        .slugDisponible(slug)
        .then((r) => {
          if (!vivo) return;
          setEstadoSlug(r.disponible ? "disponible" : "ocupado");
          setMotivoSlug(r.disponible ? null : r.mensaje || "Este subdominio no está disponible.");
          setSugerencias(r.disponible ? [] : (r.sugerencias ?? []).slice(0, 3));
        })
        .catch(() => vivo && setEstadoSlug("error"));
    }, 400);
    return () => {
      vivo = false;
      clearTimeout(t);
    };
  }, [datos.slug]);

  // Al cambiar de paso, el foco va al título del paso (lectores de pantalla).
  useEffect(() => {
    if (primeraVez.current) {
      primeraVez.current = false;
      return;
    }
    tituloPasoRef.current?.focus();
  }, [paso]);

  const errorSlug =
    errores.slug ??
    (estadoSlug === "ocupado" ? (motivoSlug ?? "Este subdominio no está disponible.") : undefined);

  const enfocarPrimerError = (errs: ErroresRegistro) => {
    const primero = CAMPOS_POR_PASO[paso].find((c) => errs[c]);
    if (!primero) return;
    requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>(`[name="${primero}"]`)?.focus());
  };

  const validarActual = (): boolean => {
    const errs = validarPaso(paso, datos);
    if (paso === 0 && !errs.slug) {
      if (estadoSlug === "ocupado") errs.slug = motivoSlug ?? "Este subdominio no está disponible.";
      else if (estadoSlug === "verificando") errs.slug = "Espera: estamos revisando si el subdominio está libre.";
      else if (estadoSlug === "error") errs.slug = "No pudimos revisar el subdominio. Inténtalo de nuevo en un momento.";
    }
    setErrores((e) => ({ ...e, ...errs }));
    setTocados((t) => ({ ...t, ...Object.fromEntries(CAMPOS_POR_PASO[paso].map((c) => [c, true])) }));
    if (Object.keys(errs).length > 0) {
      enfocarPrimerError(errs);
      return false;
    }
    return true;
  };

  const siguiente = () => {
    if (validarActual()) setPaso((p) => Math.min(p + 1, PASOS.length - 1));
  };

  const enviar = async (ev: FormEvent) => {
    ev.preventDefault();
    if (paso < PASOS.length - 1) {
      siguiente();
      return;
    }
    if (!validarActual()) return;
    setErrorGeneral(null);
    setEnviando(true);
    try {
      const r = await saasService.registrar({
        nombre_agencia: datos.nombre_agencia.trim(),
        slug: datos.slug,
        nombre_admin: `${datos.nombre.trim()} ${datos.apellido.trim()}`,
        correo: datos.correo_electronico.trim().toLowerCase(),
        telefono: normalizarCelular(datos.celular),
        pais: datos.pais,
        ciudad: datos.ciudad.trim(),
        password: datos.password,
        plan_interes: datos.plan_interes,
        acepta_terminos: true,
        acepta_tratamiento_datos: true,
        terminos_version: versiones.terminos_version,
        tratamiento_datos_version: versiones.tratamiento_datos_version,
        sitio_web: honeypot,
      });
      setRegistro({ ...r, slug: r.slug ?? datos.slug, correo: r.correo ?? datos.correo_electronico.trim().toLowerCase() });
    } catch (e) {
      const status = estadoHttp(e);
      const mensaje = (e as Error).message || "No pudimos crear la cuenta.";
      if (status === 429) {
        setErrorGeneral("Hubo demasiados registros desde tu conexión. Espera unos minutos e inténtalo de nuevo.");
        return;
      }
      const codigo = codigoError(e);
      if (codigo === "version_desactualizada") {
        // Cambiaron los documentos mientras llenaba el formulario: debe volver a aceptarlos.
        await cargarVersiones();
        setDatos((d) => ({ ...d, acepta_terminos: false, acepta_tratamiento_datos: false }));
        setErrorGeneral("Los documentos legales se actualizaron. Revísalos y vuelve a marcar las casillas.");
        return;
      }
      if (codigo === "slug_no_disponible") setSugerencias((datoError<string[]>(e, "sugerencias") ?? []).slice(0, 3));
      const campo =
        codigo === "slug_no_disponible"
          ? "slug"
          : codigo === "correo_en_uso"
            ? "correo_electronico"
            : status === 409 || status === 422
              ? campoDeErrorServidor(mensaje)
              : null;
      if (campo) {
        const pasoDelCampo = CAMPOS_POR_PASO.findIndex((c) => c.includes(campo));
        setErrores((er) => ({ ...er, [campo]: mensaje }));
        if (campo === "slug") setEstadoSlug("ocupado");
        if (pasoDelCampo >= 0) setPaso(pasoDelCampo);
        setErrorGeneral(`${mensaje} Corrígelo en el paso «${PASOS[pasoDelCampo]}».`);
      } else {
        setErrorGeneral(mensaje);
      }
    } finally {
      setEnviando(false);
    }
  };

  const urlResultado = useMemo(() => `${datos.slug || "tu-agencia"}.${dominioPlataforma()}`, [datos.slug]);

  if (registro) {
    return (
      <MarcoPlataforma cabecera={{ sinLlamado: true }}>
        <RevisaTuCorreo registro={registro} />
      </MarcoPlataforma>
    );
  }

  const err = (c: CampoRegistro) => (tocados[c] || errores[c] ? errores[c] : undefined);

  return (
    <MarcoPlataforma cabecera={{ sinLlamado: true }}>
      <div className="mx-auto grid max-w-6xl gap-12 px-4 py-12 sm:px-6 lg:grid-cols-[1fr_22rem]">
        <div className="max-w-2xl">
          <h1 className="titular text-[clamp(2rem,4.5vw,3rem)] text-foreground">Crea tu agencia</h1>
          <p className="mt-3 text-muted-foreground">
            {DIAS_PRUEBA} días gratis, sin tarjeta. Te toma unos tres minutos.
          </p>
          <div className="mt-8">
            <IndicadorPasos actual={paso} />
          </div>

          <form ref={formRef} onSubmit={enviar} noValidate className="mt-8 rounded-3xl border border-border bg-card p-6 sm:p-8">
            <h2 ref={tituloPasoRef} tabIndex={-1} className="text-xl font-bold text-foreground outline-none">
              Paso {paso + 1} de {PASOS.length}: {PASOS[paso]}
            </h2>

            {/* Honeypot: invisible para las personas; los robots lo llenan. */}
            <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
              <label htmlFor="sitio_web">No llenes este campo</label>
              <input
                id="sitio_web"
                name="sitio_web"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={honeypot}
                onChange={(e) => setHoneypot(e.target.value)}
              />
            </div>

            {paso === 0 && (
              <div className="mt-6 space-y-5">
                <CampoTexto
                  label="Nombre comercial de la agencia"
                  name="nombre_agencia"
                  maxLength={80}
                  autoComplete="organization"
                  value={datos.nombre_agencia}
                  onChange={(e) => cambiar("nombre_agencia", e.target.value)}
                  onBlur={() => salir("nombre_agencia")}
                  error={err("nombre_agencia")}
                  required
                />
                <div>
                  <CampoTexto
                    label="Subdominio"
                    name="slug"
                    maxLength={30}
                    autoComplete="off"
                    spellCheck={false}
                    icono={Globe}
                    value={datos.slug}
                    onChange={(e) => {
                      setSlugEditado(true);
                      cambiar("slug", e.target.value.toLowerCase().replace(/\s+/g, "-"));
                    }}
                    onBlur={() => salir("slug")}
                    error={err("slug") ?? (estadoSlug === "ocupado" ? errorSlug : undefined)}
                    ayuda="Minúsculas, números y guiones. Podrás conectar un dominio propio en los planes que lo incluyen."
                    required
                  />
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm" aria-live="polite">
                    <span className="cifras break-all rounded-lg bg-muted px-2.5 py-1 font-medium text-foreground">
                      {urlResultado}
                    </span>
                    {estadoSlug === "verificando" && (
                      <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Revisando disponibilidad…
                      </span>
                    )}
                    {estadoSlug === "disponible" && (
                      <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--success)]">
                        <Check className="h-4 w-4" aria-hidden /> Disponible
                      </span>
                    )}
                    {estadoSlug === "ocupado" && sugerencias.length > 0 && (
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span className="text-muted-foreground">Prueba con:</span>
                        {sugerencias.map((sug) => (
                          <button
                            key={sug}
                            type="button"
                            onClick={() => {
                              setSlugEditado(true);
                              cambiar("slug", sug);
                            }}
                            className="cifras rounded-full border border-border px-2.5 py-0.5 font-medium text-primary hover:border-primary"
                          >
                            {sug}
                          </button>
                        ))}
                      </span>
                    )}
                    {estadoSlug === "error" && (
                      <span className="inline-flex items-center gap-1.5 text-[var(--warning)]">
                        <CircleAlert className="h-4 w-4" aria-hidden /> No pudimos revisarlo ahora
                      </span>
                    )}
                  </div>
                </div>
                <div className="grid gap-5 sm:grid-cols-2">
                  <CampoSelect
                    label="País"
                    name="pais"
                    value={datos.pais}
                    onChange={(e) => cambiar("pais", e.target.value)}
                    onBlur={() => salir("pais")}
                    error={err("pais")}
                  >
                    {PAISES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </CampoSelect>
                  <CampoTexto
                    label="Ciudad"
                    name="ciudad"
                    maxLength={60}
                    autoComplete="address-level2"
                    value={datos.ciudad}
                    onChange={(e) => cambiar("ciudad", e.target.value)}
                    onBlur={() => salir("ciudad")}
                    error={err("ciudad")}
                    required
                  />
                </div>
              </div>
            )}

            {paso === 1 && (
              <div className="mt-6 space-y-5">
                <p className="text-sm text-muted-foreground">
                  Esta persona será la administradora de la agencia y entrará al panel con este correo.
                </p>
                <div className="grid gap-5 sm:grid-cols-2">
                  <CampoTexto
                    label="Nombre"
                    name="nombre"
                    maxLength={60}
                    autoComplete="given-name"
                    value={datos.nombre}
                    onChange={(e) => cambiar("nombre", e.target.value)}
                    onBlur={() => salir("nombre")}
                    error={err("nombre")}
                    required
                  />
                  <CampoTexto
                    label="Apellido"
                    name="apellido"
                    maxLength={60}
                    autoComplete="family-name"
                    value={datos.apellido}
                    onChange={(e) => cambiar("apellido", e.target.value)}
                    onBlur={() => salir("apellido")}
                    error={err("apellido")}
                    required
                  />
                </div>
                <CampoTexto
                  label="Correo"
                  name="correo_electronico"
                  type="email"
                  inputMode="email"
                  maxLength={100}
                  autoComplete="email"
                  value={datos.correo_electronico}
                  onChange={(e) => cambiar("correo_electronico", e.target.value)}
                  onBlur={() => salir("correo_electronico")}
                  error={err("correo_electronico")}
                  required
                />
                <CampoTexto
                  label="Celular"
                  name="celular"
                  type="tel"
                  inputMode="tel"
                  maxLength={20}
                  autoComplete="tel"
                  placeholder="300 123 4567"
                  value={datos.celular}
                  onChange={(e) => cambiar("celular", e.target.value)}
                  onBlur={() => salir("celular")}
                  error={err("celular")}
                  ayuda="Si no escribes indicativo usamos +57 (Colombia)."
                  required
                />
                <div className="grid gap-5 sm:grid-cols-2">
                  <CampoTexto
                    label="Contraseña"
                    name="password"
                    type="password"
                    maxLength={128}
                    autoComplete="new-password"
                    value={datos.password}
                    onChange={(e) => cambiar("password", e.target.value)}
                    onBlur={() => salir("password")}
                    error={err("password")}
                    ayuda="Mínimo 6 caracteres, con mayúscula, minúscula y número."
                    required
                  />
                  <CampoTexto
                    label="Repite la contraseña"
                    name="confirmar_password"
                    type="password"
                    maxLength={128}
                    autoComplete="new-password"
                    value={datos.confirmar_password}
                    onChange={(e) => cambiar("confirmar_password", e.target.value)}
                    onBlur={() => salir("confirmar_password")}
                    error={err("confirmar_password")}
                    required
                  />
                </div>
              </div>
            )}

            {paso === 2 && (
              <div className="mt-6 space-y-6">
                <dl className="grid gap-x-6 gap-y-3 rounded-2xl bg-muted/60 p-5 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-muted-foreground">Agencia</dt>
                    <dd className="font-semibold text-foreground">{datos.nombre_agencia}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Dirección del sitio</dt>
                    <dd className="cifras break-all font-semibold text-foreground">{urlResultado}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Administrador</dt>
                    <dd className="font-semibold text-foreground">
                      {datos.nombre} {datos.apellido}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Correo</dt>
                    <dd className="break-all font-semibold text-foreground">{datos.correo_electronico}</dd>
                  </div>
                </dl>

                <CampoSelect
                  label="Plan que te interesa"
                  name="plan_interes"
                  value={datos.plan_interes}
                  onChange={(e) => cambiar("plan_interes", e.target.value)}
                  ayuda={`Siempre empiezas con la prueba gratis de ${DIAS_PRUEBA} días; eliges el plan al terminarla.`}
                >
                  {PLANES_INTERES.map((p) => (
                    <option key={p} value={p}>
                      {NOMBRE_PLAN[p]}
                    </option>
                  ))}
                </CampoSelect>

                <fieldset className="space-y-4">
                  <legend className="text-sm font-semibold text-foreground">Aceptación</legend>
                  {(
                    [
                      {
                        campo: "acepta_terminos" as const,
                        antes: "Leí y acepto los ",
                        enlace: "Términos del servicio",
                        ruta: "/terminos-plataforma",
                      },
                      {
                        campo: "acepta_tratamiento_datos" as const,
                        antes: "Leí y acepto el ",
                        enlace: "Acuerdo de tratamiento de datos",
                        ruta: "/tratamiento-datos-plataforma",
                        despues: ", en el que mi agencia es responsable y la plataforma encargada de los datos de mis viajeros",
                      },
                    ]
                  ).map((c) => {
                    const id = `chk-${c.campo}`;
                    const error = err(c.campo);
                    return (
                      <div key={c.campo}>
                        <div className="flex items-start gap-3">
                          <input
                            id={id}
                            name={c.campo}
                            type="checkbox"
                            checked={datos[c.campo]}
                            onChange={(e) => {
                              cambiar(c.campo, e.target.checked);
                              setTocados((t) => ({ ...t, [c.campo]: true }));
                            }}
                            aria-invalid={error ? true : undefined}
                            aria-describedby={error ? `${id}-error` : undefined}
                            className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--plataforma-laguna)]"
                          />
                          <label htmlFor={id} className="text-sm leading-relaxed text-foreground">
                            {c.antes}
                            <a href={c.ruta} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary underline">
                              {c.enlace}
                              <span className="sr-only"> (se abre en una pestaña nueva)</span>
                            </a>
                            {c.despues ?? ""}.
                          </label>
                        </div>
                        {error && (
                          <p id={`${id}-error`} role="alert" className="ml-8 mt-1.5 text-xs font-medium text-destructive">
                            {error}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </fieldset>
              </div>
            )}

            <div className="mt-8 space-y-4">
              <ErrorFormulario>{errorGeneral}</ErrorFormulario>
              <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
                {paso > 0 ? (
                  <button
                    type="button"
                    onClick={() => setPaso((p) => p - 1)}
                    disabled={enviando}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold text-muted-foreground hover:text-foreground"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden /> Atrás
                  </button>
                ) : (
                  <span />
                )}
                {paso < PASOS.length - 1 ? (
                  <BotonPrincipal type="submit" className="sm:w-auto sm:min-w-[11rem] rounded-full min-h-[48px]">
                    Continuar
                  </BotonPrincipal>
                ) : (
                  <BotonPrincipal
                    type="submit"
                    cargando={enviando}
                    textoCargando="Creando tu agencia…"
                    disabled={enviando}
                    className="sm:w-auto sm:min-w-[14rem] rounded-full min-h-[48px]"
                  >
                    Crear mi agencia
                  </BotonPrincipal>
                )}
              </div>
            </div>
          </form>
        </div>

        <aside className="lg:pt-24" aria-label="Qué incluye la prueba">
          <div className="rounded-3xl bg-[var(--plataforma-arena)] p-6">
            <h2 className="text-base font-bold text-foreground">Tu prueba incluye</h2>
            <ul className="mt-4 space-y-3 text-sm text-foreground">
              {[
                "Sitio con tu marca en tu subdominio",
                "Hoteles, paquetes y vuelos (hasta 10 productos)",
                "Reservas, pagos y facturación simulada",
                "Asistente de primeros pasos",
                "2 usuarios del panel",
              ].map((t) => (
                <li key={t} className="flex items-start gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
                  {t}
                </li>
              ))}
            </ul>
            <p className="mt-5 text-xs text-muted-foreground">
              El NIT, la razón social y el RNT se piden después, en el asistente del panel.
            </p>
          </div>
          <p className="mt-4 text-center text-sm text-muted-foreground">
            <Link to="/para-agencias#planes" className="text-primary">
              Ver planes y precios
            </Link>
          </p>
        </aside>
      </div>
    </MarcoPlataforma>
  );
}
