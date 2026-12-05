// Ayudas de los E2E del SaaS (multi-agencia, alta, planes, consola).
//
// Todo va contra el stack real: backend + base de datos + correo falso
// (Mailpit o el sustituto que lo imite en :8025). Cada prueba crea su propia
// agencia con un subdominio único, así las pruebas no chocan entre sí.
import { expect } from '@playwright/test';
import { API_URL, MAILPIT_URL, PASSWORD_E2E, sesionAdmin } from './api.js';

export { sesionAdmin };

// Superadmin de la plataforma. No hay endpoint para crearlo: se crea una vez
// con backend/scripts/crear_superadmin.py (ver e2e/README.md) y sus datos
// llegan por variables de entorno.
export const SUPERADMIN = {
  correo: process.env.E2E_SUPERADMIN_EMAIL ?? 'qa-superadmin@e2e.alektours.com',
  password: process.env.E2E_SUPERADMIN_PASSWORD ?? 'SuperQa2026!',
};

/** Subdominio único y válido (^[a-z0-9](-?[a-z0-9]){2,29}$). */
export function slugUnico(prefijo = 'qa') {
  return `${prefijo}${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`.slice(0, 30);
}

export function cabeceras(token, slug) {
  const h = {};
  if (token) h.Authorization = `Bearer ${token}`;
  if (slug) h['X-Agencia'] = slug;
  return h;
}

async function json(respuesta, ruta) {
  expect(respuesta.ok(), `${ruta} respondió ${respuesta.status()}: ${await respuesta.text()}`).toBeTruthy();
  return respuesta.json();
}

export async function apiGet(request, ruta, { token, slug } = {}) {
  return json(await request.get(`${API_URL}${ruta}`, { headers: cabeceras(token, slug) }), ruta);
}

export async function apiPost(request, ruta, datos, { token, slug } = {}) {
  return json(await request.post(`${API_URL}${ruta}`, { data: datos ?? {}, headers: cabeceras(token, slug) }), ruta);
}

export async function versionesLegales(request) {
  return apiGet(request, '/api/registro-agencia/legal');
}

/** Alta pública de una agencia por API (sin verificar). */
export async function registrarAgencia(request, { slug = slugUnico(), nombre, planInteres = 'inicial' } = {}) {
  const legal = await versionesLegales(request);
  const correo = `admin-${slug}@e2e.alektours.com`;
  const nombreAgencia = nombre ?? `Viajes QA ${slug}`;
  await apiPost(request, '/api/registro-agencia', {
    nombre_agencia: nombreAgencia,
    slug,
    nombre_admin: 'Ana Prueba',
    correo,
    password: PASSWORD_E2E,
    telefono: '3001234567',
    pais: 'Colombia',
    ciudad: 'Cali',
    plan_interes: planInteres,
    acepta_terminos: true,
    acepta_tratamiento_datos: true,
    terminos_version: legal.terminos_version,
    tratamiento_datos_version: legal.tratamiento_datos_version,
    sitio_web: '',
  });
  return { slug, correo, password: PASSWORD_E2E, nombre: nombreAgencia };
}

/** Espera el correo de verificación de `correo` y devuelve {texto, codigo, enlace}. */
export async function correoDeVerificacion(request, correo) {
  let mensaje = null;
  await expect
    .poll(
      async () => {
        const r = await request.get(`${MAILPIT_URL}/api/v1/search`, { params: { query: `to:${correo}` } });
        const { messages = [] } = await r.json();
        if (!messages.length) return null;
        mensaje = await (await request.get(`${MAILPIT_URL}/api/v1/message/${messages[messages.length - 1].ID}`)).json();
        return mensaje?.Text ? true : null;
      },
      { message: `No llegó el correo de verificación de ${correo}`, timeout: 15_000 },
    )
    .toBe(true);
  const texto = mensaje.Text;
  return {
    asunto: mensaje.Subject,
    texto,
    codigo: /\b(\d{6})\b/.exec(texto)?.[1] ?? null,
    enlace: /(https?:\/\/\S+\/verify\?\S+)/.exec(texto)?.[1] ?? null,
  };
}

/** Verifica el correo del admin con el código (arranca la prueba de 14 días). */
export async function verificarAgencia(request, agencia) {
  const { codigo } = await correoDeVerificacion(request, agencia.correo);
  return apiPost(
    request,
    '/auth/verify-email-code',
    { correo_electronico: agencia.correo, codigo },
    { slug: agencia.slug },
  );
}

/** Agencia nueva, verificada, con la sesión de su admin. */
export async function crearAgenciaVerificada(request, opciones = {}) {
  const agencia = await registrarAgencia(request, opciones);
  await verificarAgencia(request, agencia);
  const sesion = await loginAgencia(request, agencia);
  return { ...agencia, sesion, token: sesion.access_token };
}

export async function loginAgencia(request, { correo, password, slug }) {
  return apiPost(request, '/auth/login', { username: correo, password }, { slug });
}

export async function sesionSuperadmin(request) {
  return apiPost(request, '/auth/login', { username: SUPERADMIN.correo, password: SUPERADMIN.password });
}

export async function idDeAgencia(request, tokenSuper, slug) {
  const lista = await apiGet(request, `/api/plataforma/agencias?q=${encodeURIComponent(slug)}`, { token: tokenSuper });
  const ag = lista.find((a) => a.slug === slug);
  expect(ag, `la consola no lista la agencia ${slug}`).toBeTruthy();
  return ag.id_agencia ?? ag.id;
}

/**
 * Deja la pestaña con la sesión dada y hablando con la agencia `slug`
 * (igual que entrar por /admin?agencia=slug y hacer login). Sin slug,
 * la pestaña habla con la agencia 1 (Alik Tours).
 */
export async function abrirPanel(page, sesion, slug, modulo) {
  await page.goto(slug ? `/?agencia=${slug}` : '/?agencia=');
  await page.evaluate((s) => {
    localStorage.setItem('token', s.access_token);
    localStorage.setItem(
      'usuario',
      JSON.stringify({ username: s.username, user_id: s.user_id, id_cliente: s.id_cliente, roles: s.roles, verificado: true, activo: true }),
    );
  }, sesion);
  const params = new URLSearchParams();
  if (slug) params.set('agencia', slug);
  if (modulo) params.set('modulo', modulo);
  const qs = params.toString();
  await page.goto(`/admin${qs ? `?${qs}` : ''}`);
}

export const CAPTURAS = process.env.E2E_CAPTURAS ?? '/tmp/qa-saas';

export async function captura(page, nombre, opciones = {}) {
  await page.screenshot({ path: `${CAPTURAS}/${nombre}.jpg`, type: 'jpeg', quality: 70, ...opciones });
}
