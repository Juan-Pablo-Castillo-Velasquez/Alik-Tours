// Handlers de MSW del SaaS (planes, registro de agencias, suscripción y
// consola de la plataforma). Formas copiadas de docs/API-SAAS.md (rama
// saas/suscripciones, 2026-12-02); mismas rutas que RUTAS_SAAS en
// src/app/services/saas.service.ts.
// Cada test los activa con server.use(...saasHandlers()) o los que necesite.
import { http, HttpResponse } from "msw";
import { PLANES_REFERENCIA, type Plan } from "../../app/content/plataforma";
import type {
  AgenciaPlataforma,
  MetricasPlataforma,
  MiSuscripcion,
  PagoSuscripcion,
  RegistroAuditoria,
} from "../../app/services/saas.service";
import { API } from "./handlers";

export const planesApi: Plan[] = [
  { ...PLANES_REFERENCIA[0], precio_mensual_cop: 139_000, precio_anual_cop: 1_390_000, stripe_disponible: true },
  { ...PLANES_REFERENCIA[1], stripe_disponible: true },
  { ...PLANES_REFERENCIA[2], stripe_disponible: true },
];

export const planPrueba: Plan = {
  clave: "prueba",
  nombre: "Prueba gratis",
  precio_mensual_cop: 0,
  precio_anual_cop: 0,
  limites: { ...PLANES_REFERENCIA[1].limites, max_usuarios: 2, max_productos: 10, max_paginas: 5 },
};

export const SLUGS_OCUPADOS = new Set(["viajes-andes"]);

/** MiSuscripcion de ejemplo (docs/API-SAAS.md §1). */
export function suscripcion(parcial: Partial<MiSuscripcion> = {}): MiSuscripcion {
  return {
    agencia: { id_agencia: 3, slug: "viajes-sol", nombre: "Viajes Sol" },
    plan: planPrueba,
    estado: "prueba",
    ciclo: null,
    metodo_cobro: null,
    es_fundador: false,
    prueba_fin: "2026-12-16T15:00:00",
    periodo_fin: null,
    gracia_hasta: null,
    suspendida_en: null,
    cancelada_en: null,
    cancelar_al_final_periodo: false,
    dias_restantes: 5,
    aviso: { tipo: "prueba", nivel: "info", mensaje: "Te quedan 5 días de prueba." },
    limites: planPrueba.limites,
    uso: {
      max_usuarios: { uso: 1, limite: 2 },
      max_productos: { uso: 4, limite: 10 },
      max_paginas: { uso: 2, limite: 5 },
      max_banners: { uso: 0, limite: 3 },
      max_documentos_dian_mes: { uso: 0, limite: 20 },
      almacenamiento_mb: { uso: null, limite: 500 },
    },
    plan_siguiente: null,
    proximo_cobro: null,
    pago_pendiente: null,
    stripe_disponible: true,
    ...parcial,
  };
}

export const pagoPendiente: PagoSuscripcion = {
  id: 7,
  id_agencia: 3,
  metodo: "nequi",
  plan: "profesional",
  ciclo: "mensual",
  monto_cop: 299000,
  moneda: "COP",
  estado: "pendiente_verificacion",
  referencia: "M123456",
  fecha_pago: "2026-12-02",
  tiene_comprobante: true,
  creado_en: "2026-12-02T15:00:00",
  agencia: { id_agencia: 3, slug: "caribe-sol", nombre: "Caribe Sol" },
};

