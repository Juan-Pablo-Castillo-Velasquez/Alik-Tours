import { conAgencia } from "./agencia";
import { extraerLimitePlan, mensajeLimitePlan, EVENTO_LIMITE_PLAN } from "./limitePlan";
import { tokenSoporte } from "./soporte";

// En producción, VITE_API_BASE_URL debe apuntar al backend real (definida
// como variable de entorno en Vercel) — antes esto era un valor fijo a
// localhost, así que el sitio ya desplegado no podía hablar con NINGÚN
// backend real. Sin la variable definida (dev local), sigue usando
// localhost como siempre.
// En desarrollo, sin VITE_API_BASE_URL, se usa el mismo origen ("") y el
// proxy de Vite (vite.config.ts) reenvía /api, /auth y /uploads al backend.
export const BASE_URL = import.meta.env.VITE_API_BASE_URL || (import.meta.env.DEV ? "" : "http://localhost:8000");
const API_PREFIX = "/api";

interface FetchOptions extends RequestInit {
  body?: any;
}

// ─── Login (form-encoded, requerido por FastAPI OAuth2) ───────────────────────
export async function apiLogin(username: string, password: string) {
  // Como texto ya codificado (mismo formato application/x-www-form-urlencoded):
  // funciona igual en el navegador y en el entorno de pruebas (jsdom + fetch
  // de Node, que no acepta el URLSearchParams de jsdom como cuerpo).
  const body = new URLSearchParams({ username, password }).toString();

  await esperarServidor();
  const response = await fetchConReintentos(
    `${BASE_URL}/auth/login`,
    { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body },
    false,
  );

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.detail || "Login fallido");
  }

  const data = await response.json();

  // Guardar token (localStorage: misma fuente que usa AuthContext para persistir sesión)
  if (data.access_token) {
    localStorage.setItem("token", data.access_token);
  }

  return data;
}

// ─── Caché de lecturas públicas (catálogo) ───────────────────────────────────
// El catálogo (hoteles, paquetes, vuelos, banners, reseñas destacadas) es lo
// mismo para todos y casi no cambia: se guarda 60 s en memoria de la pestaña
// para que ir y volver entre páginas sea instantáneo, y dos componentes que
// piden lo mismo a la vez comparten UNA sola petición. Cualquier escritura
// (POST/PUT/PATCH/DELETE) vacía el caché, así el panel siempre ve lo último.
export const API_CACHE_TTL_MS = 60_000;
const RUTAS_CACHEABLES = [
  /^\/hoteles(\/\d+)?\/?(\?|$)/,
  /^\/hoteles\/(caracteristicas|tipos-habitacion|destinos-sugeridos)/,
  /^\/paquetes(\/\d+(\/detalle)?)?\/?(\?|$)/,
  /^\/(hoteles|paquetes)\/\d+\/similares/,
  /^\/vuelos\/?(\?|$)/,
  /^\/resenas\/destacadas/,
  /^\/promociones/,
  /^\/banners/,
  // Identidad y páginas públicas del constructor de sitio.
  /^\/sitio$/,
  /^\/paginas\//,
];
// Vistas del panel: nunca desde caché.
const PARAMETROS_SIN_CACHE = /(todos=true|incluir_inactivos=true)/;

const cacheLecturas = new Map<string, { vence: number; datos: unknown }>();
const lecturasEnCurso = new Map<string, Promise<unknown>>();

/** Vacía el caché de lecturas (tras una escritura, al cerrar sesión, en tests). */
export function limpiarCacheApi(): void {
  cacheLecturas.clear();
  lecturasEnCurso.clear();
}

export function esLecturaCacheable(endpoint: string, method = "GET"): boolean {
  return (
    method.toUpperCase() === "GET" &&
    !PARAMETROS_SIN_CACHE.test(endpoint) &&
    RUTAS_CACHEABLES.some((ruta) => ruta.test(endpoint))
  );
}

const copiar = <T,>(datos: T): T =>
  typeof structuredClone === "function" ? structuredClone(datos) : JSON.parse(JSON.stringify(datos));

// ─── Cliente general para todos los demás endpoints ──────────────────────────
const escriturasEnCurso = new Map<string, Promise<unknown>>();

/** Evento global cuando el servidor corta por exceso de envíos (429). */
export const EVENTO_LIMITE = "api:limite-envios";

// ─── Arranque en frío del backend ────────────────────────────────────────────
// En el plan gratuito de Render el backend se apaga tras ~15 min sin visitas
// y tarda hasta un minuto en volver. Mientras arranca, las peticiones fallan
// con "Failed to fetch" (o 502/503/504). Las LECTURAS se reintentan solas
// durante ese minuto y se avisa una sola vez "estamos despertando el
// servidor"; las escrituras nunca se repiten solas (no duplicar reservas).
export const EVENTO_DESPERTANDO = "api:despertando";
export const EVENTO_DESPIERTO = "api:despierto";
export const MENSAJE_SIN_CONEXION =
  "No pudimos conectar con el servidor. Revisa tu conexión e inténtalo de nuevo en un momento.";
