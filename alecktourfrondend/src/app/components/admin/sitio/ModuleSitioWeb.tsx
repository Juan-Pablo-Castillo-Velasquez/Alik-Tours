import { useRef, useState, type KeyboardEvent } from "react";
import { ArrowRight, Store } from "lucide-react";
import type { Module } from "../types";
import SectionHeader from "../ui/SectionHeader";
import BibliotecaMedios from "./BibliotecaMedios";
import EditorVisual from "./EditorVisual";
import TabMenu from "./TabMenu";
import TabPaginas from "./TabPaginas";

type Pestana = "paginas" | "menu" | "medios";
const PESTANAS: { id: Pestana; etiqueta: string }[] = [
  { id: "paginas", etiqueta: "Páginas" },
  { id: "menu", etiqueta: "Menú" },
  { id: "medios", etiqueta: "Medios" },
];

// Módulo "Sitio web" (solo admin): constructor del sitio público, fase 1 del
// SaaS (docs/PLAN-SAAS.md). Páginas (editor visual con borrador/publicado),
// menús y biblioteca de medios. La identidad (marca, colores, contacto…) vive
// en su propio módulo, "Mi agencia" (components/admin/agencia).
export default function ModuleSitioWeb({ onIr }: { onIr?: (m: Module) => void }) {
  const [pestana, setPestana] = useState<Pestana>("paginas");
  const [editando, setEditando] = useState<number | null>(null);
  const refs = useRef<Record<Pestana, HTMLButtonElement | null>>({ paginas: null, menu: null, medios: null });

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
      <SectionHeader
        title="Sitio web"
        subtitle="Páginas, menú e imágenes del sitio público"
        action={
          onIr && (
            <button
              type="button"
              onClick={() => onIr("mi-agencia")}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-border bg-card px-3.5 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
            >
              <Store className="h-4 w-4" aria-hidden="true" /> Marca y datos en Mi agencia <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          )
        }
      />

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
        {pestana === "menu" ? (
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
