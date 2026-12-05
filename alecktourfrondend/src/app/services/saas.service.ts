import { apiFetch, obtenerArchivoProtegido } from "../api/v1/api";
import type { Ciclo, LimitesPlan, Plan } from "../content/plataforma";

// Cliente del backend del SaaS: planes, alta pública de agencias, suscripción
// de la agencia y consola de la plataforma (superadmin).
//
// Contrato: docs/API-SAAS.md (rama saas/suscripciones, versión 2026-12-02).
// TODAS las rutas están en RUTAS_SAAS: si el backend cambia una, se ajusta
// solo aquí (y su handler en src/test/msw/saas.ts).

export const RUTAS_SAAS = {
  planes: "/planes",
  funciones: "/agencia/funciones",
  registro: "/registro-agencia",
  registroLegal: "/registro-agencia/legal",
  slugDisponible: (slug: string) => `/registro-agencia/slug-disponible?slug=${encodeURIComponent(slug)}`,
  reenviarVerificacion: "/auth/resend-verification",
  // Agencia (rol admin)
  miSuscripcion: "/mi-suscripcion",
  misPagos: "/mi-suscripcion/pagos",
  datosPagoManual: (plan: string, ciclo: Ciclo) =>
    `/mi-suscripcion/pago-manual?plan=${encodeURIComponent(plan)}&ciclo=${ciclo}`,
  pagosManuales: "/mi-suscripcion/pagos-manuales",
  checkout: "/mi-suscripcion/checkout",
  portal: "/mi-suscripcion/portal",
  cambiarPlan: "/mi-suscripcion/cambiar-plan",
  cancelar: "/mi-suscripcion/cancelar",
  reanudar: "/mi-suscripcion/reanudar",
  // Consola superadmin
  metricas: "/plataforma/metricas",
  agencias: "/plataforma/agencias",
  detalleAgencia: (id: number) => `/plataforma/agencias/${id}/detalle`,
  planAgencia: (id: number) => `/plataforma/agencias/${id}/plan`,
  extenderPrueba: (id: number) => `/plataforma/agencias/${id}/extender-prueba`,
  suspender: (id: number) => `/plataforma/agencias/${id}/suspender`,
  reactivar: (id: number) => `/plataforma/agencias/${id}/reactivar`,
  soporte: (id: number) => `/plataforma/agencias/${id}/soporte`,
  cerrarSoporte: (idSesion: number) => `/plataforma/soporte/${idSesion}/cerrar`,
  escrituraSoporte: (idSesion: number) => `/plataforma/soporte/${idSesion}/escritura`,
  pagosSuscripcion: "/plataforma/pagos-suscripcion",
  comprobante: (id: number) => `/plataforma/pagos-suscripcion/${id}/comprobante`,
  aprobarPago: (id: number) => `/plataforma/pagos-suscripcion/${id}/aprobar`,
  rechazarPago: (id: number) => `/plataforma/pagos-suscripcion/${id}/rechazar`,
  auditoria: "/plataforma/auditoria",
  auditoriaCsv: "/plataforma/auditoria/csv",
} as const;

// ─── Planes ──────────────────────────────────────────────────────────────────

export interface PlanesRespuesta {
  planes: Plan[];
  dias_prueba?: number;
  moneda?: string;
  precios_antes_de_iva?: boolean;
  trm_referencia?: number;
  stripe_disponible?: boolean;
}

export interface FuncionesAgencia {
  slug: string;
  nombre: string;
  plan: string;
  estado: string;
  funciones: Partial<Record<string, boolean>>;
  mostrar_marca_plataforma?: boolean;
  sitio_en_prueba?: boolean;
}

// ─── Alta pública ────────────────────────────────────────────────────────────

export interface SlugDisponible {
  slug?: string;
  disponible: boolean;
  /** null | "formato" | "reservado" | "en_uso" */
  motivo?: string | null;
  mensaje?: string | null;
  sugerencias?: string[];
}

export interface VersionesLegales {
  terminos_version: string;
  tratamiento_datos_version: string;
  privacidad_version?: string;
}

export interface RegistroAgenciaInput {
  nombre_agencia: string;
  slug: string;
  nombre_admin: string;
  correo: string;
  password: string;
  telefono: string;
  pais: string;
  ciudad: string;
  plan_interes: string;
  acepta_terminos: true;
  acepta_tratamiento_datos: true;
  terminos_version: string;
  tratamiento_datos_version: string;
  /** Honeypot: las personas lo dejan vacío. */
  sitio_web: string;
}

