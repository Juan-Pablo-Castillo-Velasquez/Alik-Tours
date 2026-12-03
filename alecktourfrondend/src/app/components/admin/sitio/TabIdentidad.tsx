import { useEffect, useState } from "react";
import { AlertCircle, Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { useSitio } from "../../../context/SitioContext";
import { resolverUrlImagen } from "../../../context/sitioIdentidad";
import { sitioService, type Sitio, type SitioFormData } from "../../../services/sitio.service";
import { esUrlSegura, tieneHtml } from "../../../utils/contenidoSeguro";
import { cardCls, inputCls, labelCls } from "../types";
import SubidaImagenSitio from "./SubidaImagenSitio";

type Clave = keyof SitioFormData;
interface CampoIdentidad {
  clave: Clave;
  etiqueta: string;
  max: number;
  tipo?: "url" | "email" | "tel";
  ayuda?: string;
  obligatorio?: boolean;
}

const GRUPOS: { titulo: string; campos: CampoIdentidad[] }[] = [
  {
    titulo: "Marca",
    campos: [
      { clave: "nombre_comercial", etiqueta: "Nombre comercial", max: 80, obligatorio: true, ayuda: "Aparece en el menú, el pie de página y el título de cada pestaña." },
      { clave: "eslogan", etiqueta: "Eslogan", max: 120 },
      { clave: "logo_url", etiqueta: "URL del logo", max: 500, tipo: "url", ayuda: "O súbelo arriba. Imagen cuadrada: una dirección https://… o una ruta del sitio (/logo.png)." },
      { clave: "favicon_url", etiqueta: "URL del ícono de pestaña (favicon)", max: 500, tipo: "url", ayuda: "O súbelo arriba. Vacío = se usa el ícono por defecto." },
    ],
  },
  {
    titulo: "Datos legales",
    campos: [
      { clave: "razon_social", etiqueta: "Razón social", max: 150 },
      { clave: "nit", etiqueta: "NIT", max: 20 },
      { clave: "rnt", etiqueta: "Registro Nacional de Turismo (RNT)", max: 10 },
    ],
  },
  {
    titulo: "Contacto",
    campos: [
      { clave: "email_contacto", etiqueta: "Correo de contacto", max: 150, tipo: "email" },
      { clave: "telefono", etiqueta: "Teléfono", max: 30, tipo: "tel" },
      { clave: "whatsapp", etiqueta: "WhatsApp", max: 30, tipo: "tel", ayuda: "Número de los botones «Escríbenos por WhatsApp»." },
      { clave: "direccion", etiqueta: "Dirección", max: 200 },
      { clave: "ciudad", etiqueta: "Ciudad", max: 80 },
    ],
  },
  {
    titulo: "Redes sociales",
    campos: [
      { clave: "instagram_url", etiqueta: "Instagram", max: 500, tipo: "url" },
      { clave: "facebook_url", etiqueta: "Facebook", max: 500, tipo: "url" },
      { clave: "tiktok_url", etiqueta: "TikTok", max: 500, tipo: "url" },
      { clave: "youtube_url", etiqueta: "YouTube", max: 500, tipo: "url" },
    ],
  },
];

const CLAVES = GRUPOS.flatMap((g) => g.campos.map((c) => c.clave));

function aFormulario(s: Sitio): SitioFormData {
  return Object.fromEntries(CLAVES.map((k) => [k, s[k] ?? ""])) as SitioFormData;
}

function validar(form: SitioFormData): Partial<Record<Clave, string>> {
  const errores: Partial<Record<Clave, string>> = {};
  for (const c of GRUPOS.flatMap((g) => g.campos)) {
    const v = form[c.clave].trim();
    if (c.obligatorio && v.length < 2) errores[c.clave] = "Escribe al menos 2 caracteres.";
    else if (c.tipo === "url" && !esUrlSegura(v)) errores[c.clave] = "Usa una dirección https://… o una ruta que empiece por /.";
    else if (c.tipo === "email" && v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) errores[c.clave] = "Correo inválido.";
    else if (c.tipo === "tel" && v && !/^\+?[\d\s\-().]{7,20}$/.test(v)) errores[c.clave] = "Usa solo números, espacios, + y guiones.";
    else if (c.clave === "rnt" && v && !/^\d{3,10}$/.test(v)) errores[c.clave] = "Solo números.";
    else if (c.clave === "nit" && v && !/^[\d.\-\s]{5,20}$/.test(v)) errores[c.clave] = "Usa números, puntos y guion.";
    else if (tieneHtml(v)) errores[c.clave] = "No se permite HTML: escribe solo texto.";
  }
  return errores;
}

function VistaPrevia({ form }: { form: SitioFormData }) {
  const [logoRoto, setLogoRoto] = useState(false);
  const nombre = form.nombre_comercial.trim() || "Nombre de la agencia";
  const logo = form.logo_url.trim();
  useEffect(() => setLogoRoto(false), [logo]);
  return (
    <div className={`${cardCls} lg:sticky lg:top-4`} aria-labelledby="vista-previa-identidad">
      <h4 id="vista-previa-identidad" className="mb-3 text-sm font-semibold text-foreground">Vista previa</h4>
      <div className="overflow-hidden rounded-xl border border-border">
        <div className="flex items-center gap-3 bg-background px-4 py-3">
          {logo && esUrlSegura(logo) && !logoRoto ? (
            <img src={resolverUrlImagen(logo)} alt="" className="h-10 w-10 rounded-full object-contain" onError={() => setLogoRoto(true)} />
          ) : (
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary font-bold text-primary-foreground" aria-hidden="true">
              {nombre.charAt(0).toUpperCase()}
            </span>
          )}
          <div className="min-w-0">
            <p className="truncate text-base font-extrabold text-primary">{nombre}</p>
            {form.eslogan.trim() && <p className="truncate text-[10px] uppercase tracking-wider text-muted-foreground">{form.eslogan}</p>}
          </div>
        </div>
        <div className="footer-brand px-4 py-3 text-xs" style={{ color: "rgba(243,228,232,0.75)" }}>
          {`© ${new Date().getFullYear()} ${nombre}.`}
          {form.rnt.trim() && ` RNT ${form.rnt.trim()}`}
        </div>
      </div>
      {logo && logoRoto && <p className="mt-2 text-xs text-destructive">No se pudo cargar la imagen del logo con esa URL.</p>}
      <p className="mt-3 text-xs text-muted-foreground">Así se verá el nombre en el menú y el pie de página.</p>
    </div>
  );
}

export default function TabIdentidad() {
  const { refrescarSitio } = useSitio();
  const [form, setForm] = useState<SitioFormData | null>(null);
  const [errorCarga, setErrorCarga] = useState("");
  const [errores, setErrores] = useState<Partial<Record<Clave, string>>>({});
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    sitioService
      .getAdmin()
      .then((s) => setForm(aFormulario(s)))
      .catch((e: Error) => setErrorCarga(e.message || "No se pudo cargar la identidad del sitio"));
  }, []);

  if (errorCarga) return <p role="alert" className="text-sm text-destructive">{errorCarga}</p>;
  if (!form) {
    return (
      <div className="flex h-[200px] items-center justify-center text-muted-foreground" role="status">
        <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
        <span className="sr-only">Cargando identidad…</span>
      </div>
    );
  }

  // La subida ya quedó guardada en el servidor: solo se actualizan las dos
  // URLs del formulario (sin pisar lo que el admin esté editando) y el sitio.
  function imagenGuardada(sitio: Sitio) {
    setForm((actual) => (actual ? { ...actual, logo_url: sitio.logo_url ?? "", favicon_url: sitio.favicon_url ?? "" } : actual));
    void refrescarSitio();
  }

  async function guardar() {
    if (!form) return;
    const nuevos = validar(form);
    setErrores(nuevos);
    if (Object.keys(nuevos).length > 0) {
      toast.error("Revisa los campos marcados");
      return;
    }
    setGuardando(true);
    try {
      const limpio = Object.fromEntries(CLAVES.map((k) => [k, form[k].trim()])) as SitioFormData;
      setForm(aFormulario(await sitioService.update(limpio)));
      await refrescarSitio();
      toast.success("Identidad del sitio guardada");
    } catch (e) {
      toast.error((e as Error).message || "No se pudo guardar la identidad");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <form
      className="grid gap-5 lg:grid-cols-[1fr_320px] lg:items-start"
      onSubmit={(e) => {
        e.preventDefault();
        guardar();
      }}
      noValidate
    >
      <div className="space-y-5">
        {GRUPOS.map((g) => (
          <fieldset key={g.titulo} className={cardCls}>
            <legend className="sr-only">{g.titulo}</legend>
            <h4 className="mb-4 text-base font-semibold text-foreground" aria-hidden="true">{g.titulo}</h4>
            <div className="grid gap-4 md:grid-cols-2">
              {g.titulo === "Marca" && (
                <>
                  <SubidaImagenSitio
                    tipo="logo"
                    etiqueta="Logo"
                    ayuda="PNG, JPG o WebP de hasta 1 MB; mejor cuadrado. Se usa en el menú, el pie de página, los correos y los PDF."
                    url={form.logo_url}
                    onCambio={imagenGuardada}
                  />
                  <SubidaImagenSitio
                    tipo="favicon"
                    etiqueta="Ícono de pestaña (favicon)"
                    ayuda="PNG, JPG o WebP de hasta 1 MB, cuadrado (por ejemplo 192 × 192 px)."
                    url={form.favicon_url}
                    onCambio={imagenGuardada}
                  />
                </>
              )}
              {g.campos.map((c) => {
                const id = `sitio-${c.clave}`;
                const error = errores[c.clave];
                const describedBy = [c.ayuda ? `${id}-ayuda` : "", error ? `${id}-error` : ""].filter(Boolean).join(" ") || undefined;
                return (
                  <div key={c.clave}>
                    <label htmlFor={id} className={labelCls}>
                      {c.etiqueta}
                      {c.obligatorio && <span aria-hidden="true"> *</span>}
                    </label>
                    <input
                      id={id}
                      type={c.tipo === "email" ? "email" : c.tipo === "tel" ? "tel" : "text"}
                      inputMode={c.tipo === "url" ? "url" : undefined}
                      className={`${inputCls} ${error ? "border-destructive" : ""}`}
                      maxLength={c.max}
                      required={c.obligatorio}
                      value={form[c.clave]}
                      aria-invalid={error ? true : undefined}
                      aria-describedby={describedBy}
                      onChange={(e) => setForm({ ...form, [c.clave]: e.target.value })}
                    />
                    {c.ayuda && <p id={`${id}-ayuda`} className="mt-1 text-xs text-muted-foreground">{c.ayuda}</p>}
                    {error && (
                      <p id={`${id}-error`} className="mt-1 flex items-center gap-1 text-xs text-destructive">
                        <AlertCircle className="h-3 w-3" aria-hidden="true" /> {error}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </fieldset>
        ))}
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={guardando}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-primary to-[#A13B55] hover:shadow-lg hover:shadow-primary/20 disabled:opacity-50 transition-all"
          >
            <Save className="h-4 w-4" aria-hidden="true" /> {guardando ? "Guardando..." : "Guardar identidad"}
          </button>
        </div>
      </div>
      <VistaPrevia form={form} />
    </form>
  );
}
