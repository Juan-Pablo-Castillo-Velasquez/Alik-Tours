import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle, CalendarClock, Copy, ExternalLink, Eye, EyeOff, FileText, Home, Loader2, Pencil, Plus, RotateCcw, Search, Trash2,
} from "lucide-react";
import { toast } from "sonner";
import {
  paginaService, type AccionMasiva, type PaginaResumen, type PlantillaPagina,
} from "../../../services/sitio.service";
import { esSlugValido, generarSlug, tieneHtml } from "../../../utils/contenidoSeguro";
import { normalizarTexto } from "../../../utils/normalizarTexto";
import { confirmar } from "../../../utils/confirmar";
import AdminModal from "../ui/AdminModal";
import { inputCls, labelCls } from "../types";
import EstadoPaginaBadge from "./EstadoPaginaBadge";
import { btnFantasma, btnIcono, btnPrimario, btnSecundario } from "./estilosPanel";
import { formatoFecha } from "./fechasPanel";
import { MiniaturaBloque } from "./GaleriaBloques";
import { urlPublica } from "./ordenSecciones";

// Gestión de páginas: búsqueda, filtros por estado, acciones masivas,
// papelera (restaurar o borrar definitivo) y creación desde plantillas.

interface Props {
  onEditar: (id: number) => void;
}

type Filtro = "todas" | "publicada" | "borrador" | "oculta" | "programadas" | "sin_publicar" | "papelera";

const FILTROS: { id: Filtro; etiqueta: string }[] = [
  { id: "todas", etiqueta: "Todas" },
  { id: "publicada", etiqueta: "Publicadas" },
  { id: "borrador", etiqueta: "Borradores" },
  { id: "oculta", etiqueta: "Ocultas" },
  { id: "sin_publicar", etiqueta: "Con cambios sin publicar" },
  { id: "programadas", etiqueta: "Programadas" },
  { id: "papelera", etiqueta: "Papelera" },
];

const PLANTILLAS: { id: PlantillaPagina; nombre: string; descripcion: string; bloques: string[] }[] = [
  { id: "en_blanco", nombre: "En blanco", descripcion: "Empieza sin secciones.", bloques: [] },
  { id: "sobre_nosotros", nombre: "Sobre nosotros", descripcion: "Portada, historia, beneficios y testimonios.", bloques: ["hero", "texto_enriquecido", "tarjetas"] },
  { id: "destino", nombre: "Destino", descripcion: "Portada con foto, galería, paquetes del destino y mapa.", bloques: ["hero", "galeria", "destacados"] },
  { id: "promocion", nombre: "Promoción", descripcion: "Oferta destacada, paquetes y condiciones.", bloques: ["hero", "destacados", "llamado_accion"] },
  { id: "contacto", nombre: "Contacto", descripcion: "Texto, formulario de contacto y mapa.", bloques: ["texto_enriquecido", "contacto", "mapa"] },
  { id: "preguntas", nombre: "Preguntas frecuentes", descripcion: "Acordeón de preguntas y un llamado a escribir.", bloques: ["preguntas", "llamado_accion"] },
];

function coincide(p: PaginaResumen, filtro: Filtro): boolean {
  if (filtro === "todas" || filtro === "papelera") return true;
  if (filtro === "programadas") return !!p.publicar_en;
  if (filtro === "sin_publicar") return !!p.cambios_sin_publicar;
  return p.estado === filtro;
}

