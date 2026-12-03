import { apiFetch } from "../api/v1/api";
import type { Ciclo, LimitesPlan, Plan } from "../content/plataforma";

// Cliente del backend del SaaS: planes, alta pública de agencias, suscripción
// de la agencia y consola de la plataforma (superadmin).
//
// CONTRATO PROVISIONAL. Lo construye en paralelo el equipo "suscripciones"
// (documentará el definitivo en docs/API-SAAS.md). Mientras tanto las rutas y
// formas siguen docs/SAAS-PRODUCTO.md y la petición del líder. TODAS las rutas
// están en RUTAS_SAAS: si el backend final cambia una, se ajusta solo aquí
// (y su handler en src/test/msw/saas.ts).
//
// Ya existentes (equipo multi-agencia): GET /plataforma/agencias,
// GET /plataforma/agencias/{id}, POST /plataforma/agencias/{id}/suspender y
// /reactivar.

export const RUTAS_SAAS = {
  planes: "/planes",
  registro: "/registro-agencia",
  slugDisponible: (slug: string) => `/registro-agencia/slug-disponible?slug=${encodeURIComponent(slug)}`,
  reenviarVerificacion: "/registro-agencia/reenviar-verificacion",
  miSuscripcion: "/mi-suscripcion",
  cambiarPlan: "/mi-suscripcion/cambiar-plan",
  checkout: "/mi-suscripcion/checkout",
  pagoManual: "/mi-suscripcion/pago-manual",
  cancelar: "/mi-suscripcion/cancelar",
  // Consola superadmin
  metricas: "/plataforma/metricas",
  agencias: "/plataforma/agencias",
  agencia: (id: number) => `/plataforma/agencias/${id}`,
  suspender: (id: number) => `/plataforma/agencias/${id}/suspender`,
  reactivar: (id: number) => `/plataforma/agencias/${id}/reactivar`,
  cambiarPlanAgencia: (id: number) => `/plataforma/agencias/${id}/cambiar-plan`,
  extenderPrueba: (id: number) => `/plataforma/agencias/${id}/extender-prueba`,
  soporte: (id: number) => `/plataforma/agencias/${id}/soporte`,
  pagosManuales: "/plataforma/pagos-manuales",
  aprobarPago: (id: number) => `/plataforma/pagos-manuales/${id}/aprobar`,
  rechazarPago: (id: number) => `/plataforma/pagos-manuales/${id}/rechazar`,
  auditoria: "/plataforma/auditoria",
} as const;

// ─── Alta pública ────────────────────────────────────────────────────────────

export interface SlugDisponible {
  disponible: boolean;
  /** Por qué no (reservado, en uso, formato). */
  motivo?: string | null;
}

export interface RegistroAgenciaInput {
  nombre_agencia: string;
  slug: string;
  nombre: string;
  apellido: string;
  correo_electronico: string;
  celular: string;
  pais: string;
  ciudad: string;
  password: string;
  plan_interes: string;
  acepta_terminos: true;
  acepta_tratamiento_datos: true;
  version_terminos: string;
  version_tratamiento_datos: string;
  /** Honeypot: las personas lo dejan vacío. */
  sitio_web: string;
}

export interface RegistroAgenciaRespuesta {
  id_agencia?: number;
  slug: string;
  correo_electronico: string;
  requiere_verificacion?: boolean;
}

// ─── Suscripción de la agencia ────────────────────────────────────────────────

export type EstadoSuscripcion = "prueba" | "activa" | "vencida" | "suspendida" | "cancelada";
export type MetodoCobro = "stripe" | "manual";
export type EstadoPagoSuscripcion = "pendiente_verificacion" | "aprobado" | "rechazado";

export interface PagoSuscripcion {
  id: number;
  metodo: "stripe" | "transferencia" | "nequi" | string;
  monto_cop: number;
  estado: EstadoPagoSuscripcion;
  referencia?: string | null;
  fecha?: string | null;
  plan?: string | null;
  ciclo?: Ciclo | null;
  motivo_rechazo?: string | null;
}

