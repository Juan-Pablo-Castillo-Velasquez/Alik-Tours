// Errores de límite del plan del SaaS (docs/SAAS-PRODUCTO.md 1.4).
// El backend responde 403 con
//   {"codigo": "limite_plan", "clave": "max_productos", "limite": 30, "uso": 30, "plan": "inicial"}
// o {"codigo": "modulo_no_incluido", "clave": "modulo_vuelos", "plan": "inicial"},
// en la raíz del cuerpo o dentro de "detail" (HTTPException de FastAPI).

import { ETIQUETA_LIMITE, NOMBRE_PLAN, numero } from "../../content/plataforma";

/** Evento global: el panel muestra el aviso con "Mejorar plan". */
export const EVENTO_LIMITE_PLAN = "api:limite-plan";

export interface LimitePlanError {
  codigo: "limite_plan" | "modulo_no_incluido";
  clave?: string;
  limite?: number | null;
  uso?: number | null;
  plan?: string;
}

const CODIGOS = new Set(["limite_plan", "modulo_no_incluido"]);

export function extraerLimitePlan(cuerpo: unknown): LimitePlanError | null {
  const candidatos = [cuerpo, (cuerpo as { detail?: unknown } | null)?.detail];
  for (const c of candidatos) {
    if (c && typeof c === "object" && CODIGOS.has((c as { codigo?: string }).codigo ?? "")) {
      return c as LimitePlanError;
    }
  }
  return null;
}

/** Sustantivo en plural para "permite N …". */
const COSA: Record<string, string> = {
  max_usuarios: "usuarios en el panel",
  max_productos: "productos",
  max_paginas: "páginas",
  max_banners: "banners activos",
  almacenamiento_mb: "MB de almacenamiento",
  max_documentos_dian_mes: "documentos DIAN al mes",
  dominios_adicionales: "dominios adicionales",
};

/** "Tu plan Inicial permite 30 productos. Mejora tu plan para agregar más." */
export function mensajeLimitePlan(e: LimitePlanError): string {
  const plan = e.plan ? (NOMBRE_PLAN[e.plan] ?? e.plan) : null;
  const tuPlan = plan ? `Tu plan ${plan}` : "Tu plan";
  if (e.codigo === "modulo_no_incluido") {
    const modulo = e.clave ? (ETIQUETA_LIMITE[e.clave] ?? e.clave) : "Este módulo";
    return `${modulo}: no está incluido en ${plan ? `el plan ${plan}` : "tu plan"}. Mejora tu plan para usarlo.`;
  }
  const cosa = e.clave ? (COSA[e.clave] ?? (ETIQUETA_LIMITE[e.clave] ?? e.clave).toLowerCase()) : null;
  if (typeof e.limite === "number" && cosa) {
    return `${tuPlan} permite ${numero(e.limite)} ${cosa}. Mejora tu plan para agregar más.`;
  }
  return `${tuPlan} llegó a su límite. Mejora tu plan para agregar más.`;
}
