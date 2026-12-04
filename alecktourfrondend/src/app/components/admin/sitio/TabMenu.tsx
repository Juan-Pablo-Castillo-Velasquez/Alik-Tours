import { useEffect, useId, useState } from "react";
import { AlertCircle, ArrowDown, ArrowUp, Link2, Loader2, Plus, RotateCcw, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useSitio } from "../../../context/SitioContext";
import { menuService, paginaService, type ItemMenu, type MenusConfig, type PaginaResumen } from "../../../services/sitio.service";
import { tieneHtml } from "../../../utils/contenidoSeguro";
import { ENLACES_FIJOS, enlaceFijo } from "../../sitio/enlacesFijos";
import { inputCls, labelCls } from "../types";
import { btnFantasma, btnIcono, btnPrimario, btnSecundario } from "./estilosPanel";
import { moverSeccion } from "./ordenSecciones";

// Menús del sitio: el menú «Más» de la barra superior y los enlaces del pie.
// Sin personalizar, cada uno muestra los enlaces de siempre más las páginas
// marcadas «en el menú». Personalizado, muestra exactamente esta lista.

type Ubicacion = "principal" | "pie";

const UBICACIONES: { id: Ubicacion; titulo: string; descripcion: string }[] = [
  { id: "principal", titulo: "Menú «Más» de la barra", descripcion: "Se despliega desde la barra superior y en el menú del celular." },
  { id: "pie", titulo: "Enlaces del pie de página", descripcion: "Columna de enlaces de la agencia al final de cada página." },
];

/** Lo que muestra el sitio hoy sin personalizar (para empezar a editar desde ahí). */
function menuDeSiempre(ubicacion: Ubicacion, paginas: PaginaResumen[]): ItemMenu[] {
  const fijos = ubicacion === "principal" ? ["como_reservar", "faq", "contacto"] : ["inicio", "vuelos", "corporativos", "beneficios", "comunidad", "contacto"];
  return [
    ...fijos.map((clave) => ({ tipo: "fijo" as const, clave, etiqueta: "" })),
    ...paginas
      .filter((p) => p.en_menu && p.estado === "publicada" && !p.es_inicio)
      .map((p) => ({ tipo: "pagina" as const, id_pagina: p.id, etiqueta: "" })),
  ];
}

