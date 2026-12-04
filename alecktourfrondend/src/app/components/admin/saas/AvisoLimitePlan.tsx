import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { Gauge, X } from "lucide-react";
import { EVENTO_LIMITE_PLAN, mensajeLimitePlan, type LimitePlanError } from "../../../api/v1/limitePlan";
import { propsDialogo, useDialogo } from "../../../hooks/useDialogo";

// Aviso global cuando la API responde 403 limite_plan o modulo_no_incluido
// (lo dispara api.ts). Explica qué se alcanzó y lleva a "Mi plan".
export default function AvisoLimitePlan() {
  const [aviso, setAviso] = useState<(LimitePlanError & { detail?: string }) | null>(null);
  const navigate = useNavigate();
  const cerrar = () => setAviso(null);
  const ref = useDialogo<HTMLDivElement>({ abierto: !!aviso, onCerrar: cerrar });

  useEffect(() => {
    const alRecibir = (e: Event) => setAviso((e as CustomEvent<LimitePlanError & { detail?: string }>).detail);
    window.addEventListener(EVENTO_LIMITE_PLAN, alRecibir);
    return () => window.removeEventListener(EVENTO_LIMITE_PLAN, alRecibir);
  }, []);

  if (!aviso) return null;
  const mensaje = typeof aviso.detail === "string" && aviso.detail ? aviso.detail : mensajeLimitePlan(aviso);
  const modulo = aviso.codigo === "modulo_no_incluido";

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
      <button type="button" tabIndex={-1} aria-hidden="true" onClick={cerrar} className="absolute inset-0 cursor-default bg-black/45" />
      <div
        ref={ref}
        {...propsDialogo("titulo-limite-plan", "texto-limite-plan")}
        className="relative w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl outline-none"
      >
        <button
          type="button"
          onClick={cerrar}
          aria-label="Cerrar"
          className="absolute right-3 top-3 rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-warning/10 text-warning">
          <Gauge className="h-5 w-5" aria-hidden />
        </span>
        <h2 id="titulo-limite-plan" className="mt-4 text-lg font-bold text-foreground">
          {modulo ? "Función no incluida en tu plan" : "Llegaste al límite de tu plan"}
        </h2>
        <p id="texto-limite-plan" className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {mensaje} Nada de lo que ya tienes se borra.
        </p>
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <button type="button" onClick={cerrar} className="min-h-[40px] rounded-xl px-4 text-sm font-medium text-muted-foreground hover:bg-muted">
            Ahora no
          </button>
          <button
            type="button"
            data-foco-inicial
            onClick={() => {
              cerrar();
              navigate("/admin?modulo=suscripcion");
            }}
            className="min-h-[40px] rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
          >
            Mejorar plan
          </button>
        </div>
      </div>
    </div>
  );
}
