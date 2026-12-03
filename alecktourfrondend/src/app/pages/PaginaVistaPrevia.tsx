import { useEffect, useState } from "react";
import { useParams } from "react-router";
import { Eye, Loader2 } from "lucide-react";
import Footer from "../components/Footer";
import Navbar from "../components/Navbar";
import { useSeoMeta } from "../hooks/useSeoMeta";
import { sitioService, type PaginaPublica } from "../services/sitio.service";
import ContenidoPagina from "./ContenidoPagina";

// Vista previa privada del BORRADOR de una página (/vista-previa/:token).
// El token lo firma el backend solo para un admin y vence en unas horas.
// Nunca se indexa (meta robots noindex y cabecera X-Robots-Tag del API).
export default function PaginaVistaPrevia() {
  const { token = "" } = useParams();
  const [estado, setEstado] = useState<{ tipo: "cargando" } | { tipo: "lista"; pagina: PaginaPublica } | { tipo: "error" }>({ tipo: "cargando" });

  useEffect(() => {
    let vigente = true;
    sitioService
      .getVistaPrevia(token)
      .then((pagina) => vigente && setEstado({ tipo: "lista", pagina }))
      .catch(() => vigente && setEstado({ tipo: "error" }));
    return () => {
      vigente = false;
    };
  }, [token]);

  const pagina = estado.tipo === "lista" ? estado.pagina : null;
  useSeoMeta({ title: pagina ? `Vista previa: ${pagina.titulo}` : "Vista previa", noindex: true });

  return (
    <div className="min-h-screen bg-background text-foreground overflow-x-clip">
      <div role="status" className="sticky top-0 z-[60] flex items-center justify-center gap-2 bg-foreground px-4 py-2 text-center text-sm font-medium text-background">
        <Eye className="h-4 w-4 shrink-0" aria-hidden="true" />
        Vista previa del borrador. El público todavía no ve estos cambios.
      </div>
      <Navbar />
      <main id="contenido-principal" tabIndex={-1} className="outline-none">
        {estado.tipo === "cargando" && (
          <div className="flex min-h-[50vh] items-center justify-center">
            <Loader2 className="h-8 w-8 animate-spin text-primary" aria-hidden="true" />
            <span className="sr-only">Cargando vista previa…</span>
          </div>
        )}
        {estado.tipo === "error" && (
          <div role="alert" className="mx-auto flex min-h-[50vh] max-w-lg flex-col items-center justify-center gap-3 px-4 text-center">
            <h1 className="text-2xl font-bold">Este enlace de vista previa ya no sirve</h1>
            <p className="text-muted-foreground">Vence a las pocas horas. Abre otra vista previa desde el editor de la página.</p>
          </div>
        )}
        {pagina && <ContenidoPagina pagina={pagina} />}
      </main>
      <Footer />
    </div>
  );
}