const ESPERAS_REINTENTO_MS = [1500, 3000, 5000, 8000, 10000, 12000, 15000];
const ESTADOS_ARRANCANDO = new Set([502, 503, 504]);
let despertando = false;
let ultimaRespuestaOk = 0;

function avisarDespertando(activo: boolean) {
  if (despertando === activo || typeof window === "undefined") return;
  despertando = activo;
  window.dispatchEvent(new Event(activo ? EVENTO_DESPERTANDO : EVENTO_DESPIERTO));
}

const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** fetch con reintentos para lecturas mientras el backend arranca. */
export async function fetchConReintentos(url: string, init: RequestInit, reintentar: boolean): Promise<Response> {
  for (let intento = 0; ; intento++) {
    try {
      // Multi-agencia: X-Agencia solo si se configuró (ver agencia.ts).
      const r = await fetch(url, conAgencia(init));
      // Solo se reintenta el 502/503/504 del proxy de Render (HTML o vacío),
      // no un error real de nuestra API, que siempre viene en JSON.
      const esDelProxy = !(r.headers.get("content-type") ?? "").includes("application/json");
      if (reintentar && ESTADOS_ARRANCANDO.has(r.status) && esDelProxy && intento < ESPERAS_REINTENTO_MS.length) {
        avisarDespertando(true);
        await dormir(ESPERAS_REINTENTO_MS[intento]);
        continue;
      }
      avisarDespertando(false);
      if (r.status < 500) ultimaRespuestaOk = Date.now();
      return r;
    } catch (e) {
      // AbortError: la pantalla canceló la petición; no es un fallo de red.
      if ((e as Error)?.name === "AbortError") throw e;
      if (!reintentar || intento >= ESPERAS_REINTENTO_MS.length) {
        avisarDespertando(false);
        throw new Error(MENSAJE_SIN_CONEXION, { cause: e });
      }
      avisarDespertando(true);
      await dormir(ESPERAS_REINTENTO_MS[intento]);
    }
  }
}

/** Antes de un envío (login, registro…): si no hemos oído al servidor en los
 * últimos 2 minutos, espera a que /health responda, para no mandar el
 * formulario a un backend que todavía está arrancando. */
export async function esperarServidor(): Promise<void> {
  if (Date.now() - ultimaRespuestaOk < 120_000) return;
  await fetchConReintentos(`${BASE_URL}/health`, { cache: "no-store" }, true);
}

/** Despierta el backend apenas carga la página (sin esperar a que cada
 * pantalla pida sus datos): así el arranque en frío empieza cuanto antes. */
export function despertarServidor(): void {
  if (typeof window === "undefined" || !BASE_URL) return;
  fetch(`${BASE_URL}/health`, { method: "GET", cache: "no-store" }).catch(() => {});
}

export async function apiFetch<T>(
  endpoint: string,
  options: FetchOptions = {},
): Promise<T> {
  // Prevenir doble prefijo /api antes de decidir si se cachea.
  const ruta = endpoint.startsWith("/api/") ? endpoint.replace(/^\/api/, "") : endpoint;
  const metodo = (options.method || "GET").toUpperCase();
  if (metodo !== "GET") {
    limpiarCacheApi();
    // Doble clic o envío repetido del MISMO formulario mientras el primero
    // sigue en camino: se reutiliza la misma petición en vez de mandar dos
    // (evita reservas, PQR o mensajes duplicados).
    const cuerpo = options.body instanceof FormData ? `form:${Math.random()}` : JSON.stringify(options.body ?? null);
    const claveEscritura = `${metodo}|${ruta}|${cuerpo}`;
    const enVuelo = escriturasEnCurso.get(claveEscritura) as Promise<T> | undefined;
    if (enVuelo) return enVuelo;
    const promesa = apiFetchRed<T>(endpoint, options).finally(() => escriturasEnCurso.delete(claveEscritura));
    escriturasEnCurso.set(claveEscritura, promesa);
    return promesa;
  }
  if (!esLecturaCacheable(ruta, metodo)) {
    return apiFetchRed<T>(endpoint, options);
  }
  // El token va en la clave: un asesor logueado ve datos distintos (ej.
  // habitaciones ocultas) que un visitante.
  const clave = `${localStorage.getItem("token") ?? ""}|${ruta}`;
  const guardado = cacheLecturas.get(clave);
  if (guardado && guardado.vence > Date.now()) {
    return copiar(guardado.datos as T);
  }
  let enCurso = lecturasEnCurso.get(clave) as Promise<T> | undefined;
  if (!enCurso) {
    enCurso = apiFetchRed<T>(endpoint, options)
      .then((datos) => {
        cacheLecturas.set(clave, { vence: Date.now() + API_CACHE_TTL_MS, datos });
        return datos;
      })
      .finally(() => lecturasEnCurso.delete(clave));
    lecturasEnCurso.set(clave, enCurso);
  }
  return copiar(await enCurso);
}

