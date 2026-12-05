import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle, ArrowLeft, CalendarClock, Check, ChevronLeft, CloudUpload, Copy, ExternalLink, Eye, EyeOff, History,
  Loader2, Monitor, PanelRight, Plus, Smartphone, Tablet, Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { paginaService, type CambiosSeccion, type PaginaDetalle, type Seccion } from "../../../services/sitio.service";
import { normalizarEstilo, validarEstilo, type EstiloSeccion } from "../../sitio/estiloSeccion";
import { datosIniciales, datosVacios, infoTipo, validarDatos, type TipoSeccionInfo } from "../../sitio/tiposSeccion";
import ConfirmDialog from "../ui/ConfirmDialog";
import AjustesPagina from "./AjustesPagina";
import { DialogoHistorial, DialogoProgramar } from "./DialogosPublicacion";
import EstadoPaginaBadge from "./EstadoPaginaBadge";
import { btnFantasma, btnIcono, btnPrimario, btnSecundario, grupoSegmentos, segmento } from "./estilosPanel";
import { formatoFecha } from "./fechasPanel";
import FormularioSeccion from "./FormularioSeccion";
import GaleriaBloques, { CatalogoBloques } from "./GaleriaBloques";
import LienzoVistaPrevia from "./LienzoVistaPrevia";
import ListaCapas from "./ListaCapas";
import { moverSeccion, urlPublica } from "./ordenSecciones";
import PanelDiseno from "./PanelDiseno";
import type { Dispositivo } from "./protocoloLienzo";

// Editor visual de una página (y del inicio): a pantalla completa, con la
// página pintada tal como se verá (mismo RenderSecciones) a un lado y el
// panel de propiedades al otro. Todo lo que se edita es el BORRADOR y se
// guarda solo (autoguardado); el público ve los cambios al pulsar «Publicar».

const ESPERA_AUTOGUARDADO = 700;

type EstadoGuardado = "guardado" | "pendiente" | "guardando" | "error";

interface Props {
  idPagina: number;
  onVolver: () => void;
  /** "en-linea" pinta la vista previa sin iframe (pruebas). */
  modoLienzo?: "iframe" | "en-linea";
}

const DISPOSITIVOS: { id: Dispositivo; etiqueta: string; Icono: typeof Monitor }[] = [
  { id: "escritorio", etiqueta: "Computador", Icono: Monitor },
  { id: "tableta", etiqueta: "Tableta", Icono: Tablet },
  { id: "movil", etiqueta: "Celular", Icono: Smartphone },
];

