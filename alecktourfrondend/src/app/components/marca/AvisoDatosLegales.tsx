import { AlertTriangle } from "lucide-react";
import { useSitio } from "../../context/SitioContext";
import { datosLegalesFaltantes } from "../../context/sitioIdentidad";

/** Aviso visible en términos, privacidad y facturación cuando la agencia no
 * ha cargado sus datos legales en "Sitio web": nunca se inventan. */
export default function AvisoDatosLegales({ className = "" }: { className?: string }) {
  const { sitio } = useSitio();
  const faltan = datosLegalesFaltantes(sitio);
  if (faltan.length === 0) return null;
  return (
    <div
      role="note"
      className={`flex gap-2 rounded-xl border border-warning/40 bg-warning/10 p-3 text-sm text-foreground ${className}`}
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
      <p>
        <strong>Datos legales pendientes.</strong> {sitio.nombre_comercial} todavía no ha publicado: {faltan.join(", ")}.
        Donde aparecen se marcan como «[Pendiente: …]».
      </p>
    </div>
  );
}
