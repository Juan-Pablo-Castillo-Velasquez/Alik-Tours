// Identidad y datos comerciales de la PLATAFORMA (el SaaS para agencias),
// distintos de la identidad de cada agencia (SitioContext). La página de venta
// (/para-agencias), el registro de agencias y los documentos legales del SaaS
// usan esto y nunca el nombre o el logo de la agencia que sirve el dominio.
//
// Fuente de los precios y límites: docs/SAAS-PRODUCTO.md, secciones 1.3 y 1.4.
// La página los pide a GET /api/planes; PLANES_REFERENCIA solo se usa si esa
// ruta aún no existe o falla, para que la tabla no quede vacía.

export const NOMBRE_PLATAFORMA = "AlikTours";
export const DESCRIPTOR_PLATAFORMA = "Software para agencias de viajes";

/** Correo de contacto de la plataforma (VITE_PLATAFORMA_CORREO). Sin valor no se inventa. */
export const CORREO_PLATAFORMA: string | null =
  ((import.meta.env.VITE_PLATAFORMA_CORREO as string | undefined) ?? "").trim() || null;

/** Dominio raíz donde viven los subdominios de las agencias (VITE_PLATAFORMA_DOMINIO). */
export function dominioPlataforma(): string {
  const env = ((import.meta.env.VITE_PLATAFORMA_DOMINIO as string | undefined) ?? "").trim();
  if (env) return env.replace(/^https?:\/\//, "").replace(/\/+$/, "");
  return typeof window !== "undefined" ? window.location.host : "tu-dominio";
}

export const DIAS_PRUEBA = 14;

export type ClavePlan = "prueba" | "inicial" | "profesional" | "empresarial";
export type Ciclo = "mensual" | "anual";
export type Soporte = "correo_72h" | "correo_chat_24h" | "prioritario_4h" | "dedicado";

/** Claves de planes.limites (docs/SAAS-PRODUCTO.md 1.4). null = ilimitado. */
export interface LimitesPlan {
  max_usuarios?: number | null;
  max_productos?: number | null;
  max_paginas?: number | null;
  max_banners?: number | null;
  almacenamiento_mb?: number | null;
  modulo_vuelos?: boolean;
  modulo_comunidad?: boolean;
  modulo_empresas?: boolean;
  temas_temporada?: boolean;
  roles_personalizados?: boolean;
  subdominio?: boolean;
  dominio_propio?: boolean;
  dominios_adicionales?: number | null;
  quitar_marca_plataforma?: boolean;
  pasarela_manual?: boolean;
  pasarela_nequi?: boolean;
  pasarela_paypal?: boolean;
  pasarela_stripe?: boolean;
  facturacion_electronica?: boolean;
  max_documentos_dian_mes?: number | null;
  exportar_datos?: boolean;
  retencion_actividad_dias?: number | null;
  acceso_api?: boolean;
  soporte?: Soporte;
  [clave: string]: unknown;
}

export interface Plan {
  clave: ClavePlan | string;
  nombre: string;
  precio_mensual_cop: number;
  precio_anual_cop: number;
  precio_mensual_usd_ref?: number | null;
  precio_anual_usd_ref?: number | null;
  limites: LimitesPlan;
  visible?: boolean;
  orden?: number;
  activo?: boolean;
  /** Stripe Billing configurado y el plan con price de Stripe. */
  stripe_disponible?: boolean;
  /** Para quién es (texto corto). Si la API no lo trae, se usa el del doc. */
  descripcion?: string | null;
}

const BASE_TODOS = {
  temas_temporada: true,
  subdominio: true,
  pasarela_manual: true,
  pasarela_nequi: true,
  pasarela_paypal: true,
  exportar_datos: true,
  modulo_iot: false,
} as const;

/** Respaldo con los valores del doc de producto (1.3 y 1.4). */
export const PLANES_REFERENCIA: Plan[] = [
  {
    clave: "inicial",
    nombre: "Inicial",
    precio_mensual_cop: 129_000,
    precio_anual_cop: 1_290_000,
    precio_mensual_usd_ref: 32,
    precio_anual_usd_ref: 323,
    orden: 1,
    descripcion: "Agencias de 1 a 2 personas que quieren vender en línea.",
    limites: {
      ...BASE_TODOS,
      max_usuarios: 2,
      max_productos: 30,
      max_paginas: 5,
      max_banners: 3,
      almacenamiento_mb: 1024,
      modulo_vuelos: false,
      modulo_comunidad: false,
      modulo_empresas: false,
      roles_personalizados: false,
      dominio_propio: false,
      dominios_adicionales: 0,
      quitar_marca_plataforma: false,
      pasarela_stripe: false,
      facturacion_electronica: false,
      max_documentos_dian_mes: 0,
      retencion_actividad_dias: 30,
      acceso_api: false,
      soporte: "correo_72h",
    },
  },
  {
    clave: "profesional",
    nombre: "Profesional",
    precio_mensual_cop: 299_000,
    precio_anual_cop: 2_990_000,
    precio_mensual_usd_ref: 75,
    precio_anual_usd_ref: 748,
    orden: 2,
    descripcion: "Agencias establecidas, con asesores y dominio propio.",
    limites: {
      ...BASE_TODOS,
      max_usuarios: 8,
      max_productos: 200,
      max_paginas: 20,
      max_banners: 15,
      almacenamiento_mb: 5120,
      modulo_vuelos: true,
      modulo_comunidad: true,
      modulo_empresas: true,
      roles_personalizados: true,
      dominio_propio: true,
      dominios_adicionales: 0,
      quitar_marca_plataforma: true,
      pasarela_stripe: true,
      facturacion_electronica: true,
      max_documentos_dian_mes: 300,
      retencion_actividad_dias: 180,
      acceso_api: false,
      soporte: "correo_chat_24h",
    },
  },
  {
    clave: "empresarial",
    nombre: "Empresarial",
    precio_mensual_cop: 699_000,
    precio_anual_cop: 6_990_000,
    precio_mensual_usd_ref: 175,
    precio_anual_usd_ref: 1748,
    orden: 3,
    descripcion: "Mayoristas y operadores con equipo grande y alto volumen de facturas.",
    limites: {
      ...BASE_TODOS,
      max_usuarios: 30,
      max_productos: null,
      max_paginas: null,
      max_banners: null,
      almacenamiento_mb: 20480,
      modulo_vuelos: true,
      modulo_comunidad: true,
      modulo_empresas: true,
      roles_personalizados: true,
      dominio_propio: true,
      dominios_adicionales: 2,
      quitar_marca_plataforma: true,
      pasarela_stripe: true,
      facturacion_electronica: true,
      max_documentos_dian_mes: 3000,
      retencion_actividad_dias: 730,
      acceso_api: true,
      soporte: "prioritario_4h",
    },
  },
];

export const DESCRIPCION_PLAN: Record<string, string> = Object.fromEntries(
  PLANES_REFERENCIA.map((p) => [p.clave, p.descripcion ?? ""]),
);

export const NOMBRE_PLAN: Record<string, string> = {
  prueba: "Prueba gratis",
  inicial: "Inicial",
  profesional: "Profesional",
  empresarial: "Empresarial",
};

export const TEXTO_SOPORTE: Record<Soporte, string> = {
  correo_72h: "Correo, primera respuesta en 72 h hábiles",
  correo_chat_24h: "Correo y chat, primera respuesta en 24 h hábiles",
  prioritario_4h: "Prioritario, primera respuesta en 4 h hábiles",
  dedicado: "Acompañamiento dedicado",
};

/** Etiquetas de los límites que se muestran al cliente (uso vs. límite y tabla de planes). */
export const ETIQUETA_LIMITE: Record<string, string> = {
  max_usuarios: "Usuarios del panel",
  max_productos: "Productos (hoteles, paquetes y vuelos)",
  max_paginas: "Páginas del sitio",
  max_banners: "Promociones y banners activos",
  almacenamiento_mb: "Almacenamiento de imágenes y videos",
  max_documentos_dian_mes: "Documentos DIAN por mes",
  modulo_vuelos: "Módulo de vuelos",
  modulo_comunidad: "Comunidad y videos",
  modulo_empresas: "Empresas y contactos corporativos",
  roles_personalizados: "Roles personalizados",
  dominio_propio: "Dominio propio con certificado",
  quitar_marca_plataforma: `Quitar «Hecho con ${NOMBRE_PLATAFORMA}» del pie`,
  pasarela_stripe: "Cobro con tarjeta (Stripe)",
  facturacion_electronica: "Facturación electrónica con proveedor real",
  retencion_actividad_dias: "Historial de actividad",
  dominios_adicionales: "Dominios adicionales",
  acceso_api: "Llaves de API de solo lectura",
};

const formatoCop = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 });
const formatoNumero = new Intl.NumberFormat("es-CO");

/** 129000 → "$ 129.000" (sin decimales). */
export function cop(valor: number): string {
  return formatoCop.format(valor).replace(/\u00a0/g, " ");
}

export function numero(valor: number): string {
  return formatoNumero.format(valor);
}

/** Texto legible de un límite numérico o booleano. */
export function textoLimite(clave: string, valor: unknown): string {
  if (valor === null) return "Ilimitado";
  if (typeof valor === "boolean") return valor ? "Incluido" : "No incluido";
  if (typeof valor === "number") {
    if (clave === "almacenamiento_mb") return valor >= 1024 ? `${numero(Math.round((valor / 1024) * 10) / 10)} GB` : `${numero(valor)} MB`;
    if (clave === "retencion_actividad_dias") return `${numero(valor)} días`;
    return numero(valor);
  }
  if (typeof valor === "string" && valor in TEXTO_SOPORTE) return TEXTO_SOPORTE[valor as Soporte];
  return valor === undefined ? "—" : String(valor);
}

/** Planes pagos visibles, en orden. */
export function planesVisibles(planes: Plan[]): Plan[] {
  return planes
    .filter((p) => p.clave !== "prueba" && p.visible !== false)
    .sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0));
}