export default function EditorVisual({ idPagina, onVolver, modoLienzo = "iframe" }: Props) {
  const [pagina, setPagina] = useState<PaginaDetalle | null>(null);
  const [errorCarga, setErrorCarga] = useState("");
  const [seleccionada, setSeleccionada] = useState<number | null>(null);
  const [pestana, setPestana] = useState<"secciones" | "agregar" | "pagina">("secciones");
  // Dónde inserta el panel «Agregar»: debajo de la última sección elegida
  // (id) o, sin ninguna, al final de la página.
  const [ancla, setAncla] = useState<number | null>(null);
  const [subpestana, setSubpestana] = useState<"contenido" | "diseno">("contenido");
  const [dispositivo, setDispositivo] = useState<Dispositivo>("escritorio");
  const [vistaMovil, setVistaMovil] = useState<"panel" | "lienzo">("panel");
  const [galeria, setGaleria] = useState<{ abierta: boolean; posicion: number | null }>({ abierta: false, posicion: null });
  const [borrando, setBorrando] = useState<Seccion | null>(null);
  const [historial, setHistorial] = useState(false);
  const [programar, setProgramar] = useState(false);
  const [guardado, setGuardado] = useState<EstadoGuardado>("guardado");
  const [errores, setErrores] = useState<Record<number, { datos: Record<string, string>; estilo?: string; servidor?: string }>>({});
  const [publicando, setPublicando] = useState(false);
  const [aviso, setAviso] = useState("");

  const pendientes = useRef(new Map<number, CambiosSeccion>());
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const paginaRef = useRef<PaginaDetalle | null>(null);
  paginaRef.current = pagina;

  useEffect(() => {
    let vigente = true;
    paginaService
      .get(idPagina)
      .then((p) => {
        if (!vigente) return;
        setPagina(p);
        requestAnimationFrame(() => titulo.current?.focus());
      })
      .catch((e: Error) => vigente && setErrorCarga(e.message || "No se pudo cargar la página"));
    return () => {
      vigente = false;
    };
  }, [idPagina]);

  // El panel de atrás no se desplaza mientras el editor ocupa la pantalla.
  useEffect(() => {
    const anterior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = anterior;
    };
  }, []);

  // ─── Autoguardado del borrador ──────────────────────────────────────────

  const guardarPendientes = useCallback(async (): Promise<boolean> => {
    if (temporizador.current) clearTimeout(temporizador.current);
    temporizador.current = null;
    const p = paginaRef.current;
    if (!p || pendientes.current.size === 0) return true;
    const lote = [...pendientes.current.entries()];
    pendientes.current.clear();
    setGuardado("guardando");
    let ok = true;
    for (const [idSeccion, cambios] of lote) {
      try {
        const respuesta = await paginaService.actualizarSeccion(p.id, idSeccion, cambios);
        // Si mientras tanto hubo otra edición de la misma sección, gana la local.
        if (!pendientes.current.has(idSeccion)) {
          setPagina((actual) =>
            actual ? { ...actual, secciones: actual.secciones.map((s) => (s.id === idSeccion ? { ...s, ...respuesta } : s)) } : actual,
          );
        }
        setErrores((e) => {
          if (!e[idSeccion]?.servidor) return e;
          const copia = { ...e };
          copia[idSeccion] = { ...copia[idSeccion], servidor: undefined };
          return copia;
        });
      } catch (e) {
        ok = false;
        const mensaje = (e as Error).message || "No se pudo guardar";
        setErrores((prev) => ({ ...prev, [idSeccion]: { datos: prev[idSeccion]?.datos ?? {}, servidor: mensaje } }));
      }
    }
    setGuardado(ok ? (pendientes.current.size ? "pendiente" : "guardado") : "error");
    if (ok) setPagina((actual) => (actual ? { ...actual, cambios_sin_publicar: true } : actual));
    return ok;
  }, []);

  useEffect(
    () => () => {
      // Al salir del editor, lo pendiente se guarda igual.
      if (temporizador.current) clearTimeout(temporizador.current);
      if (pendientes.current.size) void guardarPendientes();
    },
    [guardarPendientes],
  );

  function encolar(idSeccion: number, cambios: CambiosSeccion) {
    pendientes.current.set(idSeccion, { ...pendientes.current.get(idSeccion), ...cambios });
    setGuardado("pendiente");
    if (temporizador.current) clearTimeout(temporizador.current);
    temporizador.current = setTimeout(() => void guardarPendientes(), ESPERA_AUTOGUARDADO);
  }

  function cambiarDatos(s: Seccion, datos: Record<string, unknown>) {
    const campos = infoTipo(s.tipo)?.campos ?? [];
    const e = validarDatos(campos, datos);
    setPagina((p) => (p ? { ...p, secciones: p.secciones.map((x) => (x.id === s.id ? { ...x, datos } : x)) } : p));
    setErrores((prev) => ({ ...prev, [s.id]: { ...prev[s.id], datos: e } }));
    // Con errores no se envía: se guarda cuando el formulario esté bien.
    if (Object.keys(e).length === 0) encolar(s.id, { datos });
    else {
      // Lo que estaba en cola ya no vale: no se envía una versión intermedia.
      const enCola = pendientes.current.get(s.id);
      if (enCola) {
        const { datos: _descartado, ...resto } = enCola;
        if (resto.estilo) pendientes.current.set(s.id, resto);
        else pendientes.current.delete(s.id);
      }
      setGuardado("pendiente");
    }
  }

  function cambiarEstilo(s: Seccion, estilo: EstiloSeccion) {
    const error = validarEstilo(estilo) ?? undefined;
    setPagina((p) => (p ? { ...p, secciones: p.secciones.map((x) => (x.id === s.id ? { ...x, estilo: { ...estilo } } : x)) } : p));
    setErrores((prev) => ({ ...prev, [s.id]: { datos: prev[s.id]?.datos ?? {}, estilo: error } }));
    if (!error) encolar(s.id, { estilo: { ...estilo } });
  }

  // ─── Operaciones de estructura (se guardan al momento) ──────────────────

  const marcarCambios = () => setPagina((p) => (p ? { ...p, cambios_sin_publicar: true } : p));

  async function mover(desde: number, hasta: number) {
    if (!pagina) return;
    const lista = pagina.secciones;
    if (hasta < 0 || hasta >= lista.length || desde === hasta) return;
    let nueva = lista;
    const paso = hasta > desde ? 1 : -1;
    for (let i = desde; i !== hasta; i += paso) nueva = moverSeccion(nueva, i, paso);
    const anterior = pagina;
    setPagina({ ...pagina, secciones: nueva.map((s, i) => ({ ...s, orden: i })) });
    setAviso(`${infoTipo(lista[desde].tipo)?.nombre ?? lista[desde].tipo} movida a la posición ${hasta + 1} de ${lista.length}`);
    try {
      await paginaService.reordenar(pagina.id, nueva.map((s) => s.id));
      marcarCambios();
    } catch (e) {
      setPagina(anterior);
      toast.error((e as Error).message || "No se pudo cambiar el orden");
    }
  }

  async function alternarVisible(s: Seccion) {
    if (!pagina) return;
    const visible = !s.visible;
    setPagina({ ...pagina, secciones: pagina.secciones.map((x) => (x.id === s.id ? { ...x, visible } : x)) });
    setAviso(visible ? "Sección visible" : "Sección oculta");
    try {
      await paginaService.cambiarVisibilidad(pagina.id, s.id, visible);
      marcarCambios();
    } catch (e) {
      setPagina((p) => (p ? { ...p, secciones: p.secciones.map((x) => (x.id === s.id ? s : x)) } : p));
      toast.error((e as Error).message || "No se pudo cambiar la visibilidad");
    }
  }

  const insertarLocal = (nueva: Seccion, posicion: number) =>
    setPagina((p) => {
      if (!p) return p;
      const lista = [...p.secciones];
      lista.splice(posicion, 0, nueva);
      return { ...p, cambios_sin_publicar: true, secciones: lista.map((s, i) => ({ ...s, orden: i })) };
    });

  async function duplicar(s: Seccion) {
    if (!pagina) return;
    await guardarPendientes();
    try {
      const copia = await paginaService.duplicarSeccion(pagina.id, s.id);
      insertarLocal(copia, pagina.secciones.findIndex((x) => x.id === s.id) + 1);
      seleccionar(copia.id);
      toast.success("Sección duplicada");
    } catch (e) {
      toast.error((e as Error).message || "No se pudo duplicar la sección");
    }
  }

  async function insertar(info: TipoSeccionInfo, en?: number) {
    if (!pagina) return;
    const posicion = en ?? galeria.posicion ?? pagina.secciones.length;
    setGaleria({ abierta: false, posicion: null });
    try {
      const nueva = await paginaService.agregarSeccion(pagina.id, info.tipo, datosIniciales(info), { posicion });
      insertarLocal(nueva, Math.min(posicion, pagina.secciones.length));
      setPestana("secciones");
      seleccionar(nueva.id);
      toast.success(`Sección «${info.nombre}» agregada`);
    } catch (e) {
      toast.error((e as Error).message || "No se pudo agregar la sección");
    }
  }

  async function confirmarBorrado() {
    if (!pagina || !borrando) return;
    const s = borrando;
    const posicion = pagina.secciones.findIndex((x) => x.id === s.id);
    pendientes.current.delete(s.id);
    try {
      await paginaService.eliminarSeccion(pagina.id, s.id);
    } catch (e) {
      toast.error((e as Error).message || "No se pudo eliminar la sección");
      throw e;
    }
    setPagina((p) =>
      p ? { ...p, cambios_sin_publicar: true, secciones: p.secciones.filter((x) => x.id !== s.id).map((x, i) => ({ ...x, orden: i })) } : p,
    );
    if (seleccionada === s.id) setSeleccionada(null);
    const nombre = infoTipo(s.tipo)?.nombre ?? s.tipo;
    toast.success(`Sección «${nombre}» eliminada`, {
      duration: 8000,
      action: {
        label: "Deshacer",
        onClick: async () => {
          try {
            const p = paginaRef.current;
            if (!p) return;
            const recuperada = await paginaService.agregarSeccion(p.id, s.tipo, s.datos, {
              estilo: s.estilo,
              visible: s.visible,
              posicion,
            });
            insertarLocal(recuperada, posicion);
            toast.success(`«${nombre}» recuperada`);
          } catch (e) {
            toast.error((e as Error).message || "No se pudo recuperar la sección");
          }
        },
      },
    });
  }

  // ─── Publicación ────────────────────────────────────────────────────────

  async function publicar() {
    if (!pagina) return;
    if (Object.values(errores).some((e) => Object.keys(e.datos ?? {}).length || e.estilo)) {
      toast.error("Hay campos con errores: corrígelos antes de publicar.");
      return;
    }
    setPublicando(true);
    try {
      if (!(await guardarPendientes())) throw new Error("No se pudieron guardar todos los cambios.");
      const p = await paginaService.publicar(pagina.id);
      setPagina((actual) => (actual ? { ...p, secciones: actual.secciones } : p));
      toast.success(pagina.es_inicio ? "Inicio publicado: los cambios ya están en el sitio" : "Página publicada: los cambios ya están en el sitio");
    } catch (e) {
      toast.error((e as Error).message || "No se pudo publicar");
    } finally {
      setPublicando(false);
    }
  }

  async function abrirVistaPrevia() {
    if (!pagina) return;
    // Se abre la pestaña ya (antes de esperar al servidor) para que el
    // navegador no la bloquee como ventana emergente.
    const ventana = window.open("", "_blank");
    try {
      await guardarPendientes();
      const { token } = await paginaService.vistaPrevia(pagina.id);
      const url = `/vista-previa/${encodeURIComponent(token)}`;
      if (ventana) {
        ventana.opener = null;
        ventana.location.href = url;
      } else window.location.assign(url);
    } catch (e) {
      ventana?.close();
      toast.error((e as Error).message || "No se pudo abrir la vista previa");
    }
  }

  function seleccionar(id: number | null) {
    setSeleccionada(id);
    if (id !== null) setAncla(id);
    setSubpestana("contenido");
    if (id !== null) setVistaMovil("panel");
  }

  const abrirGaleria = useCallback((posicion: number | null) => setGaleria({ abierta: true, posicion }), []);
  const seleccionarDesdeLienzo = useCallback((id: number) => {
    setSeleccionada(id);
    setAncla(id);
    setSubpestana("contenido");
    setPestana("secciones");
    setVistaMovil("panel");
  }, []);

  // ─── Render ─────────────────────────────────────────────────────────────

  if (errorCarga) {
    return (
      <div className="space-y-4">
        <button type="button" onClick={onVolver} className={btnSecundario}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Volver a páginas
        </button>
        <p role="alert" className="text-sm text-destructive">{errorCarga}</p>
      </div>
    );
  }
  if (!pagina) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-background text-muted-foreground" role="status">
        <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
        <span className="sr-only">Cargando editor…</span>
      </div>
    );
  }

  const seccion = pagina.secciones.find((s) => s.id === seleccionada) ?? null;
  const indiceAncla = ancla === null ? -1 : pagina.secciones.findIndex((s) => s.id === ancla);
  const nombreAncla = indiceAncla >= 0 ? infoTipo(pagina.secciones[indiceAncla].tipo)?.nombre ?? "la sección" : "";
  const info = seccion ? infoTipo(seccion.tipo) : undefined;
  const erroresSeccion = seccion ? errores[seccion.id] : undefined;
  const indiceSeccion = seccion ? pagina.secciones.findIndex((s) => s.id === seccion.id) : -1;

  const textoGuardado: Record<EstadoGuardado, string> = {
    guardado: "Borrador guardado",
    pendiente: "Cambios sin guardar…",
    guardando: "Guardando…",
    error: "Error al guardar",
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background text-foreground" aria-labelledby="editor-titulo">
      {/* ── Barra superior ── */}
      <header className="flex min-h-14 shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-border bg-card px-3 py-2 sm:px-4">
        <button
          type="button"
          onClick={async () => {
            await guardarPendientes();
            onVolver();
          }}
          className={btnFantasma}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> <span className="hidden sm:inline">Páginas</span>
        </button>
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <h2 id="editor-titulo" ref={titulo} tabIndex={-1} className="truncate text-base font-bold outline-none">
            {pagina.es_inicio ? "Página de inicio" : pagina.titulo}
          </h2>
          <EstadoPaginaBadge estado={pagina.estado} />
          {pagina.publicar_en && (
            <span className="hidden items-center gap-1 rounded-full bg-sky-500/15 px-2 py-0.5 text-[11px] font-semibold text-sky-700 md:inline-flex dark:text-sky-300">
              <CalendarClock className="h-3 w-3" aria-hidden="true" /> {formatoFecha(pagina.publicar_en)}
            </span>
          )}
          <span
            role="status"
            aria-live="polite"
            className={`hidden items-center gap-1 text-xs lg:inline-flex ${guardado === "error" ? "text-destructive" : "text-muted-foreground"}`}
          >
            {guardado === "guardando" && <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />}
            {guardado === "guardado" && <Check className="h-3 w-3" aria-hidden="true" />}
            {guardado === "error" && <AlertCircle className="h-3 w-3" aria-hidden="true" />}
            {textoGuardado[guardado]}
            {guardado === "guardado" && pagina.cambios_sin_publicar && " · sin publicar"}
          </span>
        </div>

        <div role="group" aria-label="Ver como" className={`${grupoSegmentos} hidden md:flex`}>
          {DISPOSITIVOS.map(({ id, etiqueta, Icono }) => (
            <button
              key={id}
              type="button"
              aria-pressed={dispositivo === id}
              onClick={() => setDispositivo(id)}
              className={segmento(dispositivo === id)}
              title={etiqueta}
            >
              <Icono className="h-4 w-4" aria-hidden="true" />
              <span className="sr-only xl:not-sr-only">{etiqueta}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            className={`${btnIcono} lg:hidden`}
            onClick={() => setVistaMovil((v) => (v === "panel" ? "lienzo" : "panel"))}
            aria-label={vistaMovil === "panel" ? "Ver la página" : "Ver el panel de edición"}
          >
            {vistaMovil === "panel" ? <Eye className="h-4 w-4" aria-hidden="true" /> : <PanelRight className="h-4 w-4" aria-hidden="true" />}
          </button>
          <button type="button" className={btnIcono} onClick={() => setHistorial(true)} aria-label="Historial de publicaciones" title="Historial">
            <History className="h-4 w-4" aria-hidden="true" />
          </button>
          <button type="button" className={btnIcono} onClick={() => setProgramar(true)} aria-label="Programar publicación" title="Programar">
            <CalendarClock className="h-4 w-4" aria-hidden="true" />
          </button>
          <button type="button" className={btnSecundario} onClick={abrirVistaPrevia}>
            <ExternalLink className="h-4 w-4" aria-hidden="true" /> <span className="hidden sm:inline">Vista previa</span>
            <span className="sr-only"> del borrador (se abre en otra pestaña)</span>
          </button>
          <button type="button" className={btnPrimario} onClick={publicar} disabled={publicando}>
            {publicando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <CloudUpload className="h-4 w-4" aria-hidden="true" />}
            {publicando ? "Publicando…" : pagina.cambios_sin_publicar || !pagina.tiene_publicacion ? "Publicar" : "Publicada"}
          </button>
        </div>
      </header>
      <p className="sr-only" aria-live="polite">{aviso}</p>

      {/* ── Cuerpo: lienzo + panel ── */}
      <div className="flex min-h-0 flex-1">
        <div className={`min-w-0 flex-1 ${vistaMovil === "lienzo" ? "block" : "hidden"} lg:block`}>
          <LienzoVistaPrevia
            secciones={pagina.secciones}
            seleccionada={seleccionada}
            dispositivo={dispositivo}
            onSeleccionar={seleccionarDesdeLienzo}
            onInsertar={abrirGaleria}
            modo={modoLienzo}
          />
        </div>

        <aside
          aria-label="Panel de edición"
          className={`w-full shrink-0 flex-col border-l border-border bg-card lg:flex lg:w-[400px] ${vistaMovil === "panel" ? "flex" : "hidden"}`}
        >
          {seccion && info ? (
            <>
              <div className="border-b border-border px-3 pt-3">
                <button type="button" className={btnFantasma} onClick={() => seleccionar(null)}>
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" /> Todas las secciones
                </button>
                <div className="mt-1 flex items-center justify-between gap-2 px-1">
                  <h3 className="truncate text-base font-bold">{info.nombre}</h3>
                  <span className="text-xs tabular-nums text-muted-foreground">{`${indiceSeccion + 1} de ${pagina.secciones.length}`}</span>
                </div>
                <div role="tablist" aria-label="Editar sección" className="mt-3 flex gap-1">
                  {(["contenido", "diseno"] as const).map((t) => (
                    <button
                      key={t}
                      id={`tab-seccion-${t}`}
                      type="button"
                      role="tab"
                      aria-selected={subpestana === t}
                      aria-controls="panel-seccion"
                      onClick={() => setSubpestana(t)}
                      className={`-mb-px border-b-2 px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${
                        subpestana === t ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {t === "contenido" ? "Contenido" : "Diseño"}
                    </button>
                  ))}
                </div>
              </div>
              <div id="panel-seccion" role="tabpanel" aria-labelledby={`tab-seccion-${subpestana}`} className="min-h-0 flex-1 overflow-y-auto p-4">
                {erroresSeccion?.servidor && (
                  <p role="alert" className="mb-4 flex items-start gap-1.5 rounded-xl bg-destructive/10 p-3 text-xs text-destructive">
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {erroresSeccion.servidor}
                  </p>
                )}
                {subpestana === "contenido" ? (
                  info.campos.length > 0 ? (
                    <FormularioSeccion
                      campos={info.campos}
                      datos={{ ...datosVacios(info.campos), ...seccion.datos }}
                      onChange={(d) => cambiarDatos(seccion, d)}
                      errores={erroresSeccion?.datos ?? {}}
                    />
                  ) : (
                    <p className="rounded-xl bg-muted/60 p-3 text-sm text-muted-foreground">
                      {info.descripcion} Su contenido se administra en su propio módulo del panel; aquí puedes moverlo, ocultarlo o cambiar su diseño.
                    </p>
                  )
                ) : (
                  <PanelDiseno
                    tipo={seccion.tipo}
                    estilo={normalizarEstilo(seccion.estilo)}
                    onChange={(e) => cambiarEstilo(seccion, e)}
                    error={erroresSeccion?.estilo}
                  />
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1 border-t border-border p-2">
                <button type="button" className={btnFantasma} onClick={() => alternarVisible(seccion)}>
                  {seccion.visible ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                  {seccion.visible ? "Ocultar" : "Mostrar"}
                </button>
                <button type="button" className={btnFantasma} onClick={() => duplicar(seccion)}>
                  <Copy className="h-4 w-4" aria-hidden="true" /> Duplicar
                </button>
                <button
                  type="button"
                  className={btnFantasma}
                  onClick={() => {
                    setAncla(seccion.id);
                    seleccionar(null);
                    setPestana("agregar");
                  }}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" /> Agregar debajo
                </button>
                <button type="button" className={`${btnFantasma} ml-auto hover:text-destructive`} onClick={() => setBorrando(seccion)}>
                  <Trash2 className="h-4 w-4" aria-hidden="true" /> Eliminar
                </button>
              </div>
            </>
          ) : (
            <>
              <div role="tablist" aria-label="Panel del editor" className="flex gap-1 border-b border-border px-3 pt-3">
                {(["secciones", "agregar", "pagina"] as const).map((t) => (
                  <button
                    key={t}
                    id={`tab-editor-${t}`}
                    type="button"
                    role="tab"
                    aria-selected={pestana === t}
                    aria-controls="panel-editor"
                    onClick={() => setPestana(t)}
                    className={`-mb-px border-b-2 px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${
                      pestana === t ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {t === "secciones" ? `Secciones (${pagina.secciones.length})` : t === "agregar" ? (
                      <span className="inline-flex items-center gap-1">
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Agregar
                      </span>
                    ) : "Ajustes"}
                  </button>
                ))}
              </div>
              <div id="panel-editor" role="tabpanel" aria-labelledby={`tab-editor-${pestana}`} className="min-h-0 flex-1 overflow-y-auto p-3">
                {pestana === "secciones" ? (
                  <div className="space-y-3">
                    <p className="px-1 text-xs text-muted-foreground">
                      Toca una sección (aquí o en la vista previa) para editarla. Arrástrala o usa las flechas para cambiar el orden.
                    </p>
                    <ListaCapas
                      secciones={pagina.secciones}
                      seleccionada={seleccionada}
                      onSeleccionar={(id) => seleccionar(id)}
                      onMover={mover}
                      onAlternarVisible={alternarVisible}
                      onDuplicar={duplicar}
                      onBorrar={setBorrando}
                      onAgregar={abrirGaleria}
                    />
                    {pagina.secciones.length > 0 && (
                      <button
                        type="button"
                        className={`${btnSecundario} w-full border-dashed`}
                        onClick={() => {
                          setAncla(null);
                          setPestana("agregar");
                        }}
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" /> Agregar sección
                      </button>
                    )}
                  </div>
                ) : pestana === "agregar" ? (
                  <div className="space-y-3" data-testid="panel-agregar">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl bg-muted/60 px-3 py-2 text-xs text-foreground" aria-live="polite">
                      <span className="min-w-0 flex-1">
                        {indiceAncla >= 0 ? (
                          <>
                            Un clic lo inserta <strong>debajo de «{nombreAncla}»</strong>.
                          </>
                        ) : (
                          <>
                            Un clic lo inserta <strong>al final de la página</strong>.
                          </>
                        )}
                      </span>
                      {indiceAncla >= 0 && (
                        <button type="button" className="font-semibold text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50" onClick={() => setAncla(null)}>
                          Mejor al final
                        </button>
                      )}
                    </div>
                    <CatalogoBloques compacto incluirBloquesInicio={pagina.es_inicio} onElegir={(t) => insertar(t, indiceAncla >= 0 ? indiceAncla + 1 : pagina.secciones.length)} />
                  </div>
                ) : (
                  <AjustesPagina pagina={pagina} onGuardada={(p) => setPagina((actual) => (actual ? { ...p, secciones: actual.secciones } : p))} />
                )}
              </div>
              {pagina.estado === "publicada" && (
                <div className="border-t border-border p-3">
                  <a href={urlPublica(pagina)} target="_blank" rel="noopener noreferrer" className={`${btnFantasma} w-full`}>
                    <ExternalLink className="h-4 w-4" aria-hidden="true" /> Ver la versión publicada
                    <span className="sr-only"> (se abre en otra pestaña)</span>
                  </a>
                </div>
              )}
            </>
          )}
        </aside>
      </div>

      <GaleriaBloques
        abierta={galeria.abierta}
        posicion={galeria.posicion}
        total={pagina.secciones.length}
        incluirBloquesInicio={pagina.es_inicio}
        onCerrar={() => setGaleria({ abierta: false, posicion: null })}
        onElegir={insertar}
      />
      <ConfirmDialog
        open={!!borrando}
        onOpenChange={(o) => {
          if (!o) setBorrando(null);
        }}
        title="Eliminar sección"
        description={
          borrando
            ? `¿Eliminar la sección «${infoTipo(borrando.tipo)?.nombre ?? borrando.tipo}» del borrador? Podrás deshacerlo justo después, y lo publicado no cambia hasta que publiques.`
            : undefined
        }
        confirmLabel="Eliminar"
        destructive
        onConfirm={confirmarBorrado}
      />
      <DialogoHistorial
        pagina={pagina}
        abierto={historial}
        onCerrar={() => setHistorial(false)}
        onRestaurada={(p) => {
          pendientes.current.clear();
          setErrores({});
          setSeleccionada(null);
          setPagina(p);
        }}
      />
      <DialogoProgramar
        pagina={pagina}
        abierto={programar}
        onCerrar={() => setProgramar(false)}
        onCambio={(p) => setPagina((actual) => (actual ? { ...p, secciones: actual.secciones } : p))}
        antesDeProgramar={guardarPendientes}
      />
    </div>
  );
}
