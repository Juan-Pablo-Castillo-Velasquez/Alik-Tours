import { useEffect, useState } from "react";
import { AlertCircle, Copy, Eye, EyeOff, ExternalLink, FileText, Home, Loader2, Pencil, Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { paginaService, type PaginaResumen } from "../../../services/sitio.service";
import { esSlugValido, generarSlug, tieneHtml } from "../../../utils/contenidoSeguro";
import AdminModal from "../ui/AdminModal";
import ConfirmDialog from "../ui/ConfirmDialog";
import EmptyState from "../ui/EmptyState";
import { inputCls, labelCls } from "../types";
import EstadoPaginaBadge from "./EstadoPaginaBadge";
import { urlPublica } from "./ordenSecciones";

interface Props {
  onEditar: (id: number) => void;
}

const btnIcono =
  "p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50";

export default function TabPaginas({ onEditar }: Props) {
  const [paginas, setPaginas] = useState<PaginaResumen[]>([]);
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState("");
  const [creando, setCreando] = useState(false);
  const [form, setForm] = useState({ titulo: "", slug: "", descripcion_seo: "" });
  const [slugTocado, setSlugTocado] = useState(false);
  const [errorForm, setErrorForm] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [borrando, setBorrando] = useState<PaginaResumen | null>(null);

  const cargar = async () => {
    setCargando(true);
    setErrorCarga("");
    try {
      setPaginas(await paginaService.listar());
    } catch (e) {
      setErrorCarga((e as Error).message || "No se pudieron cargar las páginas");
    } finally {
      setCargando(false);
    }
  };
  useEffect(() => {
    cargar();
  }, []);

  function abrirCrear() {
    setForm({ titulo: "", slug: "", descripcion_seo: "" });
    setSlugTocado(false);
    setErrorForm("");
    setCreando(true);
  }

  async function crear() {
    setErrorForm("");
    const titulo = form.titulo.trim();
    const slug = form.slug.trim() || generarSlug(titulo);
    if (titulo.length < 2) return setErrorForm("El título debe tener al menos 2 caracteres.");
    if (!esSlugValido(slug)) return setErrorForm("La dirección solo puede tener minúsculas, números y guiones.");
    if (tieneHtml(titulo) || tieneHtml(form.descripcion_seo)) return setErrorForm("No se permite HTML: escribe solo texto.");
    setGuardando(true);
    try {
      const nueva = await paginaService.crear({ titulo, slug, descripcion_seo: form.descripcion_seo.trim() || null, estado: "borrador" });
      toast.success("Página creada como borrador");
      setCreando(false);
      onEditar(nueva.id);
    } catch (e) {
      setErrorForm((e as Error).message || "No se pudo crear la página");
    } finally {
      setGuardando(false);
    }
  }

  async function duplicar(p: PaginaResumen) {
    try {
      const copia = await paginaService.duplicar(p.id);
      toast.success(`Copia creada como borrador: ${copia.titulo}`);
      await cargar();
    } catch (e) {
      toast.error((e as Error).message || "No se pudo duplicar la página");
    }
  }

  async function alternarPublicacion(p: PaginaResumen) {
    const estado = p.estado === "publicada" ? "oculta" : "publicada";
    try {
      await paginaService.cambiarEstado(p.id, estado);
      toast.success(estado === "publicada" ? "Página publicada" : "Página oculta");
      await cargar();
    } catch (e) {
      toast.error((e as Error).message || "No se pudo cambiar el estado");
    }
  }

  async function confirmarBorrado() {
    if (!borrando) return;
    try {
      await paginaService.eliminar(borrando.id);
      toast.success("Página eliminada");
      await cargar();
    } catch (e) {
      toast.error((e as Error).message || "No se pudo eliminar la página");
      throw e;
    }
  }

  const slugSugerido = form.titulo.trim() ? generarSlug(form.titulo) : "";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {`${paginas.length} página${paginas.length === 1 ? "" : "s"}`}. Las páginas nuevas empiezan como borrador y no se ven en el sitio hasta publicarlas.
        </p>
        <button
          type="button"
          onClick={abrirCrear}
          className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-white transition-all bg-gradient-to-r from-primary to-[#A13B55] hover:shadow-lg hover:shadow-primary/20"
        >
          <Plus className="w-4 h-4" aria-hidden="true" /> Nueva página
        </button>
      </div>

      {cargando ? (
        <div className="h-[200px] flex items-center justify-center text-muted-foreground" role="status">
          <Loader2 className="w-6 h-6 animate-spin" aria-hidden="true" />
          <span className="sr-only">Cargando páginas…</span>
        </div>
      ) : errorCarga ? (
        <div role="alert" className="flex items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          <AlertCircle className="h-4 w-4" aria-hidden="true" /> {errorCarga}
          <button type="button" onClick={cargar} className="ml-auto font-semibold underline">Reintentar</button>
        </div>
      ) : paginas.length === 0 ? (
        <EmptyState icon={FileText} title="Sin páginas" description="Todavía no hay páginas creadas." />
      ) : (
        <ul className="bg-card rounded-2xl shadow-sm border border-border divide-y divide-border/50">
          {paginas.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-3 p-4">
              <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center shrink-0" aria-hidden="true">
                {p.es_inicio ? <Home className="w-4 h-4 text-primary" /> : <FileText className="w-4 h-4 text-primary" />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold text-foreground">{p.titulo}</p>
                  <EstadoPaginaBadge estado={p.estado} />
                  {p.es_inicio && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">Inicio</span>}
                  {p.en_menu && <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">En el menú</span>}
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  <span className="font-mono">{urlPublica(p)}</span>
                  {` · ${p.total_secciones} sección${p.total_secciones === 1 ? "" : "es"}`}
                </p>
              </div>
              <div className="flex items-center gap-1">
                <button type="button" className={btnIcono} onClick={() => onEditar(p.id)} aria-label={`Editar «${p.titulo}»`} title="Editar">
                  <Pencil className="w-4 h-4" aria-hidden="true" />
                </button>
                {p.estado === "publicada" && (
                  <a href={urlPublica(p)} target="_blank" rel="noopener noreferrer" className={btnIcono} aria-label={`Ver «${p.titulo}» en el sitio (se abre en otra pestaña)`} title="Ver página">
                    <ExternalLink className="w-4 h-4" aria-hidden="true" />
                  </a>
                )}
                <button type="button" className={btnIcono} onClick={() => duplicar(p)} aria-label={`Duplicar «${p.titulo}»`} title="Duplicar">
                  <Copy className="w-4 h-4" aria-hidden="true" />
                </button>
                {!p.es_inicio && (
                  <>
                    <button
                      type="button"
                      className={btnIcono}
                      onClick={() => alternarPublicacion(p)}
                      aria-label={p.estado === "publicada" ? `Ocultar «${p.titulo}»` : `Publicar «${p.titulo}»`}
                      title={p.estado === "publicada" ? "Ocultar" : "Publicar"}
                    >
                      {p.estado === "publicada" ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
                    </button>
                    <button
                      type="button"
                      className={`${btnIcono} hover:text-destructive`}
                      onClick={() => setBorrando(p)}
                      aria-label={`Eliminar «${p.titulo}»`}
                      title="Eliminar"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <AdminModal open={creando} onOpenChange={setCreando} title="Nueva página" maxWidth="sm:max-w-md">
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            crear();
          }}
        >
          <div>
            <label htmlFor="nueva-titulo" className={labelCls}>Título</label>
            <input
              id="nueva-titulo"
              className={inputCls}
              maxLength={120}
              value={form.titulo}
              onChange={(e) => setForm({ ...form, titulo: e.target.value, slug: slugTocado ? form.slug : "" })}
              required
            />
          </div>
          <div>
            <label htmlFor="nueva-slug" className={labelCls}>Dirección (opcional)</label>
            <div className="flex items-center gap-1">
              <span className="text-sm text-muted-foreground" aria-hidden="true">/p/</span>
              <input
                id="nueva-slug"
                className={inputCls}
                maxLength={80}
                value={form.slug}
                placeholder={slugSugerido || "quienes-somos"}
                aria-describedby="nueva-slug-ayuda"
                onChange={(e) => {
                  setSlugTocado(true);
                  setForm({ ...form, slug: e.target.value.toLowerCase() });
                }}
              />
            </div>
            <p id="nueva-slug-ayuda" className="mt-1 text-xs text-muted-foreground">Si la dejas vacía se arma con el título.</p>
          </div>
          <div>
            <label htmlFor="nueva-descripcion" className={labelCls}>Descripción para buscadores (opcional)</label>
            <textarea id="nueva-descripcion" className={inputCls} rows={2} maxLength={300} value={form.descripcion_seo} onChange={(e) => setForm({ ...form, descripcion_seo: e.target.value })} />
          </div>
          {errorForm && (
            <p role="alert" className="text-xs text-destructive flex items-center gap-1">
              <AlertCircle className="w-3 h-3" aria-hidden="true" /> {errorForm}
            </p>
          )}
          <button
            type="submit"
            disabled={guardando}
            className="w-full flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-sm font-semibold transition-all bg-gradient-to-r from-primary to-[#A13B55] text-white hover:shadow-lg hover:shadow-primary/20 disabled:opacity-50"
          >
            <Save className="w-4 h-4" aria-hidden="true" /> {guardando ? "Creando..." : "Crear página"}
          </button>
        </form>
      </AdminModal>

      <ConfirmDialog
        open={!!borrando}
        onOpenChange={(o) => { if (!o) setBorrando(null); }}
        title="Eliminar página"
        description={borrando ? `¿Eliminar «${borrando.titulo}» y todas sus secciones? Dejará de verse en el sitio y esta acción no se puede deshacer.` : undefined}
        confirmLabel="Eliminar"
        destructive
        onConfirm={confirmarBorrado}
      />
    </div>
  );
}