async function apiFetchRed<T>(
  endpoint: string,
  options: FetchOptions = {},
): Promise<T> {
  // Prevenir doble prefijo /api (causa 404 con /api/api/...)
  if (endpoint.startsWith("/api/")) {
    console.warn(
      `apiFetch: el endpoint "${endpoint}" ya incluye /api — se eliminó el prefijo duplicado.`,
    );
    endpoint = endpoint.replace(/^\/api/, "");
  }

  // Construir URL: /auth/... no lleva prefijo /api
  const url = endpoint.startsWith("/auth")
    ? `${BASE_URL}${endpoint}`
    : `${BASE_URL}${API_PREFIX}${endpoint}`;

  // Serializar body a JSON si es un objeto plano (FormData se deja intacta:
  // el navegador debe fijar su propio Content-Type con el boundary del multipart)
  if (options.body && typeof options.body === "object" && !(options.body instanceof FormData)) {
    options.body = JSON.stringify(options.body);
    options.headers = {
      "Content-Type": "application/json",
      ...options.headers,
    };
  }

  // Agregar token de autorización si existe. En "modo soporte" (consola de
  // la plataforma) esta pestaña usa el token de la sesión de soporte.
  const token = tokenSoporte() ?? localStorage.getItem("token");
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };
  // Quien llama puede fijar su propia Authorization (p. ej. el superadmin en
  // modo soporte habla con /plataforma con su sesión normal, no la de soporte).
  if (token && !headers["Authorization"]) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const metodoRed = (options.method || "GET").toUpperCase();
  const response = await fetchConReintentos(url, { ...options, headers }, metodoRed === "GET" || metodoRed === "HEAD");

  if (!response.ok) {
    let errorData: any = {};
    try {
      errorData = await response.json();
    } catch {
      /* sin cuerpo JSON */
    }
    const detail = errorData?.detail;
    let msg: string;
    if (typeof detail === "string") {
      msg = detail;
    } else if (Array.isArray(detail)) {
      // Errores de validación de FastAPI (422): [ { loc, msg, type }, ... ].
      // Antes esto se pasaba a new Error() tal cual y el detalle llegaba a la
      // UI como "[object Object]" — aquí se convierte a texto legible.
      msg = detail
        .map((e: any) => {
          const campo = Array.isArray(e?.loc)
            ? e.loc.filter((s: unknown) => typeof s === "string").join(".")
            : "";
          const texto = e?.msg ?? "campo inválido";
          return campo ? `${campo}: ${texto}` : texto;
        })
        .join("; ");
      if (!msg) msg = "Datos inválidos en la solicitud";
    } else if (detail && typeof detail === "object") {
      msg = Object.values(detail).filter((v) => typeof v === "string").join("; ") || JSON.stringify(detail);
    } else {
      msg = "Error en la petición al servidor";
    }

    // El backend responde 401 cuando el JWT no vino, expiró o es inválido
    // (get_current_usuario, deps.py), y 403 con este mensaje exacto cuando
    // un admin desactivó la cuenta a mitad de sesión (misma lógica que
    // login_user en auth_service.py). Antes nada disparaba este evento
    // -- AuthContext ya escuchaba "auth:session-expired" pero se quedaba
    // sin usar, y una sesión invalidada en el backend seguía viéndose
    // "logueada" en el frontend hasta que el usuario cerraba sesión a mano.
    // Límite del plan del SaaS (docs/SAAS-PRODUCTO.md 1.4): 403 con
    // {"codigo": "limite_plan", "clave", "limite", "uso", "plan"} o
    // "modulo_no_incluido". Mensaje claro y aviso global con "Mejorar plan".
    const limitePlan = response.status === 403 ? extraerLimitePlan(errorData) : null;
    if (limitePlan) {
      // docs/API-SAAS.md: "detail" ya trae el texto para mostrar; si no, se arma.
      if (typeof detail !== "string" || !detail) msg = mensajeLimitePlan(limitePlan);
      window.dispatchEvent(new CustomEvent(EVENTO_LIMITE_PLAN, { detail: limitePlan }));
    }

    if (response.status === 429) {
      const segundos = Number(response.headers.get("Retry-After") ?? errorData?.reintentar_en ?? 60) || 60;
      window.dispatchEvent(new CustomEvent(EVENTO_LIMITE, { detail: { mensaje: msg, segundos } }));
    }

    if (
      response.status === 401 ||
      (response.status === 403 && msg.includes("está desactivada"))
    ) {
      window.dispatchEvent(new Event("auth:session-expired"));
    }

    // `status` permite distinguir un 404 real (p. ej. una página del sitio
    // que no existe) de un fallo de red o del servidor.
    throw Object.assign(new Error(msg || "Error en la petición al servidor"), {
      status: response.status,
      datos: errorData,
      ...(limitePlan ? { limitePlan } : {}),
    });
  }

  if (response.status === 204) return {} as T;

  return response.json() as Promise<T>;
}

