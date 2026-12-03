// Handlers de MSW del SaaS (planes, registro de agencias, suscripción y
// consola de la plataforma). CONTRATO PROVISIONAL: mismas rutas que
// RUTAS_SAAS en src/app/services/saas.service.ts. Cuando exista
// docs/API-SAAS.md, ajustar estas respuestas a lo que devuelva el backend real.
// Cada test los activa con server.use(...saasHandlers()) o los que necesite.
import { http, HttpResponse } from "msw";
import { PLANES_REFERENCIA, type Plan } from "../../app/content/plataforma";
import type { AgenciaPlataforma, MiSuscripcion } from "../../app/services/saas.service";
import { API } from "./handlers";

export const planesApi: Plan[] = [
  { ...PLANES_REFERENCIA[0], precio_mensual_cop: 139_000, precio_anual_cop: 1_390_000 },
  PLANES_REFERENCIA[1],
  PLANES_REFERENCIA[2],
];

export const SLUGS_OCUPADOS = new Set(["viajes-andes"]);

export function suscripcion(parcial: Partial<MiSuscripcion> = {}): MiSuscripcion {
  return {
    estado: "prueba",
    plan: { clave: "prueba", nombre: "Prueba gratis" },
    ciclo: null,
    metodo_cobro: null,
    prueba_fin: new Date(Date.now() + 5 * 86_400_000).toISOString(),
    periodo_fin: null,
    gracia_hasta: null,
    cancelar_al_final_periodo: false,
    limites: { max_usuarios: 2, max_productos: 10, max_paginas: 5, max_banners: 3, almacenamiento_mb: 500 },
    uso: { max_usuarios: 1, max_productos: 4, max_paginas: 2, max_banners: 0, almacenamiento_mb: 120 },
    pagos: [],
    stripe_disponible: true,
    datos_pago_manual: { banco: "Banco de ejemplo", tipo_cuenta: "Ahorros", numero_cuenta: "000-000000-00", titular: "Ejemplo SAS", nequi: null },
    correo_verificado: true,
    ...parcial,
  };
}

export const agenciasApi: AgenciaPlataforma[] = [
  {
    id_agencia: 2,
    slug: "viajes-andes",
    nombre: "Viajes Andes",
    estado: "activa",
    plan: "profesional",
    estado_suscripcion: "activa",
    ciclo: "mensual",
    metodo_cobro: "manual",
    periodo_fin: "2027-01-02T00:00:00Z",
    email_contacto: "admin@andes.test",
    creada_en: "2026-11-01T10:00:00Z",
  },
  {
    id_agencia: 3,
    slug: "caribe-sol",
    nombre: "Caribe Sol",
    estado: "activa",
    plan: "prueba",
    estado_suscripcion: "prueba",
    prueba_fin: "2026-12-04T00:00:00Z",
    extensiones_prueba: 0,
    email_contacto: "hola@caribe.test",
    creada_en: "2026-11-20T10:00:00Z",
  },
  {
    id_agencia: 4,
    slug: "llanos-tour",
    nombre: "Llanos Tour",
    estado: "suspendida",
    plan: "inicial",
    estado_suscripcion: "vencida",
    metodo_cobro: "manual",
    email_contacto: "info@llanos.test",
    creada_en: "2026-10-01T10:00:00Z",
  },
];

export function saasHandlers() {
  return [
    http.get(`${API}/api/planes`, () => HttpResponse.json(planesApi)),
    http.get(`${API}/api/registro-agencia/slug-disponible`, ({ request }) => {
      const slug = new URL(request.url).searchParams.get("slug") ?? "";
      return HttpResponse.json(
        SLUGS_OCUPADOS.has(slug) ? { disponible: false, motivo: "Ese subdominio ya lo usa otra agencia." } : { disponible: true },
      );
    }),
    http.post(`${API}/api/registro-agencia`, async ({ request }) => {
      const cuerpo = (await request.json()) as { slug: string; correo_electronico: string };
      return HttpResponse.json(
        { id_agencia: 9, slug: cuerpo.slug, correo_electronico: cuerpo.correo_electronico, requiere_verificacion: true },
        { status: 201 },
      );
    }),
    http.post(`${API}/api/registro-agencia/reenviar-verificacion`, () => HttpResponse.json({ ok: true })),
    http.get(`${API}/api/mi-suscripcion`, () => HttpResponse.json(suscripcion())),
  ];
}
