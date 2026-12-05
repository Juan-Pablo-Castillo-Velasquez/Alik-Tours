import { Suspense, useEffect, type MouseEvent, type ReactNode } from "react";
import type { Seccion } from "../../services/sitio.service";
import { enReposo } from "../../utils/cargaDiferida";
import { SeccionContext } from "./contextoSeccion";
import { clasesSeccion, esBloqueInicio, normalizarEstilo, varianteDe } from "./estiloSeccion";
import { type ModuloSitio, useModulosSitio } from "../../hooks/useFuncionesAgencia";
import { precargarSecciones, REGISTRO_SECCIONES, type RegistroSecciones } from "./registroSecciones";

/** Lo que el editor visual necesita del lienzo (seleccionar e insertar). */
export interface OpcionesLienzo {
  seleccionada: number | null;
  onSeleccionar: (id: number) => void;
  /** Botón "+" entre secciones: posición donde insertar. */
  renderInsertar?: (posicion: number) => ReactNode;
  nombreDe: (tipo: string) => string;
}

interface Props {
  secciones: Seccion[];
  /** Solo para pruebas: reemplaza los componentes reales. */
  registro?: RegistroSecciones;
  /** Dentro del editor visual: muestra las ocultas atenuadas y permite elegirlas. */
  lienzo?: OpcionesLienzo;
}

/** Estilo efectivo: la portada "con imagen de fondo" usa su propia imagen. */
function estiloEfectivo(s: Seccion) {
  const estilo = normalizarEstilo(s.estilo);
  const imagen = typeof s.datos?.imagen_url === "string" ? s.datos.imagen_url.trim() : "";
  if (s.tipo === "hero" && varianteDe("hero", estilo) === "fondo" && imagen && estilo.fondo !== "imagen") {
    return { ...estilo, fondo: "imagen" as const, fondo_imagen_url: imagen };
  }
  return estilo;
}

function SeccionEnvuelta({
  seccion,
  registro,
  primera,
  editor,
}: {
  seccion: Seccion;
  registro: RegistroSecciones;
  primera: boolean;
  editor: boolean;
}) {
  const Componente = registro[seccion.tipo];
  if (!Componente) return null;
  const estilo = estiloEfectivo(seccion);
  const clases = clasesSeccion(seccion.tipo, estilo);
  const contexto = { centrado: clases.centrado, variante: varianteDe(seccion.tipo, estilo), editor, primera };
  const contenido = (
    <SeccionContext.Provider value={contexto}>
      {/* Cada sección diferida espera sola: no bloquea a las de arriba. */}
      <Suspense fallback={null}>
        <Componente datos={seccion.datos ?? {}} />
      </Suspense>
    </SeccionContext.Provider>
  );
  if (esBloqueInicio(seccion.tipo)) {
    return clases.exterior ? <div className={clases.exterior}>{contenido}</div> : contenido;
  }
  return (
    <div className={clases.exterior} style={clases.estiloExterior} data-tipo-seccion={seccion.tipo}>
      <div className={clases.interior}>{contenido}</div>
    </div>
  );
}

/** Módulo del plan del que depende una sección (vuelos, videos de la comunidad). */
function moduloDeSeccion(s: Pick<Seccion, "tipo" | "datos">): ModuloSitio | null {
  if (s.tipo === "inicio_ofertas_vuelos" || s.tipo === "inicio_banner_combo") return "vuelos";
  if (s.tipo === "inicio_videos") return "comunidad";
  if (s.tipo === "destacados" && s.datos?.fuente === "vuelos") return "vuelos";
  return null;
}

/** Pinta las secciones visibles en su orden; un tipo desconocido se ignora. */
export default function RenderSecciones({ secciones, registro = REGISTRO_SECCIONES, lienzo }: Props) {
  useEffect(() => enReposo(precargarSecciones, 2000), []);
  const modulos = useModulosSitio();
  // En el sitio público no se pintan las secciones de módulos que el plan no
  // incluye (en el editor sí, para que el admin las vea y las pueda quitar).
  const disponible = (s: Seccion) => {
    const modulo = moduloDeSeccion(s);
    return !modulo || modulos.incluye(modulo);
  };
  const ordenadas = [...secciones].filter((s) => lienzo || (s.visible && disponible(s))).sort((a, b) => a.orden - b.orden);
  const primeraVisible = ordenadas.find((s) => s.visible)?.id;

  if (!lienzo) {
    return (
      <>
        {ordenadas.map((s) => (
          <SeccionEnvuelta key={s.id} seccion={s} registro={registro} primera={s.id === primeraVisible} editor={false} />
        ))}
      </>
    );
  }

  // En el lienzo los enlaces y formularios no navegan: un clic elige la sección.
  const alClic = (id: number) => (e: MouseEvent) => {
    const destino = e.target as HTMLElement;
    if (destino.closest("a, button[type=submit], summary") && !destino.closest("[data-lienzo-control]")) e.preventDefault();
    if (!destino.closest("[data-lienzo-control]")) lienzo.onSeleccionar(id);
  };

  return (
    <>
      {lienzo.renderInsertar?.(0)}
      {ordenadas.map((s, i) => {
        const elegida = lienzo.seleccionada === s.id;
        const nombre = lienzo.nombreDe(s.tipo);
        return (
          <div key={s.id}>
            <div
              className="lienzo-seccion"
              data-seccion-id={s.id}
              data-seleccionada={elegida}
              data-oculta={!s.visible}
              onClickCapture={alClic(s.id)}
              onSubmitCapture={(e) => e.preventDefault()}
            >
              <button
                type="button"
                data-lienzo-control
                onClick={() => lienzo.onSeleccionar(s.id)}
                aria-pressed={elegida}
                className={`absolute left-3 top-3 z-20 rounded-lg bg-foreground px-2.5 py-1 text-xs font-semibold text-background shadow-md transition-opacity duration-150 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  elegida ? "opacity-100" : "opacity-0 [.lienzo-seccion:hover>&]:opacity-100"
                }`}
              >
                {`${nombre}${s.visible ? "" : " · oculta"}`}
              </button>
              <SeccionEnvuelta seccion={s} registro={registro} primera={s.id === primeraVisible} editor />
            </div>
            {lienzo.renderInsertar?.(i + 1)}
          </div>
        );
      })}
    </>
  );
}
