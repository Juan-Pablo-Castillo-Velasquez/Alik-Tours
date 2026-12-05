import { useEffect, useId, useState } from "react";
import { AlertCircle, Save } from "lucide-react";
import { toast } from "sonner";
import { paginaService, type EstadoPagina, type PaginaDetalle } from "../../../services/sitio.service";
import { esSlugValido, esUrlSegura, tieneHtml } from "../../../utils/contenidoSeguro";
import { inputCls, labelCls } from "../types";
import { CampoImagen } from "./CamposAvanzados";
import { btnPrimario } from "./estilosPanel";
import { Segmentado } from "./PanelDiseno";

// Ajustes de la página dentro del editor visual: título, dirección (con
// redirección automática del slug anterior), SEO y visibilidad.

const SLUGS_RESERVADOS = ["menu", "menus", "vista-previa", "sitemap", "sitemap-xml", "admin"];

interface Props {
  pagina: PaginaDetalle;
  onGuardada: (p: PaginaDetalle) => void;
}

function Contador({ actual, max, ideal }: { actual: number; max: number; ideal?: number }) {
  const largo = ideal !== undefined && actual > ideal;
  return (
    <span className={`tabular-nums ${largo ? "text-[var(--warning,#b45309)]" : ""}`}>
      {`${actual}/${max}`}
      {largo && " · Google podría recortarlo"}
    </span>
  );
}