function EditorLista({
  ubicacion,
  items,
  paginas,
  onChange,
}: {
  ubicacion: (typeof UBICACIONES)[number];
  items: ItemMenu[];
  paginas: PaginaResumen[];
  onChange: (items: ItemMenu[]) => void;
}) {
  const id = useId();
  const [nuevo, setNuevo] = useState("");
  const usadas = new Set(items.map((i) => (i.tipo === "pagina" ? `p:${i.id_pagina}` : `f:${i.clave}`)));
  const disponibles = [
    ...paginas.filter((p) => !p.es_inicio && !usadas.has(`p:${p.id}`)).map((p) => ({ valor: `p:${p.id}`, etiqueta: `Página: ${p.titulo}${p.estado !== "publicada" ? ` (${p.estado}, no se verá hasta publicarla)` : ""}` })),
    ...ENLACES_FIJOS.filter((e) => !usadas.has(`f:${e.clave}`)).map((e) => ({ valor: `f:${e.clave}`, etiqueta: `Sitio: ${e.etiqueta}` })),
  ];

  function agregar() {
    if (!nuevo) return;
    const [tipo, valor] = nuevo.split(":");
    onChange([...items, tipo === "p" ? { tipo: "pagina", id_pagina: Number(valor), etiqueta: "" } : { tipo: "fijo", clave: valor, etiqueta: "" }]);
    setNuevo("");
  }

  const nombreDe = (i: ItemMenu) => {
    if (i.tipo === "fijo") return enlaceFijo(i.clave)?.etiqueta ?? i.clave;
    const p = paginas.find((x) => x.id === i.id_pagina);
    return p ? p.titulo : "Página que ya no existe";
  };

  return (
    <div className="space-y-3">
      {items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">Sin enlaces: esta parte del menú no se mostrará.</p>
      ) : (
        <ol className="space-y-2" aria-label={ubicacion.titulo}>
          {items.map((item, i) => {
            const nombre = nombreDe(item);
            const pagina = item.tipo === "pagina" ? paginas.find((x) => x.id === item.id_pagina) : null;
            return (
              <li key={`${item.tipo}-${item.tipo === "pagina" ? item.id_pagina : item.clave}`} className="flex items-center gap-2 rounded-xl border border-border bg-card p-2">
                <Link2 className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <label htmlFor={`${id}-${i}`} className="sr-only">{`Texto del enlace «${nombre}»`}</label>
                  <input
                    id={`${id}-${i}`}
                    className={`${inputCls} !py-1.5`}
                    maxLength={40}
                    placeholder={nombre}
                    value={item.etiqueta}
                    onChange={(e) => onChange(items.map((x, k) => (k === i ? { ...x, etiqueta: e.target.value } : x)))}
                  />
                  <p className="mt-0.5 truncate px-1 text-[11px] text-muted-foreground">
                    {item.tipo === "fijo" ? enlaceFijo(item.clave)?.ruta : pagina ? `/p/${pagina.slug}${pagina.estado !== "publicada" ? ` · ${pagina.estado}: no se verá` : ""}` : "Se quitará al guardar"}
                  </p>
                </div>
                <button type="button" className={btnIcono} disabled={i === 0} onClick={() => onChange(moverSeccion(items, i, -1))} aria-label={`Subir «${nombre}»`}>
                  <ArrowUp className="h-4 w-4" aria-hidden="true" />
                </button>
                <button type="button" className={btnIcono} disabled={i === items.length - 1} onClick={() => onChange(moverSeccion(items, i, 1))} aria-label={`Bajar «${nombre}»`}>
                  <ArrowDown className="h-4 w-4" aria-hidden="true" />
                </button>
                <button type="button" className={`${btnIcono} hover:text-destructive`} onClick={() => onChange(items.filter((_, k) => k !== i))} aria-label={`Quitar «${nombre}» del menú`}>
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ol>
      )}
      <div className="flex gap-2">
        <label htmlFor={`${id}-nuevo`} className="sr-only">Enlace para agregar</label>
        <select id={`${id}-nuevo`} className={inputCls} value={nuevo} onChange={(e) => setNuevo(e.target.value)} disabled={items.length >= 15}>
          <option value="">{items.length >= 15 ? "Máximo 15 enlaces" : "Elige una página o un enlace del sitio…"}</option>
          {disponibles.map((d) => (
            <option key={d.valor} value={d.valor}>{d.etiqueta}</option>
          ))}
        </select>
        <button type="button" className={btnSecundario} onClick={agregar} disabled={!nuevo}>
          <Plus className="h-4 w-4" aria-hidden="true" /> Agregar
        </button>
      </div>
    </div>
  );
}

export default function TabMenu() {
  const { refrescarSitio } = useSitio();
  const [config, setConfig] = useState<MenusConfig | null>(null);
  const [guardado, setGuardado] = useState<MenusConfig | null>(null);
  const [paginas, setPaginas] = useState<PaginaResumen[]>([]);
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    Promise.all([menuService.get(), paginaService.listar()])
      .then(([m, p]) => {
        setConfig(m);
        setGuardado(m);
        setPaginas(p);
      })
      .catch((e: Error) => setError(e.message || "No se pudo cargar el menú"));
  }, []);

  if (!config) {
    return error ? (
      <p role="alert" className="text-sm text-destructive">{error}</p>
    ) : (
      <p role="status" className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Cargando menú…
      </p>
    );
  }

  const sucio = JSON.stringify(config) !== JSON.stringify(guardado);

  async function guardar() {
    if (!config) return;
    const todos = [...(config.principal ?? []), ...(config.pie ?? [])];
    if (todos.some((i) => tieneHtml(i.etiqueta))) return setError("No se permite HTML en los textos del menú.");
    setError("");
    setGuardando(true);
    try {
      const limpio: MenusConfig = {
        principal: config.principal?.map((i) => ({ ...i, etiqueta: i.etiqueta.trim() })) ?? null,
        pie: config.pie?.map((i) => ({ ...i, etiqueta: i.etiqueta.trim() })) ?? null,
      };
      const r = await menuService.guardar(limpio);
      setConfig(r);
      setGuardado(r);
      await refrescarSitio();
      toast.success("Menú guardado: ya se ve en el sitio");
    } catch (e) {
      setError((e as Error).message || "No se pudo guardar el menú");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-2">
        {UBICACIONES.map((u) => {
          const items = config[u.id];
          return (
            <section key={u.id} aria-labelledby={`menu-${u.id}`} className="rounded-2xl border border-border bg-card p-5">
              <div className="mb-4 flex items-start justify-between gap-3">
                <div>
                  <h3 id={`menu-${u.id}`} className="text-base font-semibold text-foreground">{u.titulo}</h3>
                  <p className="text-xs text-muted-foreground">{u.descripcion}</p>
                </div>
                {items !== null && (
                  <button type="button" className={btnFantasma} onClick={() => setConfig({ ...config, [u.id]: null })}>
                    <RotateCcw className="h-4 w-4" aria-hidden="true" /> Usar el de siempre
                  </button>
                )}
              </div>
              {items === null ? (
                <div className="rounded-xl bg-muted/50 p-4">
                  <p className="text-sm text-foreground">Usa el menú de siempre: los enlaces del sitio y las páginas marcadas «en el menú».</p>
                  <button type="button" className={`${btnSecundario} mt-3`} onClick={() => setConfig({ ...config, [u.id]: menuDeSiempre(u.id, paginas) })}>
                    Personalizar
                  </button>
                </div>
              ) : (
                <EditorLista ubicacion={u} items={items} paginas={paginas} onChange={(nuevos) => setConfig({ ...config, [u.id]: nuevos })} />
              )}
            </section>
          );
        })}
      </div>
      <p className={labelCls}>Deja el texto vacío para usar el nombre de la página o el del sitio (se traduce solo al cambiar de idioma).</p>
      {error && (
        <p role="alert" className="flex items-center gap-1 text-sm text-destructive">
          <AlertCircle className="h-4 w-4" aria-hidden="true" /> {error}
        </p>
      )}
      <div className="flex justify-end">
        <button type="button" className={btnPrimario} onClick={guardar} disabled={guardando || !sucio}>
          {guardando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
          {guardando ? "Guardando…" : sucio ? "Guardar menú" : "Menú guardado"}
        </button>
      </div>
    </div>
  );
}