export default function TabPaginas({ onEditar }: Props) {
  const [paginas, setPaginas] = useState<PaginaResumen[]>([]);
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const [busqueda, setBusqueda] = useState("");
  const [elegidas, setElegidas] = useState<Set<number>>(new Set());
  const [ocupado, setOcupado] = useState(false);
  const [creando, setCreando] = useState(false);
  const [form, setForm] = useState({ titulo: "", slug: "", plantilla: "en_blanco" as PlantillaPagina });
  const [slugTocado, setSlugTocado] = useState(false);
  const [errorForm, setErrorForm] = useState("");
  const [guardando, setGuardando] = useState(false);
  const enPapelera = filtro === "papelera";

  const cargar = async (papelera = enPapelera) => {
    setCargando(true);
    setErrorCarga("");
    try {
      setPaginas(await paginaService.listar(papelera));
    } catch (e) {
      setErrorCarga((e as Error).message || "No se pudieron cargar las páginas");
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    setElegidas(new Set());
    cargar(enPapelera);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enPapelera]);

  const visibles = useMemo(() => {
    const q = normalizarTexto(busqueda.trim());
    return paginas.filter((p) => coincide(p, filtro) && (!q || normalizarTexto(`${p.titulo} ${p.slug}`).includes(q)));
  }, [paginas, filtro, busqueda]);

  const seleccionables = visibles.filter((p) => !p.es_inicio);
  const todasElegidas = seleccionables.length > 0 && seleccionables.every((p) => elegidas.has(p.id));

  function alternar(id: number) {
    setElegidas((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  async function accionMasiva(accion: AccionMasiva) {
    const ids = [...elegidas];
    if (!ids.length) return;
    if (accion === "eliminar_definitivo") {
      const ok = await confirmar({
        titulo: `¿Borrar ${ids.length} página${ids.length === 1 ? "" : "s"} para siempre?`,
        mensaje: "Se borran con todas sus secciones y su historial. No se puede deshacer.",
        confirmar: "Borrar para siempre",
        peligro: true,
      });
      if (!ok) return;
    }
    setOcupado(true);
    try {
      const r = await paginaService.acciones(ids, accion);
      const textos: Record<AccionMasiva, string> = {
        publicar: "publicada",
        ocultar: "oculta",
        borrador: "pasada a borrador",
        papelera: "movida a la papelera",
        restaurar: "restaurada",
        eliminar_definitivo: "borrada",
      };
      if (r.aplicadas.length) toast.success(`${r.aplicadas.length} página${r.aplicadas.length === 1 ? "" : "s"} ${textos[accion]}${r.aplicadas.length === 1 ? "" : "s"}`);
      if (r.omitidas.length) toast.warning(`${r.omitidas.length} sin cambios: ${r.omitidas.map((o) => o.motivo).join(" ")}`);
      setElegidas(new Set());
      await cargar();
    } catch (e) {
      toast.error((e as Error).message || "No se pudo aplicar la acción");
    } finally {
      setOcupado(false);
    }
  }

  async function unaAccion(p: PaginaResumen, accion: AccionMasiva) {
    setElegidas(new Set([p.id]));
    setOcupado(true);
    try {
      if (accion === "eliminar_definitivo") {
        const ok = await confirmar({
          titulo: `¿Borrar «${p.titulo}» para siempre?`,
          mensaje: "Se borra con todas sus secciones y su historial. No se puede deshacer.",
          confirmar: "Borrar para siempre",
          peligro: true,
        });
        if (!ok) return;
        await paginaService.eliminarDefinitivo(p.id);
        toast.success("Página borrada");
      } else if (accion === "papelera") {
        await paginaService.eliminar(p.id);
        toast.success(`«${p.titulo}» se movió a la papelera`, {
          action: {
            label: "Deshacer",
            onClick: async () => {
              await paginaService.restaurar(p.id);
              toast.success("Página restaurada como borrador");
              await cargar();
            },
          },
        });
      } else if (accion === "restaurar") {
        await paginaService.restaurar(p.id);
        toast.success("Página restaurada como borrador");
      } else if (accion === "publicar") {
        await paginaService.publicar(p.id);
        toast.success("Página publicada");
      } else {
        await paginaService.cambiarEstado(p.id, accion === "ocultar" ? "oculta" : "borrador");
        toast.success(accion === "ocultar" ? "Página oculta" : "Página pasada a borrador");
      }
      await cargar();
    } catch (e) {
      toast.error((e as Error).message || "No se pudo completar la acción");
    } finally {
      setElegidas(new Set());
      setOcupado(false);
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

  function abrirCrear() {
    setForm({ titulo: "", slug: "", plantilla: "en_blanco" });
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
    if (tieneHtml(titulo)) return setErrorForm("No se permite HTML: escribe solo texto.");
    setGuardando(true);
    try {
      const nueva = await paginaService.crear({ titulo, slug: form.slug.trim() ? slug : undefined, plantilla: form.plantilla, estado: "borrador" });
      toast.success(form.plantilla === "en_blanco" ? "Página creada como borrador" : "Página creada con contenido de ejemplo: reemplaza lo marcado «Ejemplo»");
      setCreando(false);
      onEditar(nueva.id);
    } catch (e) {
      setErrorForm((e as Error).message || "No se pudo crear la página");
    } finally {
      setGuardando(false);
    }
  }

  const conteo = (f: Filtro) => (f === "papelera" ? null : paginas.filter((p) => coincide(p, f)).length);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <label htmlFor="buscar-pagina" className="sr-only">Buscar páginas</label>
          <input id="buscar-pagina" className={`${inputCls} pl-9`} placeholder="Buscar por título o dirección" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
        </div>
        <button type="button" onClick={abrirCrear} className={btnPrimario}>
          <Plus className="h-4 w-4" aria-hidden="true" /> Nueva página
        </button>
      </div>

      <div role="group" aria-label="Filtrar por estado" className="flex flex-wrap gap-1.5">
        {FILTROS.map((f) => {
          const activo = filtro === f.id;
          const n = enPapelera ? null : conteo(f.id);
          return (
            <button
              key={f.id}
              type="button"
              aria-pressed={activo}
              onClick={() => {
                setFiltro(f.id);
                setElegidas(new Set());
              }}
              className={`inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${
                activo ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:text-foreground"
              }`}
            >
              {f.id === "papelera" && <Trash2 className="h-3 w-3" aria-hidden="true" />}
              {f.etiqueta}
              {n !== null && <span className="tabular-nums opacity-70">{n}</span>}
            </button>
          );
        })}
      </div>

      {elegidas.size > 0 && !ocupado && (
        <div role="region" aria-label="Acciones para las páginas elegidas" className="flex flex-wrap items-center gap-2 rounded-xl border border-primary/30 bg-primary/5 p-2 pl-3">
          <span className="text-sm font-semibold text-foreground">{`${elegidas.size} elegida${elegidas.size === 1 ? "" : "s"}`}</span>
          <span className="flex-1" />
          {enPapelera ? (
            <>
              <button type="button" className={btnSecundario} onClick={() => accionMasiva("restaurar")}>
                <RotateCcw className="h-4 w-4" aria-hidden="true" /> Restaurar
              </button>
              <button type="button" className={`${btnSecundario} text-destructive`} onClick={() => accionMasiva("eliminar_definitivo")}>
                <Trash2 className="h-4 w-4" aria-hidden="true" /> Borrar para siempre
              </button>
            </>
          ) : (
            <>
              <button type="button" className={btnSecundario} onClick={() => accionMasiva("publicar")}>
                <Eye className="h-4 w-4" aria-hidden="true" /> Publicar
              </button>
              <button type="button" className={btnSecundario} onClick={() => accionMasiva("ocultar")}>
                <EyeOff className="h-4 w-4" aria-hidden="true" /> Ocultar
              </button>
              <button type="button" className={`${btnSecundario} text-destructive`} onClick={() => accionMasiva("papelera")}>
                <Trash2 className="h-4 w-4" aria-hidden="true" /> Mover a la papelera
              </button>
            </>
          )}
          <button type="button" className={btnFantasma} onClick={() => setElegidas(new Set())}>Cancelar</button>
        </div>
      )}

      {cargando ? (
        <div className="space-y-2" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-16 animate-pulse rounded-xl bg-muted" />
          ))}
          <span className="sr-only">Cargando páginas…</span>
        </div>
      ) : errorCarga ? (
        <div role="alert" className="flex items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          <AlertCircle className="h-4 w-4" aria-hidden="true" /> {errorCarga}
          <button type="button" onClick={() => cargar()} className="ml-auto font-semibold underline">Reintentar</button>
        </div>
      ) : visibles.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border px-6 py-12 text-center">
          {enPapelera ? <Trash2 className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden="true" /> : <FileText className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden="true" />}
          <p className="mt-3 font-semibold text-foreground">
            {enPapelera ? "La papelera está vacía" : busqueda ? `Ninguna página coincide con «${busqueda}»` : "No hay páginas con este estado"}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {enPapelera ? "Las páginas que elimines quedan aquí hasta que las restaures o las borres para siempre." : "Crea una página nueva desde una plantilla para empezar rápido."}
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-border bg-card">
          <div className="flex items-center gap-3 border-b border-border bg-muted/40 px-4 py-2">
            <input
              type="checkbox"
              aria-label="Elegir todas las páginas de la lista"
              className="h-4 w-4 accent-[var(--primary)]"
              checked={todasElegidas}
              disabled={seleccionables.length === 0}
              onChange={() => setElegidas(todasElegidas ? new Set() : new Set(seleccionables.map((p) => p.id)))}
            />
            <span className="text-xs font-semibold text-muted-foreground">{`${visibles.length} página${visibles.length === 1 ? "" : "s"}`}</span>
          </div>
          <ul className="divide-y divide-border/60">
            {visibles.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <input
                  type="checkbox"
                  aria-label={`Elegir «${p.titulo}»`}
                  className="h-4 w-4 accent-[var(--primary)] disabled:opacity-30"
                  checked={elegidas.has(p.id)}
                  disabled={p.es_inicio}
                  onChange={() => alternar(p.id)}
                />
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10" aria-hidden="true">
                  {p.es_inicio ? <Home className="h-4 w-4 text-primary" /> : <FileText className="h-4 w-4 text-primary" />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {enPapelera ? (
                      <p className="text-sm font-semibold text-foreground">{p.titulo}</p>
                    ) : (
                      <button type="button" onClick={() => onEditar(p.id)} className="rounded text-left text-sm font-semibold text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50">
                        {p.titulo}
                      </button>
                    )}
                    <EstadoPaginaBadge estado={p.estado} />
                    {p.es_inicio && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">Inicio</span>}
                    {p.cambios_sin_publicar && p.tiene_publicacion && !enPapelera && (
                      <span className="rounded-full bg-[var(--gold)]/15 px-2 py-0.5 text-xs font-medium text-foreground">Cambios sin publicar</span>
                    )}
                    {p.publicar_en && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2 py-0.5 text-xs font-medium text-sky-700 dark:text-sky-300">
                        <CalendarClock className="h-3 w-3" aria-hidden="true" /> {formatoFecha(p.publicar_en)}
                      </span>
                    )}
                    {p.en_menu && <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">En el menú</span>}
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    <span className="font-mono">{urlPublica(p)}</span>
                    {` · ${p.total_secciones} ${p.total_secciones === 1 ? "sección" : "secciones"}`}
                    {enPapelera && p.eliminado_en ? ` · en la papelera desde el ${formatoFecha(p.eliminado_en)}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-0.5">
                  {enPapelera ? (
                    <>
                      <button type="button" className={btnFantasma} onClick={() => unaAccion(p, "restaurar")} disabled={ocupado}>
                        <RotateCcw className="h-4 w-4" aria-hidden="true" /> Restaurar
                      </button>
                      <button type="button" className={`${btnIcono} hover:text-destructive`} onClick={() => unaAccion(p, "eliminar_definitivo")} aria-label={`Borrar «${p.titulo}» para siempre`} title="Borrar para siempre" disabled={ocupado}>
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </>
                  ) : (
                    <>
                      <button type="button" className={btnIcono} onClick={() => onEditar(p.id)} aria-label={`Editar «${p.titulo}»`} title="Editar">
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                      </button>
                      {(p.estado === "publicada" || (p.estado === "oculta" && p.acceso_por_enlace)) && (
                        <a href={urlPublica(p)} target="_blank" rel="noopener noreferrer" className={btnIcono} aria-label={`Ver «${p.titulo}» en el sitio (se abre en otra pestaña)`} title="Ver en el sitio">
                          <ExternalLink className="h-4 w-4" aria-hidden="true" />
                        </a>
                      )}
                      <button type="button" className={btnIcono} onClick={() => duplicar(p)} aria-label={`Duplicar «${p.titulo}»`} title="Duplicar">
                        <Copy className="h-4 w-4" aria-hidden="true" />
                      </button>
                      {!p.es_inicio && (
                        <>
                          <button
                            type="button"
                            className={btnIcono}
                            onClick={() => unaAccion(p, p.estado === "publicada" ? "ocultar" : "publicar")}
                            aria-label={p.estado === "publicada" ? `Ocultar «${p.titulo}»` : `Publicar «${p.titulo}»`}
                            title={p.estado === "publicada" ? "Ocultar" : "Publicar"}
                            disabled={ocupado}
                          >
                            {p.estado === "publicada" ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                          </button>
                          <button
                            type="button"
                            className={`${btnIcono} hover:text-destructive`}
                            onClick={() => unaAccion(p, "papelera")}
                            aria-label={`Mover «${p.titulo}» a la papelera`}
                            title="Mover a la papelera"
                            disabled={ocupado}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </>
                      )}
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {ocupado && (
            <p role="status" className="flex items-center gap-2 border-t border-border px-4 py-2 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> Aplicando…
            </p>
          )}
        </div>
      )}

      <AdminModal open={creando} onOpenChange={setCreando} title="Nueva página" maxWidth="sm:max-w-2xl">
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            crear();
          }}
        >
          <fieldset>
            <legend className={labelCls}>Plantilla</legend>
            <div role="radiogroup" aria-label="Plantilla" className="grid gap-2 sm:grid-cols-3">
              {PLANTILLAS.map((pl) => {
                const activa = form.plantilla === pl.id;
                return (
                  <button
                    key={pl.id}
                    type="button"
                    role="radio"
                    aria-checked={activa}
                    onClick={() => setForm({ ...form, plantilla: pl.id })}
                    className={`flex flex-col gap-2 rounded-xl border p-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${
                      activa ? "border-primary bg-primary/5" : "border-border hover:border-primary/30"
                    }`}
                  >
                    <span className="flex flex-col gap-1" aria-hidden="true">
                      {pl.bloques.length === 0 ? (
                        <span className="flex h-16 items-center justify-center rounded-lg border border-dashed border-border text-xs text-muted-foreground">Vacía</span>
                      ) : (
                        <span className="block origin-top scale-y-[0.6] -mb-6">
                          <MiniaturaBloque tipo={pl.bloques[0]} />
                        </span>
                      )}
                    </span>
                    <span className="text-sm font-semibold text-foreground">{pl.nombre}</span>
                    <span className="text-xs leading-snug text-muted-foreground">{pl.descripcion}</span>
                  </button>
                );
              })}
            </div>
            {form.plantilla !== "en_blanco" && (
              <p className="mt-2 text-xs text-muted-foreground">El contenido de muestra dice «Ejemplo» para que no se publique por error. Nunca incluye testimonios inventados.</p>
            )}
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-2">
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
                  placeholder={form.titulo.trim() ? generarSlug(form.titulo) : "quienes-somos"}
                  aria-describedby="nueva-slug-ayuda"
                  onChange={(e) => {
                    setSlugTocado(true);
                    setForm({ ...form, slug: e.target.value.toLowerCase() });
                  }}
                />
              </div>
              <p id="nueva-slug-ayuda" className="mt-1 text-xs text-muted-foreground">Si la dejas vacía se arma con el título.</p>
            </div>
          </div>
          {errorForm && (
            <p role="alert" className="flex items-center gap-1 text-xs text-destructive">
              <AlertCircle className="h-3 w-3" aria-hidden="true" /> {errorForm}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" className={btnSecundario} onClick={() => setCreando(false)}>Cancelar</button>
            <button type="submit" disabled={guardando} className={btnPrimario}>
              {guardando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
              {guardando ? "Creando…" : "Crear y editar"}
            </button>
          </div>
        </form>
      </AdminModal>
    </div>
  );
}
