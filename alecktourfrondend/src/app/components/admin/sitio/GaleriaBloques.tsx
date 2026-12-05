import { useId, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { CATEGORIAS, TIPOS_SECCION, type TipoSeccionInfo } from "../../sitio/tiposSeccion";
import AdminModal from "../ui/AdminModal";
import { inputCls } from "../types";
import { normalizarTexto } from "../../../utils/normalizarTexto";

// Galería de bloques para insertar una sección: miniatura esquemática,
// nombre y descripción, agrupados por categoría y con búsqueda.

const L = "rounded-[2px] bg-foreground/25"; // línea de texto
const C = "rounded-[3px] bg-primary/25"; // bloque de color / imagen
const B = "h-1.5 w-6 rounded-full bg-primary/70"; // botón

function Lineas({ n = 3, ancho = ["w-full", "w-5/6", "w-2/3"] }: { n?: number; ancho?: string[] }) {
  return (
    <div className="space-y-1">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className={`h-1 ${L} ${ancho[i % ancho.length]}`} />
      ))}
    </div>
  );
}

/** Dibujo esquemático de cada tipo de bloque (decorativo). */
export function MiniaturaBloque({ tipo }: { tipo: string }) {
  let contenido;
  switch (tipo) {
    case "hero":
      contenido = (
        <div className="grid h-full grid-cols-2 items-center gap-2">
          <div className="space-y-1.5">
            <div className={`h-2 w-full ${L} !bg-foreground/50`} />
            <div className={`h-2 w-3/4 ${L} !bg-foreground/50`} />
            <Lineas n={2} />
            <div className={B} />
          </div>
          <div className={`h-full ${C}`} />
        </div>
      );
      break;
    case "imagen_texto":
      contenido = (
        <div className="grid h-full grid-cols-2 items-center gap-2">
          <div className={`h-full ${C}`} />
          <Lineas n={4} />
        </div>
      );
      break;
    case "texto":
    case "texto_enriquecido":
      contenido = (
        <div className="space-y-1.5">
          <div className={`h-1.5 w-1/2 ${L} !bg-foreground/50`} />
          <Lineas n={tipo === "texto" ? 4 : 2} />
          {tipo === "texto_enriquecido" && (
            <div className="space-y-1 pl-2">
              <div className={`h-1 w-2/3 ${L}`} />
              <div className={`h-1 w-1/2 ${L}`} />
            </div>
          )}
        </div>
      );
      break;
    case "columnas":
      contenido = (
        <div className="grid grid-cols-3 gap-2">
          {[0, 1, 2].map((i) => (
            <div key={i} className="space-y-1">
              <div className={`h-1.5 w-3/4 ${L} !bg-foreground/50`} />
              <Lineas n={3} />
            </div>
          ))}
        </div>
      );
      break;
    case "tarjetas":
    case "destacados":
      contenido = (
        <div className="grid grid-cols-3 gap-1.5">
          {[0, 1, 2].map((i) => (
            <div key={i} className="overflow-hidden rounded-[3px] border border-foreground/15">
              <div className={`h-5 ${tipo === "destacados" ? C : ""} ${tipo === "tarjetas" ? "flex items-center justify-center" : ""}`}>
                {tipo === "tarjetas" && <div className="h-2.5 w-2.5 rounded-full bg-primary/50" />}
              </div>
              <div className="space-y-0.5 p-1">
                <div className={`h-1 w-full ${L}`} />
                <div className={`h-1 w-1/2 ${L}`} />
              </div>
            </div>
          ))}
        </div>
      );
      break;
    case "galeria":
      contenido = (
        <div className="grid h-full grid-cols-4 grid-rows-2 gap-1">
          <div className={`col-span-2 row-span-2 ${C}`} />
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className={C} />
          ))}
        </div>
      );
      break;
    case "llamado_accion":
      contenido = (
        <div className="flex h-full flex-col items-center justify-center gap-1.5 rounded-[3px] bg-primary/10">
          <div className={`h-1.5 w-1/2 ${L} !bg-foreground/50`} />
          <div className={`h-1 w-2/3 ${L}`} />
          <div className={B} />
        </div>
      );
      break;
    case "testimonios":
      contenido = (
        <div className="grid grid-cols-2 gap-1.5">
          {[0, 1].map((i) => (
            <div key={i} className="space-y-1 rounded-[3px] border border-foreground/15 p-1.5">
              <div className="text-[10px] leading-none text-primary/70">“</div>
              <Lineas n={2} />
              <div className="flex items-center gap-1">
                <div className="h-2 w-2 rounded-full bg-foreground/30" />
                <div className={`h-1 w-1/2 ${L}`} />
              </div>
            </div>
          ))}
        </div>
      );
      break;
    case "preguntas":
      contenido = (
        <div className="space-y-1">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center justify-between rounded-[3px] border border-foreground/15 px-1.5 py-1">
              <div className={`h-1 w-2/3 ${L}`} />
              <div className="h-1 w-1 rotate-45 border-b border-r border-foreground/40" />
            </div>
          ))}
        </div>
      );
      break;
    case "contacto":
      contenido = (
        <div className="grid grid-cols-2 gap-1.5">
          <div className="h-3 rounded-[2px] border border-foreground/20" />
          <div className="h-3 rounded-[2px] border border-foreground/20" />
          <div className="col-span-2 h-5 rounded-[2px] border border-foreground/20" />
          <div className={B} />
        </div>
      );
      break;
    case "mapa":
      contenido = (
        <div className="relative h-full rounded-[3px] bg-emerald-500/15">
          <div className="absolute left-1/3 top-0 h-full w-1 bg-foreground/10" />
          <div className="absolute left-0 top-1/2 h-1 w-full bg-foreground/10" />
          <div className="absolute left-1/2 top-1/3 h-2.5 w-2.5 -translate-x-1/2 rounded-full rounded-br-none bg-primary/70 rotate-45" />
        </div>
      );
      break;
    case "video":
      contenido = (
        <div className="flex h-full items-center justify-center rounded-[3px] bg-foreground/70">
          <div className="h-0 w-0 border-y-[6px] border-l-[9px] border-y-transparent border-l-background" />
        </div>
      );
      break;
    case "separador":
      contenido = (
        <div className="flex h-full flex-col justify-center gap-2">
          <Lineas n={1} />
          <div className="h-px w-full bg-foreground/40" />
          <Lineas n={1} />
        </div>
      );
      break;
    case "carrusel":
      contenido = (
        <div className="relative h-full overflow-hidden rounded-[3px] bg-primary/25">
          <div className="absolute inset-x-2 bottom-2 space-y-1">
            <div className={`h-1.5 w-1/2 ${L} !bg-white/90`} />
            <div className={`h-1 w-1/3 ${L} !bg-white/70`} />
          </div>
          <div className="absolute left-1 top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full bg-background/90" />
          <div className="absolute right-1 top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full bg-background/90" />
          <div className="absolute bottom-1 left-1/2 flex -translate-x-1/2 gap-0.5">
            <div className="h-1 w-2 rounded-full bg-white" />
            <div className="h-1 w-1 rounded-full bg-white/60" />
            <div className="h-1 w-1 rounded-full bg-white/60" />
          </div>
        </div>
      );
      break;
    case "imagen_con_fotos":
      contenido = (
        <div className="grid h-full grid-cols-2 gap-1">
          <div className={C} />
          <div className="grid grid-cols-2 grid-rows-2 gap-1">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className={`${C} !bg-primary/15`} />
            ))}
          </div>
        </div>
      );
      break;
    case "banner_imagen":
      contenido = (
        <div className="relative flex h-full flex-col items-center justify-center gap-1 rounded-[3px] bg-gradient-to-t from-foreground/60 to-primary/30">
          <div className={`h-1.5 w-1/2 ${L} !bg-white/90`} />
          <div className={`h-1 w-1/3 ${L} !bg-white/70`} />
          <div className={B} />
        </div>
      );
      break;
    case "cifras":
      contenido = (
        <div className="grid h-full grid-cols-3 items-center divide-x divide-foreground/15">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex flex-col items-center gap-1">
              <div className="h-3 w-5 rounded-[2px] bg-primary/60" />
              <div className={`h-1 w-6 ${L}`} />
            </div>
          ))}
        </div>
      );
      break;
    case "itinerario":
      contenido = (
        <div className="relative space-y-1.5 pl-1">
          <div className="absolute bottom-1 left-[5px] top-1 w-px bg-foreground/25" />
          {[0, 1, 2].map((i) => (
            <div key={i} className="relative flex items-center gap-1.5">
              <div className="h-2.5 w-2.5 shrink-0 rounded-full bg-primary/70" />
              <div className={`h-1 ${L} ${i === 1 ? "w-1/2" : "w-2/3"}`} />
            </div>
          ))}
        </div>
      );
      break;
    case "logos":
      contenido = (
        <div className="flex h-full items-center justify-around">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className={`h-3 rounded-[2px] bg-foreground/30 ${i % 2 ? "w-5" : "w-7"}`} />
          ))}
        </div>
      );
      break;
    case "equipo":
      contenido = (
        <div className="grid h-full grid-cols-3 gap-1.5">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex flex-col items-center gap-1">
              <div className="h-6 w-full rounded-[3px] bg-primary/25" />
              <div className={`h-1 w-3/4 ${L}`} />
            </div>
          ))}
        </div>
      );
      break;
    default:
      contenido = (
        <div className="flex h-full items-center justify-center rounded-[3px] border border-dashed border-foreground/25 text-[9px] font-semibold uppercase tracking-wide text-muted-foreground">
          Inicio
        </div>
      );
  }
  return (
    <div aria-hidden="true" className="h-16 w-full overflow-hidden rounded-lg border border-border bg-background p-2">
      {contenido}
    </div>
  );
}