/** Código HTTP de un error lanzado por apiFetch (undefined si fue de red). */
export function estadoHttp(error: unknown): number | undefined {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === "number" ? status : undefined;
}

// ─── Archivos privados (comprobantes de pago) ─────────────────────────────────
// Un <a href> no puede mandar el token: se descarga con fetch autenticado y se
// abre como blob en otra pestaña (el archivo nunca queda en una URL pública).
/** Descarga con sesión un archivo privado de la API (adjuntos del chat,
 * comprobantes) y lo devuelve como Blob. */
export async function obtenerArchivoProtegido(endpoint: string): Promise<Blob> {
  const token = tokenSoporte() ?? localStorage.getItem("token");
  const respuesta = await fetch(
    `${BASE_URL}${API_PREFIX}${endpoint}`,
    conAgencia({ headers: token ? { Authorization: `Bearer ${token}` } : {} }),
  );
  if (!respuesta.ok) {
    throw new Error(respuesta.status === 404 ? "El archivo ya no está disponible" : "No tienes acceso a este archivo");
  }
  return respuesta.blob();
}

export async function abrirArchivoProtegido(endpoint: string): Promise<void> {
  const ventana = window.open("", "_blank");
  try {
    const url = URL.createObjectURL(await obtenerArchivoProtegido(endpoint));
    if (ventana) ventana.location.href = url;
    else window.location.assign(url);
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (e) {
    ventana?.close();
    throw e;
  }
}

// ─── Reseñas ───────────────────────────────────────────────────────────────
export interface ResenaDestacada {
  id: number;
  name: string;
  location: string;
  quote: string;
  rating: number;
  trip: string;
  avatar: string;
  fecha?: string;
  editada?: boolean;
  /** Respuesta pública de la agencia. */
  respuesta?: string | null;
  fecha_respuesta?: string | null;
  /** Reseña de demostración: se muestra con la etiqueta "Ejemplo". */
  ejemplo?: boolean;
}

export interface ResenasDestacadasResponse {
  promedio: number;
  total: number;
  resenas: ResenaDestacada[];
}

// Top 6 reseñas (4-5★), cacheadas en backend — usado en el home.
export async function apiGetResenasDestacadas(): Promise<ResenasDestacadasResponse> {
  return apiFetch<ResenasDestacadasResponse>("/resenas/destacadas");
}

export interface ResenasListResponse {
  /** Total con el filtro aplicado (para paginar). */
  total: number;
  promedio: number;
  /** Total sin filtro (para el encabezado). */
  total_global?: number;
  /** Cuántas reseñas hay de cada calificación: {"5": 12, "4": 3, ...}. */
  distribucion?: Record<string, number>;
  resenas: ResenaDestacada[];
}

// Listado paginado de las reseñas — usado en la página /testimonios.
// calificacion: solo las de esas estrellas (1-5).
export async function apiGetResenas(
  skip = 0,
  limit = 12,
  calificacion?: number,
): Promise<ResenasListResponse> {
  const filtro = calificacion ? `&calificacion=${calificacion}` : "";
  return apiFetch<ResenasListResponse>(`/resenas?skip=${skip}&limit=${limit}${filtro}`);
}

export interface ResenaCreateInput {
  id_reserva: number;
  calificacion: number;
  comentario: string;
  foto_url?: string;
}

export interface ResenaCreateResponse {
  id_resena: number;
  id_reserva: number;
  id_hotel: number;
  calificacion: number;
  comentario: string;
  foto_url?: string | null;
  fecha_creacion: string;
  nombre_cliente?: string | null;
}

// Requiere sesión iniciada (Authorization: Bearer). El backend valida que la
// reserva sea del cliente autenticado y que no tenga ya una reseña.
export async function apiCrearResena(
  data: ResenaCreateInput,
): Promise<ResenaCreateResponse> {
  return apiFetch<ResenaCreateResponse>("/resenas", {
    method: "POST",
    body: data,
  });
}
