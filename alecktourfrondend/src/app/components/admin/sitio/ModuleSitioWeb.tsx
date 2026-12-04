import { useRef, useState, type KeyboardEvent } from "react";
import SectionHeader from "../ui/SectionHeader";
import BibliotecaMedios from "./BibliotecaMedios";
import EditorVisual from "./EditorVisual";
import TabIdentidad from "./TabIdentidad";
import TabMenu from "./TabMenu";
import TabPaginas from "./TabPaginas";

type Pestana = "identidad" | "paginas" | "menu" | "medios";
const PESTANAS: { id: Pestana; etiqueta: string }[] = [
  { id: "identidad", etiqueta: "Identidad" },
  { id: "paginas", etiqueta: "Páginas" },
  { id: "menu", etiqueta: "Menú" },
  { id: "medios", etiqueta: "Medios" },
];

// Módulo "Sitio web" (solo admin): constructor del sitio público, fase 1 del
// SaaS (docs/PLAN-SAAS.md). Identidad de la agencia, páginas (editor visual
// con borrador/publicado), menús y biblioteca de medios.
export default function ModuleSitioWeb() {
  const [pestana, setPestana] = useState<Pestana>("identidad");
  const [editando, setEditando] = useState<number | null>(null);
  const refs = useRef<Record<Pestana, HTMLButtonElement | null>>({ identidad: null, paginas: null, menu: null, medios: null });

  // Patrón de pestañas de WAI-ARIA: flechas izquierda/derecha, Inicio y Fin.
  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    const i = PESTANAS.findIndex((p) => p.id === pestana);
    let j: number;
    if (e.key === "ArrowRight") j = (i + 1) % PESTANAS.length;
    else if (e.key === "ArrowLeft") j = (i - 1 + PESTANAS.length) % PESTANAS.length;
    else if (e.key === "Home") j = 0;
    else if (e.key === "End") j = PESTANAS.length - 1;
    else return;
    e.preventDefault();
    setPestana(PESTANAS[j].id);
    refs.current[PESTANAS[j].id]?.focus();
  }

  return (
    <div className="space-y-5">
      <SectionHeader title="Sitio web" subtitle="Identidad, páginas, menú e imágenes del sitio público" />

      <div role="tablist" aria-label="Secciones del sitio web" className="flex gap-1 border-b border-border">
        {PESTANAS.map((p) => {
          const activa = pestana === p.id;
          return (
            <button
              key={p.id}
              ref={(el) => { refs.current[p.id] = el; }}
              id={`tab-sitio-${p.id}`}
              type="button"
              role="tab"
              aria-selected={activa}
              aria-controls={`panel-sitio-${p.id}`}
              tabIndex={activa ? 0 : -1}
              onClick={() => setPestana(p.id)}
              onKeyDown={onKeyDown}
              className={`-mb-px border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 rounded-t-lg ${
                activa ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              {p.etiqueta}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" id={`panel-sitio-${pestana}`} aria-labelledby={`tab-sitio-${pestana}`}>
        {pestana === "identidad" ? (
          <TabIdentidad />
        ) : pestana === "menu" ? (
          <TabMenu />
        ) : pestana === "medios" ? (
          <BibliotecaMedios />
        ) : (
          <>
            <TabPaginas key={editando === null ? "lista" : "oculta"} onEditar={setEditando} />
            {/* Editor visual a pantalla completa (encima del panel). */}
            {editando !== null && <EditorVisual idPagina={editando} onVolver={() => setEditando(null)} />}
          </>
        )}
      </div>
    </div>
  );
}
