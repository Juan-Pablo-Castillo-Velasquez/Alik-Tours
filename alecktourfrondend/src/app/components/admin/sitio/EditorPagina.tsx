import { useEffect, useRef, useState } from "react";
import {
  AlertCircle, ArrowDown, ArrowLeft, ArrowUp, ExternalLink, Loader2, Pencil, Plus, Save, Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { paginaService, type PaginaDetalle, type Seccion } from "../../../services/sitio.service";
import { esSlugValido, tieneHtml } from "../../../utils/contenidoSeguro";
import { Switch } from "../../ui/switch";
import AdminModal from "../ui/AdminModal";
import ConfirmDialog from "../ui/ConfirmDialog";
import { cardCls, inputCls, labelCls } from "../types";
import { datosVacios, infoTipo, resumenSeccion, TIPOS_SECCION, validarDatos } from "../../sitio/tiposSeccion";
import FormularioSeccion from "./FormularioSeccion";
import { moverSeccion, urlPublica } from "./ordenSecciones";
import EstadoPaginaBadge from "./EstadoPaginaBadge";

interface Props {
  idPagina: number;
  onVolver: () => void;
}

const btnIcono =
  "p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50";

const btnPrimario =
  "inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-primary to-[#A13B55] hover:shadow-lg hover:shadow-primary/20 disabled:opacity-50 transition-all";

const btnSecundario =
  "inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium bg-muted text-foreground hover:bg-muted/70 transition-colors";

// Editor de una página del sitio: datos (título, dirección, SEO, menú) y
// secciones ordenadas. Cada cambio de sección se guarda al momento en el
// backend (mover, ocultar, borrar); el contenido de una sección se guarda
// con su propio botón.
export default function EditorPagina({ idPagina, onVolver }: Props) {
  const [pagina, setPagina] = useState<PaginaDetalle | null>(null);
  const [error, setError] = useState("");
  const [meta, setMeta] = useState({ titulo: "", slug: "", descripcion_seo: "", en_menu: false, orden_menu: 0 });
  const [guardandoMeta, setGuardandoMeta] = useState(false);
  const [errorMeta, setErrorMeta] = useState("");
  const [editando, setEditando] = useState<{ id: number; datos: Record<string, unknown> } | null>(null);
  const [erroresSeccion, setErroresSeccion] = useState<Record<string, string>>({});
  const [guardandoSeccion, setGuardandoSeccion] = useState(false);
  const [selectorAbierto, setSelectorAbierto] = useState(false);
  const [borrando, setBorrando] = useState<Seccion | null>(null);
  const [aviso, setAviso] = useState("");
  const botones = useRef(new Map<string, HTMLButtonElement | null>());
  const foco = useRef<string | null>(null);

  const aplicar = (p: PaginaDetalle) => {
    setPagina(p);
    setMeta({
      titulo: p.titulo,
      slug: p.slug,
      descripcion_seo: p.descripcion_seo ?? "",
      en_menu: p.en_menu,
      orden_menu: p.orden_menu,
    });
  };

  useEffect(() => {
    let vigente = true;
    paginaService
      .get(idPagina)
      .then((p) => vigente && aplicar(p))
      .catch((e: Error) => vigente && setError(e.message || "No se pudo cargar la página"));
    return () => {
      vigente = false;
    };
  }, [idPagina]);

  // Tras mover una sección, el foco sigue al botón que se usó (o al otro
  // si quedó deshabilitado en el extremo), para poder seguir moviendo con teclado.
  useEffect(() => {
    if (!foco.current) return;
    const el = botones.current.get(foco.current);
    if (el && !el.disabled) el.focus();
    else {
      const [id, dir] = foco.current.split(":");
      botones.current.get(`${id}:${dir === "subir" ? "bajar" : "subir"}`)?.focus();
    }
    foco.current = null;
  }, [pagina]);

  if (error) {
    return (
      <div className="space-y-4">
        <button type="button" onClick={onVolver} className={btnSecundario}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Volver a páginas
        </button>
        <p role="alert" className="text-sm text-destructive">{error}</p>
      </div>
    );
  }
  if (!pagina) {
    return (
      <div className="flex h-[200px] items-center justify-center text-muted-foreground" role="status">
        <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
        <span className="sr-only">Cargando página…</span>
      </div>
    );
  }

  const secciones = pagina.secciones;

  async function guardarMeta() {
    if (!pagina) return;
    setErrorMeta("");
    if (meta.titulo.trim().length < 2) return setErrorMeta("El título debe tener al menos 2 caracteres.");
    if (!pagina.es_inicio && !esSlugValido(meta.slug)) {
      return setErrorMeta("La dirección solo puede tener minúsculas, números y guiones (p. ej. quienes-somos).");
    }
    if (tieneHtml(meta.titulo) || tieneHtml(meta.descripcion_seo)) return setErrorMeta("No se permite HTML: escribe solo texto.");
    setGuardandoMeta(true);
    try {
      const cambios = {
        titulo: meta.titulo.trim(),
        descripcion_seo: meta.descripcion_seo.trim() || null,
        ...(pagina.es_inicio ? {} : { slug: meta.slug, en_menu: meta.en_menu, orden_menu: meta.orden_menu }),
      };
      aplicar(await paginaService.actualizar(pagina.id, cambios));
      toast.success("Datos de la página guardados");
    } catch (e) {
      setErrorMeta((e as Error).message || "No se pudieron guardar los cambios");
    } finally {
      setGuardandoMeta(false);
    }
  }

  async function mover(indice: number, delta: number) {
    if (!pagina) return;
    const nueva = moverSeccion(secciones, indice, delta);
    if (nueva === secciones) return;
    const anterior = pagina;
    const movida = secciones[indice];
    foco.current = `${movida.id}:${delta < 0 ? "subir" : "bajar"}`;
    setPagina({ ...pagina, secciones: nueva.map((s, i) => ({ ...s, orden: i })) });
    const nombre = infoTipo(movida.tipo)?.nombre ?? movida.tipo;
    setAviso(`${nombre} movida a la posición ${indice + delta + 1} de ${nueva.length}`);
    try {
      const actualizada = await paginaService.reordenar(pagina.id, nueva.map((s) => s.id));
      setPagina((p) => (p ? { ...p, secciones: actualizada.secciones } : p));
    } catch (e) {
      setPagina(anterior);
      toast.error((e as Error).message || "No se pudo cambiar el orden");
    }
  }

  async function cambiarVisible(seccion: Seccion, visible: boolean) {
    if (!pagina) return;
    setPagina({ ...pagina, secciones: secciones.map((s) => (s.id === seccion.id ? { ...s, visible } : s)) });
    try {
      await paginaService.cambiarVisibilidad(pagina.id, seccion.id, visible);
    } catch (e) {
      setPagina((p) => (p ? { ...p, secciones: p.secciones.map((s) => (s.id === seccion.id ? seccion : s)) } : p));
      toast.error((e as Error).message || "No se pudo cambiar la visibilidad");
    }
  }

  async function agregar(tipo: string) {
    if (!pagina) return;
    const info = infoTipo(tipo);
    try {
      const nueva = await paginaService.agregarSeccion(pagina.id, tipo, datosVacios(info?.campos ?? []));
      setPagina({ ...pagina, secciones: [...secciones, nueva] });
      setSelectorAbierto(false);
      toast.success(`Sección «${info?.nombre ?? tipo}» agregada al final`);
      if (info && info.campos.length > 0) {
        setEditando({ id: nueva.id, datos: nueva.datos });
        setErroresSeccion({});
      }
    } catch (e) {
      toast.error((e as Error).message || "No se pudo agregar la sección");
    }
  }

  async function guardarSeccion(seccion: Seccion) {
    if (!pagina || !editando) return;
    const campos = infoTipo(seccion.tipo)?.campos ?? [];
    const errores = validarDatos(campos, editando.datos);
    setErroresSeccion(errores);
    if (Object.keys(errores).length > 0) return;
    setGuardandoSeccion(true);
    try {
      const actualizada = await paginaService.actualizarSeccion(pagina.id, seccion.id, editando.datos);
      setPagina({ ...pagina, secciones: secciones.map((s) => (s.id === seccion.id ? actualizada : s)) });
      setEditando(null);
      toast.success("Sección guardada");
    } catch (e) {
      toast.error((e as Error).message || "No se pudo guardar la sección");
    } finally {
      setGuardandoSeccion(false);
    }
  }

  async function confirmarBorrado() {
    if (!pagina || !borrando) return;
    try {
      await paginaService.eliminarSeccion(pagina.id, borrando.id);
      setPagina({ ...pagina, secciones: secciones.filter((s) => s.id !== borrando.id).map((s, i) => ({ ...s, orden: i })) });
      if (editando?.id === borrando.id) setEditando(null);
      toast.success("Sección eliminada");
    } catch (e) {
      toast.error((e as Error).message || "No se pudo eliminar la sección");
      throw e;
    }
  }

  const contenido = TIPOS_SECCION.filter((t) => t.grupo === "contenido");
  const bloquesInicio = TIPOS_SECCION.filter((t) => t.grupo === "inicio");

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button type="button" onClick={onVolver} className={btnSecundario}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Volver a páginas
          </button>
          <h3 className="truncate text-lg font-bold text-foreground">{pagina.titulo}</h3>
          <EstadoPaginaBadge estado={pagina.estado} />
        </div>
        {pagina.estado === "publicada" && (
          <a href={urlPublica(pagina)} target="_blank" rel="noopener noreferrer" className={btnSecundario}>
            <ExternalLink className="h-4 w-4" aria-hidden="true" /> Ver página
            <span className="sr-only"> (se abre en otra pestaña)</span>
          </a>
        )}
      </div>

      {/* ── Datos de la página ── */}
      <section className={cardCls} aria-labelledby="datos-pagina">
        <h4 id="datos-pagina" className="mb-4 text-base font-semibold text-foreground">Datos de la página</h4>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="pagina-titulo" className={labelCls}>Título</label>
            <input id="pagina-titulo" className={inputCls} maxLength={120} value={meta.titulo} onChange={(e) => setMeta({ ...meta, titulo: e.target.value })} />
          </div>
          <div>
            <label htmlFor="pagina-slug" className={labelCls}>Dirección</label>
            <div className="flex items-center gap-1">
              <span className="text-sm text-muted-foreground" aria-hidden="true">/p/</span>
              <input
                id="pagina-slug"
                className={inputCls}
                maxLength={80}
                value={pagina.es_inicio ? "" : meta.slug}
                placeholder={pagina.es_inicio ? "Es la página principal (/)" : undefined}
                disabled={pagina.es_inicio}
                aria-describedby="pagina-slug-ayuda"
                onChange={(e) => setMeta({ ...meta, slug: e.target.value.toLowerCase() })}
              />
            </div>
            <p id="pagina-slug-ayuda" className="mt-1 text-xs text-muted-foreground">
              {pagina.es_inicio ? "La dirección del inicio no se puede cambiar." : "Minúsculas, números y guiones."}
            </p>
          </div>
          <div className="md:col-span-2">
            <label htmlFor="pagina-descripcion" className={labelCls}>Descripción para buscadores (opcional)</label>
            <textarea id="pagina-descripcion" className={inputCls} rows={2} maxLength={300} value={meta.descripcion_seo} aria-describedby="pagina-descripcion-cuenta" onChange={(e) => setMeta({ ...meta, descripcion_seo: e.target.value })} />
            <p id="pagina-descripcion-cuenta" className="mt-1 text-xs text-muted-foreground">{`${meta.descripcion_seo.length}/300 caracteres`}</p>
          </div>
          {!pagina.es_inicio && (
            <>
              <div className="flex items-center gap-3">
                <Switch id="pagina-en-menu" checked={meta.en_menu} onCheckedChange={(v) => setMeta({ ...meta, en_menu: v })} />
                <label htmlFor="pagina-en-menu" className="text-sm text-foreground">Mostrar en el menú «Más» y en el pie de página</label>
              </div>
              <div>
                <label htmlFor="pagina-orden-menu" className={labelCls}>Posición en el menú</label>
                <input id="pagina-orden-menu" type="number" min={0} max={999} className={inputCls} value={meta.orden_menu} onChange={(e) => setMeta({ ...meta, orden_menu: Math.max(0, Math.min(999, Number(e.target.value) || 0)) })} />
              </div>
            </>
          )}
        </div>
        {errorMeta && (
          <p role="alert" className="mt-3 flex items-center gap-1 text-xs text-destructive">
            <AlertCircle className="h-3 w-3" aria-hidden="true" /> {errorMeta}
          </p>
        )}
        <div className="mt-4 flex justify-end">
          <button type="button" onClick={guardarMeta} disabled={guardandoMeta} className={btnPrimario}>
            <Save className="h-4 w-4" aria-hidden="true" /> {guardandoMeta ? "Guardando..." : "Guardar datos"}
          </button>
        </div>
      </section>

      {/* ── Secciones ── */}
      <section className={cardCls} aria-labelledby="secciones-pagina">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 id="secciones-pagina" className="text-base font-semibold text-foreground">Secciones</h4>
            <p className="text-xs text-muted-foreground">Se muestran en este orden. Las ocultas no se ven en el sitio.</p>
          </div>
          <button type="button" onClick={() => setSelectorAbierto(true)} className={btnPrimario}>
            <Plus className="h-4 w-4" aria-hidden="true" /> Agregar sección
          </button>
        </div>
        <p className="sr-only" aria-live="polite">{aviso}</p>

        {secciones.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
            Esta página todavía no tiene secciones.
          </p>
        ) : (
          <ol className="space-y-2">
            {secciones.map((s, i) => {
              const info = infoTipo(s.tipo);
              const nombre = info?.nombre ?? s.tipo;
              const resumen = resumenSeccion(s.datos);
              const abierta = editando?.id === s.id;
              return (
                <li key={s.id} className={`rounded-xl border border-border ${s.visible ? "bg-card" : "bg-muted/40"}`}>
                  <div className="flex flex-wrap items-center gap-3 p-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-xs font-bold text-primary" aria-hidden="true">
                      {i + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-foreground">
                        {nombre}
                        {!s.visible && <span className="ml-2 text-xs font-normal text-muted-foreground">(oculta)</span>}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">{resumen || info?.descripcion}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Switch
                        checked={s.visible}
                        onCheckedChange={(v) => cambiarVisible(s, v)}
                        aria-label={`Mostrar «${nombre}» en el sitio`}
                      />
                      <button
                        type="button"
                        ref={(el) => { botones.current.set(`${s.id}:subir`, el); }}
                        className={btnIcono}
                        disabled={i === 0}
                        onClick={() => mover(i, -1)}
                        aria-label={`Subir «${nombre}»`}
                        title="Subir"
                      >
                        <ArrowUp className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        ref={(el) => { botones.current.set(`${s.id}:bajar`, el); }}
                        className={btnIcono}
                        disabled={i === secciones.length - 1}
                        onClick={() => mover(i, 1)}
                        aria-label={`Bajar «${nombre}»`}
                        title="Bajar"
                      >
                        <ArrowDown className="h-4 w-4" aria-hidden="true" />
                      </button>
                      {info && info.campos.length > 0 && (
                        <button
                          type="button"
                          className={btnIcono}
                          aria-expanded={abierta}
                          onClick={() => {
                            setErroresSeccion({});
                            setEditando(abierta ? null : { id: s.id, datos: { ...datosVacios(info.campos), ...s.datos } });
                          }}
                          aria-label={`Editar «${nombre}»`}
                          title="Editar"
                        >
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                        </button>
                      )}
                      <button
                        type="button"
                        className={`${btnIcono} hover:text-destructive`}
                        onClick={() => setBorrando(s)}
                        aria-label={`Eliminar «${nombre}»`}
                        title="Eliminar"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  {abierta && info && (
                    <div className="border-t border-border p-4">
                      <FormularioSeccion
                        campos={info.campos}
                        datos={editando.datos}
                        onChange={(datos) => setEditando({ id: s.id, datos })}
                        errores={erroresSeccion}
                      />
                      {Object.keys(erroresSeccion).length > 0 && (
                        <p role="alert" className="mt-3 text-xs text-destructive">Revisa los campos marcados.</p>
                      )}
                      <div className="mt-4 flex justify-end gap-2">
                        <button type="button" className={btnSecundario} onClick={() => setEditando(null)}>Cancelar</button>
                        <button type="button" className={btnPrimario} disabled={guardandoSeccion} onClick={() => guardarSeccion(s)}>
                          <Save className="h-4 w-4" aria-hidden="true" /> {guardandoSeccion ? "Guardando..." : "Guardar sección"}
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}
        {secciones.some((s) => s.tipo.startsWith("inicio_")) && (
          <p className="mt-3 text-xs text-muted-foreground">
            Los bloques del inicio muestran contenido que se administra en su propio módulo (hoteles, vuelos, banners, reseñas…). Aquí solo se ordenan u ocultan.
          </p>
        )}
      </section>

      <AdminModal open={selectorAbierto} onOpenChange={setSelectorAbierto} title="Agregar sección" maxWidth="sm:max-w-2xl">
        <div className="space-y-5">
          {[
            { titulo: "Contenido", tipos: contenido },
            { titulo: "Bloques del inicio", tipos: bloquesInicio },
          ].map((grupo) => (
            <div key={grupo.titulo}>
              <h5 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{grupo.titulo}</h5>
              <ul className="grid gap-2 sm:grid-cols-2">
                {grupo.tipos.map((t) => (
                  <li key={t.tipo}>
                    <button
                      type="button"
                      onClick={() => agregar(t.tipo)}
                      className="h-full w-full rounded-xl border border-border bg-card p-3 text-left transition-colors hover:border-primary/40 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                    >
                      <span className="block text-sm font-semibold text-foreground">{t.nombre}</span>
                      <span className="block text-xs text-muted-foreground">{t.descripcion}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </AdminModal>

      <ConfirmDialog
        open={!!borrando}
        onOpenChange={(o) => { if (!o) setBorrando(null); }}
        title="Eliminar sección"
        description={borrando ? `¿Eliminar la sección «${infoTipo(borrando.tipo)?.nombre ?? borrando.tipo}»? Esta acción no se puede deshacer.` : undefined}
        confirmLabel="Eliminar"
        destructive
        onConfirm={confirmarBorrado}
      />
    </div>
  );
}
