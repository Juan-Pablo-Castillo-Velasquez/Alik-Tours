import { useState } from "react";
import { Link, useLocation } from "react-router";
import { ArrowRight, X } from "lucide-react";
import { agenciaActual } from "../api/v1/agencia";
import { esRutaPlataforma } from "../utils/rutasPlataforma";

const CLAVE = "aliktours_barra_demo_cerrada";

/** El sitio de la agencia 1 (Alik Tours) es la demo en vivo de la
 * plataforma: esta franja lo dice y lleva a la página de venta del SaaS.
 * Solo en el dominio de la plataforma (sin otra agencia en la URL), nunca en
 * el panel ni en la consola. Se apaga en un build propio con
 * VITE_DEMO_PLATAFORMA=false. */
export function debeMostrarBarraDemo(pathname: string, agencia: string | null, activa: string | undefined): boolean {
  if (activa === "false") return false;
  if (agencia) return false;
  if (pathname.startsWith("/admin") || pathname.startsWith("/consola") || pathname.startsWith("/vista-previa")) return false;
  return !esRutaPlataforma(pathname);
}

export default function BarraDemo() {
  const { pathname } = useLocation();
  const [cerrada, setCerrada] = useState(() => {
    try {
      return sessionStorage.getItem(CLAVE) === "1";
    } catch {
      return false;
    }
  });
  if (cerrada || !debeMostrarBarraDemo(pathname, agenciaActual(), import.meta.env.VITE_DEMO_PLATAFORMA)) return null;

  return (
    <aside aria-label="Sitio de demostración" className="relative z-[60] bg-[#14232b] text-white">
      <div className="mx-auto flex max-w-7xl items-center justify-center gap-x-3 gap-y-1 px-10 py-2 text-center text-sm flex-wrap">
        <span>
          <strong className="font-semibold">Demo en vivo:</strong> así se ve el sitio de una agencia hecho con AlikTours.
        </span>
        <Link
          to="/para-agencias"
          className="inline-flex items-center gap-1 font-semibold text-[#f2c14e] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white rounded"
        >
          Crea el de tu agencia <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
      <button
        type="button"
        aria-label="Cerrar aviso de demostración"
        onClick={() => {
          setCerrada(true);
          try {
            sessionStorage.setItem(CLAVE, "1");
          } catch {
            /* sin almacenamiento: se cierra solo en esta vista */
          }
        }}
        className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1.5 text-white/80 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </aside>
  );
}
