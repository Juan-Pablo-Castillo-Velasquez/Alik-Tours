import { useEffect, useState } from "react";
import { ExternalLink, FilePlus2, Palette } from "lucide-react";
import { useSitio } from "../../../context/SitioContext";
import { useSuscripcion } from "../../../context/SuscripcionContext";
import { sitioService } from "../../../services/sitio.service";
import { porcentajePerfil, puntosPerfil } from "../../../utils/marcaAgencia";
import BrandLogo from "../../BrandLogo";
import { ESTILO_ESTADO, ETIQUETA_ESTADO } from "../saas/ModuleMiPlan";
import type { Module } from "../types";
import { btnPrimario, btnSecundario } from "../sitio/estilosPanel";
import { dominioMostrado } from "./formularioAgencia";

// Tarjeta "Tu agencia" arriba del tablero del admin: logo, nombre, dirección
// web, estado del plan, perfil completo y accesos rápidos.
export default function TarjetaTuAgencia({ onIr }: { onIr: (m: Module) => void }) {
  const { sitio } = useSitio();
  const { suscripcion } = useSuscripcion();
  const [url, setUrl] = useState("");

  useEffect(() => {
    sitioService
      .direccion()
      .then((d) => setUrl(d.url_sitio))
      .catch(() => setUrl(typeof window !== "undefined" ? window.location.origin : ""));
  }, []);

  const porcentaje = porcentajePerfil(sitio);
  const siguiente = puntosPerfil(sitio).find((p) => !p.hecho);

  return (
    <section aria-labelledby="tu-agencia-titulo" className="mb-6 rounded-2xl border border-border bg-card p-5 shadow-sm" data-testid="tarjeta-tu-agencia">
      <div className="flex flex-col gap-5 md:flex-row md:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-4">
          <span className="rounded-full bg-background p-1 ring-1 ring-border">
            <BrandLogo size={56} />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-medium text-muted-foreground">Tu agencia</p>
            <h2 id="tu-agencia-titulo" className="truncate text-xl font-bold text-foreground">{sitio.nombre_comercial}</h2>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              {url && <span className="truncate font-mono text-xs text-muted-foreground">{dominioMostrado(url)}</span>}
              {suscripcion && (
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${ESTILO_ESTADO[suscripcion.estado]}`}>
                  {`Plan ${suscripcion.plan?.nombre ?? ""} · ${ETIQUETA_ESTADO[suscripcion.estado]}`}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="w-full md:w-56">
          <div className="flex items-baseline justify-between text-sm">
            <span className="font-medium text-foreground">Perfil completo</span>
            <span className="font-bold tabular-nums text-foreground">{porcentaje} %</span>
          </div>
          <div role="progressbar" aria-label="Perfil de la agencia completo" aria-valuemin={0} aria-valuemax={100} aria-valuenow={porcentaje} className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary" style={{ width: `${porcentaje}%` }} />
          </div>
          {siguiente && <p className="mt-1.5 truncate text-xs text-muted-foreground">{`Siguiente: ${siguiente.etiqueta.toLowerCase()}`}</p>}
        </div>
      </div>

      <div className="mt-5 flex flex-wrap gap-2 border-t border-border pt-4">
        <button type="button" className={btnPrimario} onClick={() => onIr("mi-agencia")}>
          <Palette className="h-4 w-4" aria-hidden="true" /> Editar marca
        </button>
        <button type="button" className={btnSecundario} onClick={() => onIr("sitio")}>
          <FilePlus2 className="h-4 w-4" aria-hidden="true" /> Crear página
        </button>
        {url && (
          <a href={url} target="_blank" rel="noopener noreferrer" className={btnSecundario}>
            <ExternalLink className="h-4 w-4" aria-hidden="true" /> Ver sitio<span className="sr-only"> (se abre en otra pestaña)</span>
          </a>
        )}
      </div>
    </section>
  );
}