export interface RegistroAgenciaRespuesta {
  mensaje?: string;
  slug: string;
  correo: string;
  estado?: string;
  url_panel?: string | null;
}

// ─── Suscripción de la agencia ────────────────────────────────────────────────

export type EstadoSuscripcion = "pendiente_verificacion" | "prueba" | "activa" | "vencida" | "suspendida" | "cancelada";
export type MetodoCobro = "stripe" | "manual";
export type EstadoPagoSuscripcion = "pendiente_verificacion" | "aprobado" | "rechazado";

export interface PagoSuscripcion {
  id: number;
  id_agencia?: number;
  metodo: "stripe" | "transferencia" | "nequi" | string;
  plan?: string | null;
  ciclo?: Ciclo | null;
  monto_cop: number;
  moneda?: string;
  periodo_desde?: string | null;
  periodo_hasta?: string | null;
  estado: EstadoPagoSuscripcion;
  referencia?: string | null;
  fecha_pago?: string | null;
  tiene_comprobante?: boolean;
  verificado_en?: string | null;
  motivo_rechazo?: string | null;
  creado_en?: string | null;
  /** Solo en la consola de la plataforma. */
  agencia?: { id_agencia: number; slug: string; nombre: string } | null;
}

export interface UsoLimite {
  uso: number | null;
  limite: number | null;
}

export interface AvisoSuscripcion {
  tipo: string;
  nivel: "info" | "aviso" | "error";
  mensaje: string;
}

export interface MiSuscripcion {
  agencia?: { id_agencia: number; slug: string; nombre: string };
  plan: Plan;
  estado: EstadoSuscripcion;
  ciclo?: Ciclo | null;
  metodo_cobro?: MetodoCobro | null;
  es_fundador?: boolean;
  prueba_fin?: string | null;
  periodo_fin?: string | null;
  gracia_hasta?: string | null;
  suspendida_en?: string | null;
  cancelada_en?: string | null;
  cancelar_al_final_periodo?: boolean;
  dias_restantes?: number | null;
  aviso?: AvisoSuscripcion | null;
  limites?: LimitesPlan;
  uso?: Record<string, UsoLimite>;
  plan_siguiente?: string | Plan | null;
  proximo_cobro?: { fecha: string; monto_cop: number; plan: string; ciclo: Ciclo; metodo: string } | null;
  pago_pendiente?: PagoSuscripcion | null;
  stripe_disponible?: boolean;
}

export interface CambioPlanInput {
  plan: string;
  ciclo: Ciclo;
}

export interface DatosPagoManual {
  plan: string;
  ciclo: Ciclo;
  monto_cop: number;
  datos_pago: {
    banco?: string | null;
    tipo_cuenta?: string | null;
    numero_cuenta?: string | null;
    titular?: string | null;
    nit_titular?: string | null;
    nequi?: string | null;
  };
  instrucciones?: string | null;
}

export interface PagoManualInput extends CambioPlanInput {
  metodo: "transferencia" | "nequi";
  referencia: string;
  fecha_pago?: string;
  comprobante?: File | null;
}

// ─── Consola de la plataforma ───────────────────────────────────────────────

export interface ResumenSuscripcion {
  estado: EstadoSuscripcion;
  plan: string;
  ciclo?: Ciclo | null;
  metodo_cobro?: MetodoCobro | null;
  prueba_fin?: string | null;
  periodo_fin?: string | null;
  gracia_hasta?: string | null;
  cancelar_al_final_periodo?: boolean;
  extensiones_prueba?: number | null;
}

export interface AgenciaPlataforma {
  id_agencia: number;
  slug: string;
  nombre: string;
  /** Estado de la agencia (activa | suspendida) de multi-agencia. */
  estado: string;
  dominio_personalizado?: string | null;
  plan: string;
  nombre_contacto?: string | null;
  email_contacto?: string | null;
  telefono_contacto?: string | null;
  pais?: string | null;
  motivo_suspension?: string | null;
  creada_en?: string | null;
  suscripcion?: ResumenSuscripcion | null;
}

export interface DetalleAgencia {
  agencia: AgenciaPlataforma;
  suscripcion: MiSuscripcion | null;
  pagos: PagoSuscripcion[];
  admins: { id_usuario: number; correo: string; verificado: boolean; ultimo_login?: string | null }[];
  accesos_soporte: SesionSoporte[];
}