export interface DatosPagoManual {
  banco?: string | null;
  tipo_cuenta?: string | null;
  numero_cuenta?: string | null;
  nequi?: string | null;
  titular?: string | null;
  documento_titular?: string | null;
}

export interface MiSuscripcion {
  estado: EstadoSuscripcion;
  plan: Pick<Plan, "clave" | "nombre"> & Partial<Pick<Plan, "precio_mensual_cop" | "precio_anual_cop">>;
  ciclo?: Ciclo | null;
  metodo_cobro?: MetodoCobro | null;
  prueba_fin?: string | null;
  periodo_fin?: string | null;
  gracia_hasta?: string | null;
  cancelar_al_final_periodo?: boolean;
  /** Límite efectivo (personalizado ?? plan). */
  limites?: LimitesPlan;
  /** Uso actual por clave de límite (max_productos: 12…). */
  uso?: Record<string, number>;
  pagos?: PagoSuscripcion[];
  /** Stripe Billing configurado en la plataforma (si no, solo pago manual). */
  stripe_disponible?: boolean;
  datos_pago_manual?: DatosPagoManual | null;
  correo_verificado?: boolean;
}

export interface CambioPlanInput {
  plan: string;
  ciclo: Ciclo;
}

export interface PagoManualInput extends CambioPlanInput {
  metodo: "transferencia" | "nequi";
  referencia: string;
  fecha: string;
  comprobante?: File | null;
}

// ─── Consola de la plataforma ───────────────────────────────────────────────

export interface AgenciaPlataforma {
  id_agencia: number;
  slug: string;
  nombre: string;
  estado: string;
  dominio_personalizado?: string | null;
  plan: string;
  nombre_contacto?: string | null;
  email_contacto?: string | null;
  telefono_contacto?: string | null;
  pais?: string | null;
  motivo_suspension?: string | null;
  creada_en?: string | null;
  // Campos de la suscripción (los agrega el equipo de suscripciones).
  estado_suscripcion?: EstadoSuscripcion | null;
  ciclo?: Ciclo | null;
  metodo_cobro?: MetodoCobro | null;
  prueba_fin?: string | null;
  periodo_fin?: string | null;
  ultimo_acceso?: string | null;
  extensiones_prueba?: number | null;
  uso?: Record<string, number> | null;
  limites?: LimitesPlan | null;
}

export interface MetricasPlataforma {
  agencias_por_estado: Partial<Record<EstadoSuscripcion, number>>;
  mrr_cop: number;
  mrr_usd_ref?: number | null;
  pruebas_por_vencer: { id_agencia: number; nombre: string; prueba_fin: string }[];
  en_gracia: number;
  pagos_por_verificar: number;
  pagos_por_verificar_mas_24h?: number;
  conversion_prueba_pago?: number | null;
  churn_mes?: number | null;
  activacion?: number | null;
}

export interface PagoManualPlataforma extends PagoSuscripcion {
  id_agencia: number;
  agencia_nombre?: string | null;
  creado?: string | null;
  comprobante_url?: string | null;
}

export interface RegistroAuditoria {
  id: number;
  fecha: string;
  actor_tipo: "superadmin" | "sistema" | "stripe" | "agencia" | string;
  actor_id?: number | null;
  actor_nombre?: string | null;
  id_agencia?: number | null;
  agencia_nombre?: string | null;
  accion: string;
  motivo?: string | null;
  datos_antes?: Record<string, unknown> | null;
  datos_despues?: Record<string, unknown> | null;
}

export interface FiltrosAuditoria {
  id_agencia?: number | null;
  accion?: string;
  actor_tipo?: string;
  desde?: string;
  hasta?: string;
}

export interface SesionSoporte {
  /** Token de la sesión de soporte (60 min, solo lectura por defecto). */
  token?: string | null;
  expira_en?: string | null;
  slug: string;
  sesion_soporte_id?: number | null;
}

function query(params: Record<string, string | number | null | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") q.set(k, String(v));
  const s = q.toString();
  return s ? `?${s}` : "";
}