export default function AjustesPagina({ pagina, onGuardada }: Props) {
  const id = useId();
  const [form, setForm] = useState(() => valores(pagina));
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);

  useEffect(() => setForm(valores(pagina)), [pagina]);

  const slugCambio = !pagina.es_inicio && form.slug !== pagina.slug;
  const sucio = JSON.stringify(form) !== JSON.stringify(valores(pagina));

  async function guardar() {
    setError("");
    if (form.titulo.trim().length < 2) return setError("El título debe tener al menos 2 caracteres.");
    if (!pagina.es_inicio && !esSlugValido(form.slug)) return setError("La dirección solo puede tener minúsculas, números y guiones (p. ej. quienes-somos).");
    if (!pagina.es_inicio && SLUGS_RESERVADOS.includes(form.slug)) return setError(`La dirección «${form.slug}» está reservada por el sitio: elige otra.`);
    if ([form.titulo, form.descripcion_seo, form.seo_titulo].some(tieneHtml)) return setError("No se permite HTML: escribe solo texto.");
    if (form.seo_imagen_url && !esUrlSegura(form.seo_imagen_url)) return setError("La imagen para compartir debe ser https://… o una ruta que empiece por /.");
    setGuardando(true);
    try {
      let actual = await paginaService.actualizar(pagina.id, {
        titulo: form.titulo.trim(),
        descripcion_seo: form.descripcion_seo.trim() || null,
        seo_titulo: form.seo_titulo.trim() || null,
        seo_imagen_url: form.seo_imagen_url.trim() || null,
        noindex: form.noindex,
        ...(pagina.es_inicio ? {} : { slug: form.slug, acceso_por_enlace: form.acceso_por_enlace }),
      });
      if (!pagina.es_inicio && form.estado !== pagina.estado) actual = await paginaService.cambiarEstado(pagina.id, form.estado);
      onGuardada(actual);
      toast.success(slugCambio ? "Ajustes guardados. La dirección anterior seguirá llevando a esta página." : "Ajustes de la página guardados");
    } catch (e) {
      setError((e as Error).message || "No se pudieron guardar los ajustes");
    } finally {
      setGuardando(false);
    }
  }

  const tituloSeo = form.seo_titulo.trim() || form.titulo.trim();
  const descripcion = form.descripcion_seo.trim();

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        guardar();
      }}
    >
      <div>
        <label htmlFor={`${id}-titulo`} className={labelCls}>Título de la página</label>
        <input id={`${id}-titulo`} className={inputCls} maxLength={120} value={form.titulo} onChange={(e) => setForm({ ...form, titulo: e.target.value })} />
      </div>

      {!pagina.es_inicio && (
        <div>
          <label htmlFor={`${id}-slug`} className={labelCls}>Dirección</label>
          <div className="flex items-center gap-1">
            <span className="text-sm text-muted-foreground" aria-hidden="true">/p/</span>
            <input
              id={`${id}-slug`}
              className={inputCls}
              maxLength={80}
              value={form.slug}
              aria-describedby={`${id}-slug-ayuda`}
              onChange={(e) => setForm({ ...form, slug: e.target.value.toLowerCase().replace(/\s+/g, "-") })}
            />
          </div>
          <p id={`${id}-slug-ayuda`} className="mt-1 text-xs text-muted-foreground">
            {slugCambio
              ? `Al guardar, /p/${pagina.slug} seguirá llevando a esta página.`
              : "Minúsculas, números y guiones."}
          </p>
        </div>
      )}

      {!pagina.es_inicio && (
        <div className="space-y-3">
          <Segmentado<EstadoPagina>
            etiqueta="Quién la ve"
            opciones={[
              { valor: "publicada", etiqueta: "Publicada" },
              { valor: "oculta", etiqueta: "Oculta" },
              { valor: "borrador", etiqueta: "Borrador" },
            ]}
            valor={form.estado}
            onChange={(v) => setForm({ ...form, estado: v })}
          />
          <p className="text-xs text-muted-foreground">
            {form.estado === "publicada"
              ? "Todos la ven y puede ir en el menú y en el mapa del sitio."
              : form.estado === "oculta"
                ? "No sale en menús ni en el mapa del sitio."
                : "Nadie la ve en el sitio (responde «página no encontrada»)."}
          </p>
          {form.estado === "oculta" && (
            <label className="flex items-start gap-3 text-sm text-foreground">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 accent-[var(--primary)]"
                checked={form.acceso_por_enlace}
                onChange={(e) => setForm({ ...form, acceso_por_enlace: e.target.checked })}
              />
              <span>
                Se puede abrir con el enlace directo
                <span className="block text-xs text-muted-foreground">Útil para promociones que compartes por WhatsApp. Google no la indexa.</span>
              </span>
            </label>
          )}
        </div>
      )}

      <fieldset className="space-y-4 border-t border-border pt-5">
        <legend className="mb-1 text-sm font-semibold text-foreground">Buscadores y redes sociales</legend>
        <div>
          <label htmlFor={`${id}-seo-titulo`} className={labelCls}>Título para Google (opcional)</label>
          <input id={`${id}-seo-titulo`} className={inputCls} maxLength={70} value={form.seo_titulo} placeholder={form.titulo} onChange={(e) => setForm({ ...form, seo_titulo: e.target.value })} />
          <p className="mt-1 text-xs text-muted-foreground"><Contador actual={form.seo_titulo.length} max={70} ideal={60} /></p>
        </div>
        <div>
          <label htmlFor={`${id}-seo-desc`} className={labelCls}>Descripción para Google</label>
          <textarea id={`${id}-seo-desc`} className={inputCls} rows={3} maxLength={300} value={form.descripcion_seo} onChange={(e) => setForm({ ...form, descripcion_seo: e.target.value })} />
          <p className="mt-1 text-xs text-muted-foreground"><Contador actual={form.descripcion_seo.length} max={300} ideal={160} /></p>
        </div>
        <CampoImagen
          campo={{ tipo: "imagen", nombre: "seo_imagen_url", etiqueta: "Imagen al compartir (WhatsApp, Facebook)", ayuda: "Ideal 1200 × 630 px." }}
          valor={form.seo_imagen_url}
          onChange={(v) => setForm({ ...form, seo_imagen_url: v })}
        />
        <label className="flex items-start gap-3 text-sm text-foreground">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[var(--primary)]" checked={form.noindex} onChange={(e) => setForm({ ...form, noindex: e.target.checked })} />
          <span>
            Pedir a Google que no la muestre (noindex)
            <span className="block text-xs text-muted-foreground">La página sigue visible para quien tenga el enlace.</span>
          </span>
        </label>
        <div aria-label="Así se vería en Google" className="rounded-xl border border-border bg-background p-3">
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Así se vería en Google</p>
          <p className="mt-1 truncate text-base text-[#1a0dab] dark:text-[#8ab4f8]">{tituloSeo || "Título de la página"}</p>
          <p className="truncate text-xs text-emerald-700 dark:text-emerald-400">{pagina.es_inicio ? "/" : `/p/${form.slug}`}</p>
          <p className="line-clamp-2 text-xs text-muted-foreground">{descripcion || "Escribe una descripción para que la gente sepa qué va a encontrar."}</p>
        </div>
      </fieldset>

      {error && (
        <p role="alert" className="flex items-start gap-1.5 text-xs text-destructive">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {error}
        </p>
      )}
      <button type="submit" className={`${btnPrimario} w-full`} disabled={guardando || !sucio}>
        <Save className="h-4 w-4" aria-hidden="true" /> {guardando ? "Guardando…" : sucio ? "Guardar ajustes" : "Ajustes guardados"}
      </button>
      <p className="text-xs text-muted-foreground">El título y el SEO se publican junto con el contenido al pulsar «Publicar». La dirección y quién la ve cambian al guardar.</p>
    </form>
  );
}

function valores(p: PaginaDetalle) {
  return {
    titulo: p.titulo,
    slug: p.slug,
    descripcion_seo: p.descripcion_seo ?? "",
    seo_titulo: p.seo_titulo ?? "",
    seo_imagen_url: p.seo_imagen_url ?? "",
    noindex: !!p.noindex,
    acceso_por_enlace: !!p.acceso_por_enlace,
    estado: p.estado,
  };
}