/** Catálogo de bloques agrupado por categoría, con búsqueda. Lo usan la
 * ventana «Agregar sección» y el panel lateral «Agregar» del editor. */
export function CatalogoBloques({
  onElegir,
  incluirBloquesInicio,
  compacto = false,
}: {
  onElegir: (info: TipoSeccionInfo) => void;
  incluirBloquesInicio: boolean;
  compacto?: boolean;
}) {
  const [busqueda, setBusqueda] = useState("");
  const idBusqueda = useId();
  const grupos = useMemo(() => {
    const q = normalizarTexto(busqueda.trim());
    return CATEGORIAS.filter((c) => incluirBloquesInicio || c.id !== "inicio")
      .map((c) => ({
        ...c,
        tipos: TIPOS_SECCION.filter(
          (t) => t.categoria === c.id && (!q || normalizarTexto(`${t.nombre} ${t.descripcion}`).includes(q)),
        ),
      }))
      .filter((g) => g.tipos.length > 0);
  }, [busqueda, incluirBloquesInicio]);

  return (
    <div className={compacto ? "space-y-4" : "space-y-5"}>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <label htmlFor={idBusqueda} className="sr-only">Buscar bloque</label>
        <input
          id={idBusqueda}
          className={`${inputCls} pl-9`}
          placeholder="Buscar: carrusel, mapa, equipo…"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
        />
      </div>
      {grupos.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">Ningún bloque coincide con «{busqueda}».</p>}
      {grupos.map((g) => (
        <section key={g.id} aria-labelledby={`${idBusqueda}-cat-${g.id}`}>
          <h3 id={`${idBusqueda}-cat-${g.id}`} className="mb-2 text-sm font-semibold text-foreground">
            {g.nombre}
          </h3>
          <ul className={compacto ? "grid grid-cols-2 gap-2" : "grid gap-2 sm:grid-cols-2 lg:grid-cols-3"}>
            {g.tipos.map((t) => (
              <li key={t.tipo}>
                <button
                  type="button"
                  onClick={() => onElegir(t)}
                  title={compacto ? t.descripcion : undefined}
                  className="flex h-full w-full flex-col gap-2 rounded-xl border border-border bg-card p-2.5 text-left transition-[border-color,background-color,transform] duration-150 hover:border-primary/40 hover:bg-primary/5 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                >
                  <MiniaturaBloque tipo={t.tipo} />
                  <span className="block text-sm font-semibold text-foreground">{t.nombre}</span>
                  <span className={`block text-xs leading-snug text-muted-foreground ${compacto ? "sr-only" : ""}`}>{t.descripcion}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

interface Props {
  abierta: boolean;
  onCerrar: () => void;
  onElegir: (info: TipoSeccionInfo) => void;
  /** En la página de inicio también se ofrecen sus bloques propios. */
  incluirBloquesInicio: boolean;
  posicion: number | null;
  total: number;
}

export default function GaleriaBloques({ abierta, onCerrar, onElegir, incluirBloquesInicio, posicion, total }: Props) {
  const donde =
    posicion === null || posicion >= total ? "al final de la página" : posicion === 0 ? "al principio de la página" : `en la posición ${posicion + 1}`;

  return (
    <AdminModal
      open={abierta}
      onOpenChange={(o) => {
        if (!o) onCerrar();
      }}
      title="Agregar sección"
      description={`Se insertará ${donde}.`}
      maxWidth="sm:max-w-3xl"
    >
      <CatalogoBloques onElegir={onElegir} incluirBloquesInicio={incluirBloquesInicio} />
    </AdminModal>
  );
}