export const saasService = {
  planes: () => apiFetch<Plan[]>(RUTAS_SAAS.planes),

  slugDisponible: (slug: string) => apiFetch<SlugDisponible>(RUTAS_SAAS.slugDisponible(slug)),
  registrar: (datos: RegistroAgenciaInput) =>
    apiFetch<RegistroAgenciaRespuesta>(RUTAS_SAAS.registro, { method: "POST", body: datos }),
  reenviarVerificacion: (correo_electronico: string, slug: string) =>
    apiFetch<{ ok?: boolean }>(RUTAS_SAAS.reenviarVerificacion, { method: "POST", body: { correo_electronico, slug } }),

  miSuscripcion: () => apiFetch<MiSuscripcion>(RUTAS_SAAS.miSuscripcion),
  cambiarPlan: (datos: CambioPlanInput) =>
    apiFetch<MiSuscripcion>(RUTAS_SAAS.cambiarPlan, { method: "POST", body: datos }),
  /** Crea la sesión de Stripe Checkout; el navegador se va a `url`. */
  checkout: (datos: CambioPlanInput) => apiFetch<{ url: string }>(RUTAS_SAAS.checkout, { method: "POST", body: datos }),
  reportarPagoManual: ({ comprobante, ...datos }: PagoManualInput) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(datos)) fd.append(k, String(v));
    if (comprobante) fd.append("comprobante", comprobante);
    return apiFetch<PagoSuscripcion>(RUTAS_SAAS.pagoManual, { method: "POST", body: fd });
  },
  cancelar: (motivo?: string) =>
    apiFetch<MiSuscripcion>(RUTAS_SAAS.cancelar, { method: "POST", body: { motivo: motivo ?? null } }),

  // Consola superadmin
  metricas: () => apiFetch<MetricasPlataforma>(RUTAS_SAAS.metricas),
  agencias: (filtros: { estado?: string; plan?: string; metodo?: string; q?: string } = {}) =>
    apiFetch<AgenciaPlataforma[]>(`${RUTAS_SAAS.agencias}${query(filtros)}`),
  agencia: (id: number) => apiFetch<AgenciaPlataforma>(RUTAS_SAAS.agencia(id)),
  suspender: (id: number, motivo: string) =>
    apiFetch<AgenciaPlataforma>(RUTAS_SAAS.suspender(id), { method: "POST", body: { motivo } }),
  reactivar: (id: number, motivo: string) =>
    apiFetch<AgenciaPlataforma>(RUTAS_SAAS.reactivar(id), { method: "POST", body: { motivo } }),
  cambiarPlanAgencia: (id: number, datos: { plan: string; ciclo: Ciclo; motivo: string; aplicar_ya: boolean }) =>
    apiFetch<AgenciaPlataforma>(RUTAS_SAAS.cambiarPlanAgencia(id), { method: "POST", body: datos }),
  extenderPrueba: (id: number, dias: number, motivo: string) =>
    apiFetch<AgenciaPlataforma>(RUTAS_SAAS.extenderPrueba(id), { method: "POST", body: { dias, motivo } }),
  iniciarSoporte: (id: number, motivo: string) =>
    apiFetch<SesionSoporte>(RUTAS_SAAS.soporte(id), { method: "POST", body: { motivo } }),
  pagosManuales: (estado: EstadoPagoSuscripcion | "" = "pendiente_verificacion") =>
    apiFetch<PagoManualPlataforma[]>(`${RUTAS_SAAS.pagosManuales}${query({ estado })}`),
  aprobarPago: (id: number, motivo: string) =>
    apiFetch<PagoManualPlataforma>(RUTAS_SAAS.aprobarPago(id), { method: "POST", body: { motivo } }),
  rechazarPago: (id: number, motivo: string) =>
    apiFetch<PagoManualPlataforma>(RUTAS_SAAS.rechazarPago(id), { method: "POST", body: { motivo } }),
  auditoria: (filtros: FiltrosAuditoria = {}) =>
    apiFetch<RegistroAuditoria[]>(`${RUTAS_SAAS.auditoria}${query({ ...filtros })}`),
};
