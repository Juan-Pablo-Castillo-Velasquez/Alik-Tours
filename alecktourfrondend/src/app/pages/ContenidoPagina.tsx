import RenderSecciones from "../components/sitio/RenderSecciones";
import type { PaginaPublica } from "../services/sitio.service";

// Cuerpo de una página del constructor (pública o vista previa). Si la
// primera sección es una portada, ella lleva el <h1> y no se repite el título.
export default function ContenidoPagina({ pagina }: { pagina: PaginaPublica }) {
  const visibles = [...pagina.secciones].filter((s) => s.visible).sort((a, b) => a.orden - b.orden);
  const empiezaConPortada = visibles[0]?.tipo === "hero" || pagina.es_inicio;
  return (
    <>
      {!empiezaConPortada && (
        <header className="border-b border-border bg-gradient-to-b from-primary/[0.06] to-transparent">
          <div className="mx-auto max-w-6xl px-4 pb-10 pt-12 sm:px-6 sm:pt-16">
            <h1 className="text-balance text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">{pagina.titulo}</h1>
            {pagina.descripcion_seo && <p className="mt-3 max-w-2xl text-base text-muted-foreground">{pagina.descripcion_seo}</p>}
          </div>
        </header>
      )}
      {visibles.length > 0 ? (
        <RenderSecciones secciones={pagina.secciones} />
      ) : (
        <p className="mx-auto max-w-6xl px-4 py-16 text-muted-foreground">Esta página todavía no tiene contenido.</p>
      )}
    </>
  );
}