export interface MetricasPlataforma {
  agencias_por_estado: Partial<Record<EstadoSuscripcion, number>>;
  mrr_cop: number;
  mrr_usd_ref?: number | null;
  pruebas_por_vencer: { id_agencia: number; slug: string; nombre: string; prueba_fin: string; dias_restantes: number }[];
  en_gracia: { id_agencia: number; slug: string; nombre: string; gracia_hasta: string }[];
  pagos_por_verificar: { total: number; mas_antiguo_horas: number | null };
  altas_por_mes?: { mes: string; altas: number }[];
  conversion_prueba_30d?: { finalizadas: number; convertidas: number; tasa: number | null } | null;
}

export interface RegistroAuditoria {
  id: number;
  fecha: string;
  actor_tipo: "superadmin" | "sistema" | "stripe" | "agencia" | string;
  actor_id?: number | null;
  id_agencia?: number | null;
  accion: string;
  motivo?: string | null;
  datos_antes?: Record<string, unknown> | null;
  datos_despues?: Record<string, unknown> | null;
  ip?: string | null;
  sesion_soporte_id?: number | null;
}

export interface PaginaAuditoria {
  total: number;
  items: RegistroAuditoria[];
}

export interface FiltrosAuditoria {
  id_agencia?: number | null;
  accion?: string;
  actor_tipo?: string;
  desde?: string;
  hasta?: string;
  limit?: number;
  offset?: number;
}

export interface SesionSoporte {
  id: number;
  id_agencia: number;
  id_superadmin?: number;
  motivo: string;
  motivo_escritura?: string | null;
  solo_lectura: boolean;
  inicio: string;
  expira_en: string;
  cerrada_en?: string | null;
  activa?: boolean;
}

function query(params: Record<string, string | number | null | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") q.set(k, String(v));
  const s = q.toString();
  return s ? `?${s}` : "";
}

/** Código de negocio de un error de la API (docs/API-SAAS.md §0), si lo trae. */
export function codigoError(error: unknown): string | undefined {
  const datos = (error as { datos?: { codigo?: unknown } } | null)?.datos;
  return typeof datos?.codigo === "string" ? datos.codigo : undefined;
}

/** Campo extra de un error de negocio (sugerencias, excesos…). */
export function datoError<T>(error: unknown, campo: string): T | undefined {
  return (error as { datos?: Record<string, unknown> } | null)?.datos?.[campo] as T | undefined;
}

