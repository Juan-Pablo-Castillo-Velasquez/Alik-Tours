// SaaS · venta y alta de una agencia (docs/SAAS-PRODUCTO.md §3).
//
// Dado un visitante en /para-agencias, cuando se registra paso a paso y abre
// el correo de verificación, entonces su prueba de 14 días arranca y su admin
// entra al panel con el asistente de primeros pasos y el banner de prueba.
import { test, expect } from './fixtures.js';
import { API_URL } from './support/api.js';
import { captura, correoDeVerificacion, loginAgencia, apiGet, abrirPanel, slugUnico } from './support/saas.js';

test('la página de venta muestra los planes que trae /api/planes', async ({ page, request }) => {
  const { planes } = await (await request.get(`${API_URL}/api/planes`)).json();
  expect(planes.length).toBeGreaterThan(0);

  const respuestaPlanes = page.waitForResponse((r) => r.url().includes('/api/planes') && r.status() === 200);
  await page.goto('/para-agencias');
  await respuestaPlanes;

  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const seccion = page.locator('#planes');
  for (const plan of planes) {
    await expect(seccion.getByText(plan.nombre, { exact: true }).first()).toBeVisible();
  }
  // El precio mensual de cada plan, en pesos, tal como viene de la API.
  const textoPlanes = (await seccion.innerText()).replace(/\s/g, ' ');
  for (const plan of planes) {
    const digitos = plan.precio_mensual_cop.toLocaleString('es-CO').replace(/\s/g, ' ');
    expect(textoPlanes, `precio de ${plan.nombre}`).toContain(digitos);
  }
  await captura(page, '01-para-agencias-hero');
  await page.locator('#titulo-planes').scrollIntoViewIfNeeded();
  await captura(page, '01-para-agencias-planes');
});

test('registro por pasos, verificación de correo y primer ingreso al panel', async ({ page, request }) => {
  const slug = slugUnico('alta');
  const correo = `admin-${slug}@e2e.alektours.com`;
  const nombre = `Viajes Alta ${slug}`;

  await page.goto('/registro-agencia?plan=inicial');
  await expect(page.getByRole('heading', { name: /Paso 1 de 3/ })).toBeVisible();

  // Paso 1: agencia. Un subdominio ocupado (el de Alik Tours) se rechaza y sugiere otros.
  await page.getByLabel('Nombre comercial de la agencia').fill(nombre);
  const campoSlug = page.getByLabel('Subdominio');
  await campoSlug.fill('aliktours');
  await campoSlug.blur();
  await expect(page.getByText('Prueba con:')).toBeVisible();
  await captura(page, '02-registro-slug-ocupado');
  await campoSlug.fill(slug);
  await campoSlug.blur();
  await expect(page.getByText('Disponible', { exact: true })).toBeVisible();
  await page.getByLabel('Ciudad').fill('Cali');
  await page.getByRole('button', { name: 'Continuar' }).click();

  // Paso 2: administrador.
  await expect(page.getByRole('heading', { name: /Paso 2 de 3/ })).toBeVisible();
  await page.getByLabel('Nombre', { exact: true }).fill('Ana');
  await page.getByLabel('Apellido').fill('Prueba');
  await page.getByLabel('Correo').fill(correo);
  await page.getByLabel('Celular').fill('3001234567');
  await page.getByLabel('Contraseña', { exact: true }).fill('ClaveE2e123');
  await page.getByLabel('Repite la contraseña').fill('ClaveE2e123');
  await page.getByRole('button', { name: 'Continuar' }).click();

  // Paso 3: la aceptación es obligatoria (casillas sin marcar por defecto).
  await expect(page.getByRole('heading', { name: /Paso 3 de 3/ })).toBeVisible();
  const terminos = page.locator('#chk-acepta_terminos');
  const datos = page.locator('#chk-acepta_tratamiento_datos');
  await expect(terminos).not.toBeChecked();
  await expect(datos).not.toBeChecked();
  await page.getByRole('button', { name: 'Crear mi agencia' }).click();
  await expect(page.locator('#chk-acepta_terminos-error')).toBeVisible();
  await expect(page.getByRole('heading', { name: /Paso 3 de 3/ })).toBeVisible();
  await captura(page, '03-registro-aceptacion-obligatoria');
  await terminos.check();
  await datos.check();
  await page.getByRole('button', { name: 'Crear mi agencia' }).click();

  await expect(page.getByRole('heading', { name: 'Revisa tu correo' })).toBeVisible();
  await expect(page.getByText(new RegExp(`${slug}\\.`))).toBeVisible();

  // Sin verificar todavía no puede entrar.
  const antes = await request.post(`${API_URL}/auth/login`, {
    data: { username: correo, password: 'ClaveE2e123' },
    headers: { 'X-Agencia': slug },
  });
  expect(antes.status()).toBe(403);

  // El correo llega con enlace a /verify de SU agencia y un código de 6 dígitos.
  const mail = await correoDeVerificacion(request, correo);
  expect(mail.codigo).toMatch(/^\d{6}$/);
  expect(mail.enlace).toContain(`agencia=${slug}`);

  // Abrir el enlace verifica y arranca la prueba de 14 días.
  await page.goto(mail.enlace.replace(/^https?:\/\/[^/]+/, ''));
  await expect(page.getByRole('heading', { name: '¡Email verificado!' })).toBeVisible();

  const sesion = await loginAgencia(request, { correo, password: 'ClaveE2e123', slug });
  const sus = await apiGet(request, '/api/mi-suscripcion', { token: sesion.access_token, slug });
  expect(sus.estado).toBe('prueba');
  expect(sus.dias_restantes).toBe(14);
  expect(sus.plan.clave).toBe('prueba');
  const dias = (new Date(sus.prueba_fin + 'Z') - Date.now()) / 86_400_000;
  expect(dias).toBeGreaterThan(13.9);
  expect(dias).toBeLessThanOrEqual(14.01);

  // Entra al panel con ?agencia=slug: asistente de primeros pasos + banner de prueba.
  await abrirPanel(page, sesion, slug);
  await expect(page.getByText(/Te quedan 14 días de prueba/).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: /primeros pasos|Bienvenid/i }).first()).toBeVisible();
  await captura(page, '04-panel-asistente-y-banner-prueba');
});
