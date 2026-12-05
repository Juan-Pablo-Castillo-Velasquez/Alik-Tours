import { Compass } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import Footer from "../Footer";
import Navbar from "../Navbar";
import { type ModuloSitio, useModulosSitio } from "../../hooks/useFuncionesAgencia";

/** Página amable cuando el sitio no ofrece una sección (sin hablar de planes). */
export function SeccionNoDisponible() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />
      <main id="contenido-principal" tabIndex={-1} className="flex min-h-[60vh] items-center justify-center px-4 py-16 outline-none">
        <div className="max-w-lg text-center">
          <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
            <Compass className="h-8 w-8" aria-hidden />
          </span>
          <h1 className="mt-6 text-3xl font-bold text-foreground">Esta sección no está disponible</h1>
          <p className="mt-3 leading-relaxed text-muted-foreground">
            Lo que buscas no está disponible en este sitio. Te invitamos a conocer nuestros paquetes o a escribirnos: con gusto te
            ayudamos a planear tu viaje.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link to="/" className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:brightness-110">
              Volver al inicio
            </Link>
            <Link to="/packages" className="rounded-xl border border-border bg-card px-5 py-2.5 text-sm font-semibold hover:bg-muted">
              Ver paquetes
            </Link>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}

/**
 * Rutas de un módulo del plan (Vuelos, Comunidad, Corporativo): si el plan de
 * la agencia no lo incluye, "Esta sección no está disponible" en vez de la
 * página (que fallaría con 403 modulo_no_incluido). Mientras se sabe, nada.
 */
export default function ModuloRequerido({ modulo, children }: { modulo: ModuloSitio; children: ReactNode }) {
  const modulos = useModulosSitio();
  if (modulos.incluye(modulo)) return <>{children}</>;
  if (modulos.cargando) return null;
  return <SeccionNoDisponible />;
}
