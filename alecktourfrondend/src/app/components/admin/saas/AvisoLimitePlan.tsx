import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { Gauge, X } from "lucide-react";
import { EVENTO_LIMITE_PLAN, mensajeLimitePlan, type LimitePlanError } from "../../../api/v1/limitePlan";
import * as DialogPrimitive from "@radix-ui/react-dialog";

// Aviso global cuando la API responde 403 limite_plan o modulo_no_incluido
// (lo dispara api.ts). Explica qué se alcanzó y lleva a "Mi plan".
export default function AvisoLimitePlan() {
  const [aviso, setAviso] = useState<(LimitePlanError & { detail?: string }) | null>(null);
  const navigate = useNavigate();
  const cerrar = () => setAviso(null);
  // Solo en el panel. En el sitio público el viajero no tiene plan que
  // mejorar: antes, en una agencia del plan Inicial, el inicio (que pide
  // vuelos y videos de la comunidad) le abría a cualquier visitante
  // "Función no incluida en tu plan · Mejorar plan" (hallazgo QA e2e).
  const { pathname } = useLocation();
  const enPanel = useRef(false);
  enPanel.current = pathname.startsWith("/admin");

  useEffect(() => {
    const alRecibir = (e: Event) => {
      if (!enPanel.current) return;
      setAviso((e as CustomEvent<LimitePlanError & { detail?: string }>).detail);
    };
    window.addEventListener(EVENTO_LIMITE_PLAN, alRecibir);
    return () => window.removeEventListener(EVENTO_LIMITE_PLAN, alRecibir);
  }, []);

  const mensaje = aviso && typeof aviso.detail === "string" && aviso.detail ? aviso.detail : aviso ? mensajeLimitePlan(aviso) : "";
  const modulo = aviso?.codigo === "modulo_no_incluido";

  // Radix Dialog (no un div fijo): el aviso suele abrirse ENCIMA de otro
  // modal (p. ej. "Nueva página"). Con un div quedaba detrás del modal de
  // Radix (z-[110]), sin poder hacer clic en "Mejorar plan" (hallazgo QA
  // e2e). Radix apila las capas: la de arriba recibe foco y clics.
  return (
    <DialogPrimitive.Root open={!!aviso} onOpenChange={(abierto) => !abierto && cerrar()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[130] bg-black/45" />
        <DialogPrimitive.Content
          aria-describedby="texto-limite-plan"
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            (e.currentTarget as HTMLElement | null)?.querySelector<HTMLElement>("[data-foco-inicial]")?.focus();
          }}
          className="fixed left-1/2 top-1/2 z-[130] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border bg-card p-6 shadow-2xl outline-none"
        >
          <DialogPrimitive.Close
            aria-label="Cerrar"
            className="absolute right-3 top-3 rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden />
          </DialogPrimitive.Close>
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-warning/10 text-warning">
            <Gauge className="h-5 w-5" aria-hidden />
          </span>
          <DialogPrimitive.Title className="mt-4 text-lg font-bold text-foreground">
            {modulo ? "Función no incluida en tu plan" : "Llegaste al límite de tu plan"}
          </DialogPrimitive.Title>
          <DialogPrimitive.Description id="texto-limite-plan" className="mt-2 text-sm leading-relaxed text-muted-foreground">
            {mensaje} Nada de lo que ya tienes se borra.
          </DialogPrimitive.Description>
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
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
