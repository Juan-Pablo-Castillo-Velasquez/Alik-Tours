import { useEffect, useState } from "react";
import { Navigate, useParams } from "react-router";
import { Loader2 } from "lucide-react";
import { estadoHttp } from "../api/v1/api";
import Footer from "../components/Footer";
import Navbar from "../components/Navbar";
import ScrollToTopButton from "../components/ScrollToTopButton";
import RenderSecciones from "../components/sitio/RenderSecciones";
import { useSeoMeta } from "../hooks/useSeoMeta";
import { esquemaMigas } from "../utils/seo";
import { sitioService, type PaginaPublica as Pagina } from "../services/sitio.service";
import NotFound from "./NotFound";

type Estado =
  | { tipo: "cargando" }
  | { tipo: "lista"; pagina: Pagina }
  | { tipo: "no-encontrada" }
  | { tipo: "error"; mensaje: string };

// Página creada en el panel ("Sitio web" > Páginas), en /p/:slug. Solo se
// ven las publicadas: un borrador, una página oculta o un slug que no
// existe muestran el 404 del sitio.
export default function PaginaPublica() {
  const { slug = "" } = useParams();
  const [estado, setEstado] = useState<Estado>({ tipo: "cargando" });
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    let vigente = true;
    setEstado({ tipo: "cargando" });
    sitioService
      .getPagina(slug)
      .then((pagina) => vigente && setEstado({ tipo: "lista", pagina }))
      .catch((e: unknown) => {
        if (!vigente) return;
        if (estadoHttp(e) === 404) setEstado({ tipo: "no-encontrada" });
        else setEstado({ tipo: "error", mensaje: e instanceof Error ? e.message : "" });
      });
    return () => {
      vigente = false;
    };
  }, [slug, intento]);

  const pagina = estado.tipo === "lista" ? estado.pagina : null;
  useSeoMeta({
    title: pagina?.titulo ?? (estado.tipo === "no-encontrada" ? "Página no encontrada" : ""),
    description: pagina?.descripcion_seo ?? undefined,
    path: `/p/${slug}`,
    noIndex: estado.tipo === "no-encontrada",
    jsonLd: pagina
      ? esquemaMigas([
          { nombre: "Inicio", ruta: "/" },
          { nombre: pagina.titulo, ruta: `/p/${slug}` },
        ])
      : null,
  });

  if (estado.tipo === "no-encontrada") return <NotFound />;
  if (pagina?.es_inicio) return <Navigate to="/" replace />;

  return (
    <div className="min-h-screen bg-background text-foreground overflow-x-clip">
      <Navbar />
      <main id="contenido-principal" tabIndex={-1} className="outline-none">
        {estado.tipo === "cargando" && (
          <div className="flex min-h-[50vh] items-center justify-center" role="status">
            <Loader2 className="h-8 w-8 animate-spin text-primary" aria-hidden="true" />
            <span className="sr-only">Cargando página…</span>
          </div>
        )}

        {estado.tipo === "error" && (
          <div className="mx-auto flex min-h-[50vh] max-w-lg flex-col items-center justify-center gap-4 px-4 text-center" role="alert">
            <h1 className="text-2xl font-bold">No pudimos cargar esta página</h1>
            <p className="text-muted-foreground">Revisa tu conexión e inténtalo de nuevo en unos segundos.</p>
            <button
              type="button"
              onClick={() => setIntento((n) => n + 1)}
              className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90"
            >
              Reintentar
            </button>
          </div>
        )}

        {pagina && (
          <>
            <header className="border-b border-border bg-gradient-to-b from-primary/[0.06] to-transparent">
              <div className="mx-auto max-w-6xl px-4 pb-10 pt-12 sm:pt-16">
                <h1 className="text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">{pagina.titulo}</h1>
                {pagina.descripcion_seo && (
                  <p className="mt-3 max-w-2xl text-base text-muted-foreground">{pagina.descripcion_seo}</p>
                )}
              </div>
            </header>
            {pagina.secciones.length > 0 ? (
              <RenderSecciones secciones={pagina.secciones} />
            ) : (
              <p className="mx-auto max-w-6xl px-4 py-16 text-muted-foreground">Esta página todavía no tiene contenido.</p>
            )}
          </>
        )}
      </main>
      <Footer />
      <ScrollToTopButton />
    </div>
  );
}