export const saasService = {
  planes: () => apiFetch<PlanesRespuesta>(RUTAS_SAAS.planes),
  funciones: () => apiFetch<FuncionesAgencia>(RUTAS_SAAS.funciones),

  slugDisponible: (slug: string) => apiFetch<SlugDisponible>(RUTAS_SAAS.slugDisponible(slug)),
  versionesLegales: () => apiFetch<VersionesLegales>(RUTAS_SAAS.registroLegal),
  registrar: (datos: RegistroAgenciaInput) =>
    apiFetch<RegistroAgenciaRespuesta>(RUTAS_SAAS.registro, { method: "POST", body: datos }),
  /** Reenvía la verificación en la agencia recién creada (cabecera X-Agencia). */
  reenviarVerificacion: (correo: string, slug: string) =>
    apiFetch<Record<string, unknown>>(RUTAS_SAAS.reenviarVerificacion, {
      method: "POST",
      body: { correo_electronico: correo },
      headers: { "X-Agencia": slug },
    }),

  miSuscripcion: () => apiFetch<MiSuscripcion>(RUTAS_SAAS.miSuscripcion),
  misPagos: () => apiFetch<PagoSuscripcion[]>(RUTAS_SAAS.misPagos),
  datosPagoManual: (plan: string, ciclo: Ciclo) => apiFetch<DatosPagoManual>(RUTAS_SAAS.datosPagoManual(plan, ciclo)),
  reportarPagoManual: ({ comprobante, ...datos }: PagoManualInput) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(datos)) if (v !== undefined && v !== "") fd.append(k, String(v));
    if (comprobante) fd.append("comprobante", comprobante);
    return apiFetch<PagoSuscripcion>(RUTAS_SAAS.pagosManuales, { method: "POST", body: fd });
  },
  /** Crea la sesión de Stripe Checkout; el navegador se va a `url`. */
  checkout: (datos: CambioPlanInput) =>
    apiFetch<{ url: string; id_sesion?: string }>(RUTAS_SAAS.checkout, { method: "POST", body: datos }),
  portal: () => apiFetch<{ url: string }>(RUTAS_SAAS.portal, { method: "POST" }),
  cambiarPlan: (datos: CambioPlanInput) =>
    apiFetch<MiSuscripcion>(RUTAS_SAAS.cambiarPlan, { method: "POST", body: datos }),
  cancelar: (motivo?: string) =>
    apiFetch<MiSuscripcion>(RUTAS_SAAS.cancelar, { method: "POST", body: { motivo: motivo || null } }),
  reanudar: () => apiFetch<MiSuscripcion>(RUTAS_SAAS.reanudar, { method: "POST" }),

  // Consola superadmin
  metricas: () => apiFetch<MetricasPlataforma>(RUTAS_SAAS.metricas),
  agencias: (filtros: { estado?: string; plan?: string; metodo?: string; q?: string } = {}) =>
    apiFetch<AgenciaPlataforma[]>(`${RUTAS_SAAS.agencias}${query(filtros)}`),
  detalleAgencia: (id: number) => apiFetch<DetalleAgencia>(RUTAS_SAAS.detalleAgencia(id)),
  cambiarPlanAgencia: (id: number, datos: { plan: string; ciclo?: Ciclo; motivo: string; aplicar_ya: boolean; forzar?: boolean }) =>
    apiFetch<AgenciaPlataforma>(RUTAS_SAAS.planAgencia(id), { method: "POST", body: datos }),
  extenderPrueba: (id: number, dias: number, motivo: string) =>
    apiFetch<AgenciaPlataforma>(RUTAS_SAAS.extenderPrueba(id), { method: "POST", body: { dias, motivo } }),
  suspender: (id: number, motivo: string) =>
    apiFetch<AgenciaPlataforma>(RUTAS_SAAS.suspender(id), { method: "POST", body: { motivo } }),
  reactivar: (id: number, motivo: string) =>
    apiFetch<AgenciaPlataforma>(RUTAS_SAAS.reactivar(id), { method: "POST", body: { motivo } }),
  iniciarSoporte: (id: number, motivo: string) =>
    apiFetch<{ token: string; sesion: SesionSoporte }>(RUTAS_SAAS.soporte(id), { method: "POST", body: { motivo } }),
  cerrarSoporte: (idSesion: number) => apiFetch<SesionSoporte>(RUTAS_SAAS.cerrarSoporte(idSesion), { method: "POST" }),
  /**
   * Segundo motivo para escribir en modo soporte. La consola /plataforma no
   * acepta el token de soporte: va con la sesión normal del superadmin.
   */
  habilitarEscrituraSoporte: (idSesion: number, motivo: string) => {
    const propio = localStorage.getItem("token");
    return apiFetch<SesionSoporte>(RUTAS_SAAS.escrituraSoporte(idSesion), {
      method: "POST",
      body: { motivo },
      headers: propio ? { Authorization: `Bearer ${propio}` } : undefined,
    });
  },
  pagosSuscripcion: (estado: EstadoPagoSuscripcion | "" = "pendiente_verificacion", id_agencia?: number) =>
    apiFetch<PagoSuscripcion[]>(`${RUTAS_SAAS.pagosSuscripcion}${query({ estado, id_agencia })}`),
  comprobante: (id: number) => obtenerArchivoProtegido(RUTAS_SAAS.comprobante(id)),
  aprobarPago: (id: number, motivo?: string) =>
    apiFetch<PagoSuscripcion>(RUTAS_SAAS.aprobarPago(id), { method: "POST", body: { motivo: motivo || null } }),
  rechazarPago: (id: number, motivo: string) =>
    apiFetch<PagoSuscripcion>(RUTAS_SAAS.rechazarPago(id), { method: "POST", body: { motivo } }),
  auditoria: (filtros: FiltrosAuditoria = {}) =>
    apiFetch<PaginaAuditoria>(`${RUTAS_SAAS.auditoria}${query({ ...filtros })}`),
  auditoriaCsvRuta: (filtros: FiltrosAuditoria = {}) => `${RUTAS_SAAS.auditoriaCsv}${query({ ...filtros })}`,
};