export const agenciasApi: AgenciaPlataforma[] = [
  {
    id_agencia: 2,
    slug: "viajes-andes",
    nombre: "Viajes Andes",
    estado: "activa",
    plan: "profesional",
    email_contacto: "admin@andes.test",
    creada_en: "2026-11-01T10:00:00",
    suscripcion: { estado: "activa", plan: "profesional", ciclo: "mensual", metodo_cobro: "manual", periodo_fin: "2027-01-02T00:00:00" },
  },
  {
    id_agencia: 3,
    slug: "caribe-sol",
    nombre: "Caribe Sol",
    estado: "activa",
    plan: "prueba",
    email_contacto: "hola@caribe.test",
    creada_en: "2026-11-20T10:00:00",
    suscripcion: { estado: "prueba", plan: "prueba", prueba_fin: "2026-12-04T00:00:00", extensiones_prueba: 0 },
  },
  {
    id_agencia: 4,
    slug: "llanos-tour",
    nombre: "Llanos Tour",
    estado: "suspendida",
    plan: "inicial",
    email_contacto: "info@llanos.test",
    creada_en: "2026-10-01T10:00:00",
    suscripcion: { estado: "suspendida", plan: "inicial", metodo_cobro: "manual" },
  },
];

export const metricasApi: MetricasPlataforma = {
  agencias_por_estado: { pendiente_verificacion: 0, prueba: 3, activa: 2, vencida: 0, suspendida: 1, cancelada: 0 },
  mrr_cop: 881500,
  mrr_usd_ref: 220.38,
  pruebas_por_vencer: [{ id_agencia: 3, slug: "caribe-sol", nombre: "Caribe Sol", prueba_fin: "2026-12-04T00:00:00", dias_restantes: 2 }],
  en_gracia: [],
  pagos_por_verificar: { total: 1, mas_antiguo_horas: 26.5 },
  altas_por_mes: [{ mes: "2026-12", altas: 4 }],
  conversion_prueba_30d: { finalizadas: 4, convertidas: 1, tasa: 0.25 },
};

export const auditoriaApi: RegistroAuditoria[] = [
  {
    id: 1,
    fecha: "2026-12-02T15:00:00",
    actor_tipo: "superadmin",
    actor_id: 9,
    id_agencia: 4,
    accion: "agencia.suspender",
    motivo: "Pago rechazado tres veces",
    datos_antes: { estado: "activa" },
    datos_despues: { estado: "suspendida" },
  },
];

export function saasHandlers() {
  return [
    http.get(`${API}/api/planes`, () =>
      HttpResponse.json({ planes: planesApi, dias_prueba: 14, moneda: "COP", precios_antes_de_iva: true, stripe_disponible: true }),
    ),
    http.get(`${API}/api/registro-agencia/slug-disponible`, ({ request }) => {
      const slug = new URL(request.url).searchParams.get("slug") ?? "";
      return HttpResponse.json(
        SLUGS_OCUPADOS.has(slug)
          ? { slug, disponible: false, motivo: "en_uso", mensaje: "Este subdominio no está disponible", sugerencias: [`${slug}-co`, `${slug}-2`] }
          : { slug, disponible: true, motivo: null, mensaje: null, sugerencias: [] },
      );
    }),
    http.get(`${API}/api/registro-agencia/legal`, () =>
      HttpResponse.json({ terminos_version: "2026-12-02", tratamiento_datos_version: "2026-12-02", privacidad_version: "2026-12-02" }),
    ),
    http.post(`${API}/api/registro-agencia`, async ({ request }) => {
      const cuerpo = (await request.json()) as { slug: string; correo: string };
      return HttpResponse.json(
        {
          mensaje: "Revisa tu correo para verificar la cuenta. Tu prueba de 14 días empieza al verificar.",
          slug: cuerpo.slug,
          correo: cuerpo.correo,
          estado: "pendiente_verificacion",
          url_panel: `http://localhost:5173/admin?agencia=${cuerpo.slug}`,
        },
        { status: 201 },
      );
    }),
    http.post(`${API}/auth/resend-verification`, () => HttpResponse.json({ message: "Si la cuenta existe, enviamos el correo." })),
    http.get(`${API}/api/mi-suscripcion`, () => HttpResponse.json(suscripcion())),
    http.get(`${API}/api/mi-suscripcion/pagos`, () => HttpResponse.json([])),
  ];
}
