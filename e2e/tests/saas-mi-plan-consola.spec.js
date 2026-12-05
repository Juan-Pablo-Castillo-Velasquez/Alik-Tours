// SaaS · Mi plan (pago manual) y consola del superadmin
// (docs/SAAS-PRODUCTO.md §2.4, §4; docs/API-SAAS.md §5 y §6).
//
// Requiere un superadmin creado con backend/scripts/crear_superadmin.py y sus
// datos en E2E_SUPERADMIN_EMAIL / E2E_SUPERADMIN_PASSWORD (ver support/saas.js).
import { test, expect } from './fixtures.js';
import { API_URL } from './support/api.js';
import {
  abrirPanel,
  apiGet,
  captura,
  cabeceras,
  crearAgenciaVerificada,
  idDeAgencia,
  sesionSuperadmin,
} from './support/saas.js';

test.describe.configure({ mode: 'serial' });

test('pago manual: la agencia lo reporta, el superadmin lo aprueba; suspender y reactivar', async ({ page, browser, request }) => {
  test.setTimeout(120_000);
  const ag = await crearAgenciaVerificada(request);
  const deAgencia = { token: ag.token, slug: ag.slug };
  const referencia = `QA-${Date.now()}`;

  // --- La agencia reporta el pago en Mi plan ---
  await abrirPanel(page, ag.sesion, ag.slug, 'suscripcion');
  await expect(page.getByRole('heading', { name: 'Mi plan' }).first()).toBeVisible();
  await page.getByRole('radio', { name: /Inicial/ }).check();
  await page.getByRole('button', { name: 'Pagar por transferencia o Nequi' }).click();
  const form = page.getByRole('form', { name: 'Pagar por transferencia o Nequi' });
  await expect(form.getByText(/Valor a pagar/)).toContainText('129.000');
  await form.getByLabel('Referencia del pago').fill(referencia);
  await form.getByRole('button', { name: 'Reportar pago' }).click();
  await expect.poll(async () => (await apiGet(request, '/api/mi-suscripcion', deAgencia)).pago_pendiente?.referencia).toBe(referencia);
  await expect(page.getByText(referencia).first()).toBeVisible();
  await captura(page, '10-mi-plan-pago-reportado', { fullPage: true });

  // --- El superadmin lo ve en la consola y lo aprueba ---
  const superadmin = await sesionSuperadmin(request);
  const idAgencia = await idDeAgencia(request, superadmin.access_token, ag.slug);
  const consola = await (await browser.newContext({ locale: 'es-CO' })).newPage();
  await consola.addInitScript(() => {
    localStorage.setItem('cookie_consent_ack', '1');
    sessionStorage.setItem('alectours_welcome_splash_visto', '1');
  });
  await abrirPanel(consola, superadmin, null, 'plataforma');
  await expect(consola.getByRole('heading', { name: 'Consola de la plataforma' })).toBeVisible();
  await consola.getByRole('tab', { name: 'Pagos manuales' }).click();
  const fila = consola.getByRole('listitem').filter({ hasText: referencia });
  await expect(fila).toContainText(ag.nombre);
  await captura(consola, '11-consola-pagos-manuales');
  await fila.getByRole('button', { name: 'Aprobar' }).click();
  await consola.getByRole('alertdialog').getByRole('button', { name: 'Aprobar' }).click();
  await expect(consola.getByText('Pago aprobado: la suscripción quedó activa')).toBeVisible();
  await expect(fila).toHaveCount(0);

  await expect.poll(async () => (await apiGet(request, '/api/mi-suscripcion', deAgencia)).estado).toBe('activa');
  let sus = await apiGet(request, '/api/mi-suscripcion', deAgencia);
  expect(sus.plan.clave).toBe('inicial');
  expect(sus.pago_pendiente).toBeNull();

  // --- Suspender con motivo: el panel de la agencia queda bloqueado salvo Mi plan ---
  await consola.getByRole('tab', { name: 'Agencias' }).click();
  await consola.getByLabel('Buscar', { exact: true }).fill(ag.slug);
  await consola.getByLabel('Buscar', { exact: true }).press('Enter');
  await consola.getByRole('button', { name: new RegExp(ag.nombre) }).first().click();
  await expect(consola.getByRole('heading', { name: ag.nombre })).toBeVisible();
  await consola.getByRole('button', { name: 'Suspender' }).click();
  const dlgSuspender = consola.getByRole('alertdialog');
  // Sin motivo no deja confirmar.
  await expect(dlgSuspender.getByRole('button', { name: 'Suspender' })).toBeDisabled();
  await dlgSuspender.getByLabel(/Motivo/).fill('Prueba QA: suspensión con motivo');
  await dlgSuspender.getByRole('button', { name: 'Suspender' }).click();
  // El texto del motivo también está en el campo del diálogo: primero se
  // espera a que el diálogo se cierre (la API respondió), sin carrera.
  await expect(dlgSuspender).toHaveCount(0);
  await expect(consola.getByText('Prueba QA: suspensión con motivo').first()).toBeVisible();

  await expect.poll(async () => (await apiGet(request, '/api/mi-suscripcion', deAgencia)).estado).toBe('suspendida');
  const bloqueada = await request.get(`${API_URL}/api/reservas`, { headers: cabeceras(ag.token, ag.slug) });
  expect(bloqueada.status()).toBe(403);
  expect((await bloqueada.json()).codigo).toBe('agencia_suspendida');

  // Su sitio público: "Sitio temporalmente no disponible", con SU nombre (no Alik Tours).
  const visitante = await (await browser.newContext({ locale: 'es-CO' })).newPage();
  await visitante.goto(`/?agencia=${ag.slug}`);
  await expect(visitante.getByRole('heading', { name: 'Sitio temporalmente no disponible' })).toBeVisible();
  await expect(visitante.getByText(ag.nombre)).toBeVisible();
  await expect(visitante.locator('body')).not.toContainText('224224');
  await captura(visitante, '12b-sitio-suspendido');
  await visitante.close();

  await abrirPanel(page, ag.sesion, ag.slug, 'hoteles');
  await expect(page.getByRole('heading', { name: /suspendid/i }).first()).toBeVisible();
  await captura(page, '12-panel-suspendido');
  await page.goto(`/admin?agencia=${ag.slug}&modulo=suscripcion`);
  await expect(page.getByRole('heading', { name: 'Mi plan' }).first()).toBeVisible();

  // --- Reactivar ---
  await consola.getByRole('button', { name: 'Reactivar' }).click();
  const dlgReactivar = consola.getByRole('alertdialog');
  await dlgReactivar.getByLabel(/Motivo/).fill('Prueba QA: reactivación');
  await dlgReactivar.getByRole('button', { name: 'Reactivar' }).click();
  await expect.poll(async () => (await apiGet(request, '/api/mi-suscripcion', deAgencia)).estado).toBe('activa');
  const libre = await request.get(`${API_URL}/api/reservas`, { headers: cabeceras(ag.token, ag.slug) });
  expect(libre.status()).toBe(200);

  // Todo quedó en la auditoría.
  const { items } = await apiGet(request, `/api/plataforma/auditoria?id_agencia=${idAgencia}&limit=50`, { token: superadmin.access_token });
  const acciones = items.map((i) => i.accion);
  expect(acciones).toEqual(expect.arrayContaining(['pago_manual.reportar', 'pago_manual.aprobar', 'agencia.suspender', 'agencia.reactivar']));
  expect(items.find((i) => i.accion === 'agencia.suspender').motivo).toBe('Prueba QA: suspensión con motivo');
});

test('consola: métricas, entrar como soporte en solo lectura y auditoría', async ({ page, request }) => {
  test.setTimeout(90_000);
  const ag = await crearAgenciaVerificada(request);
  const superadmin = await sesionSuperadmin(request);
  const idAgencia = await idDeAgencia(request, superadmin.access_token, ag.slug);

  const metricas = await apiGet(request, '/api/plataforma/metricas', { token: superadmin.access_token });
  expect(metricas.agencias_por_estado.prueba).toBeGreaterThan(0);

  await abrirPanel(page, superadmin, null, 'plataforma');
  await expect(page.getByRole('heading', { name: 'Agencias por estado' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Pruebas por vencer' })).toBeVisible();
  await captura(page, '13-consola-metricas', { fullPage: true });

  // Un admin de agencia no puede usar la consola.
  const ajeno = await request.get(`${API_URL}/api/plataforma/metricas`, { headers: cabeceras(ag.token, ag.slug) });
  expect(ajeno.status()).toBe(403);

  // Entrar como soporte desde la consola.
  await page.getByRole('tab', { name: 'Agencias' }).click();
  await page.getByLabel('Buscar', { exact: true }).fill(ag.slug);
  await page.getByLabel('Buscar', { exact: true }).press('Enter');
  await page.getByRole('button', { name: new RegExp(ag.nombre) }).first().click();
  await page.getByRole('button', { name: 'Entrar como soporte' }).click();
  const dlg = page.getByRole('alertdialog');
  await dlg.getByLabel(/Motivo/).fill('Prueba QA: revisar configuración');
  await dlg.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(new RegExp(`agencia=${ag.slug}`));
  const banner = page.getByRole('status').filter({ hasText: 'Modo soporte' });
  await expect(banner).toContainText('solo lectura');
  await expect(page.getByText(ag.nombre).first()).toBeVisible();
  await captura(page, '14-modo-soporte');

  // Una escritura desde el panel en modo soporte: 403 soporte_solo_lectura.
  await page.getByRole('button', { name: 'Sitio web', exact: true }).click();
  await page.getByRole('tab', { name: 'Páginas' }).click();
  await page.getByRole('button', { name: 'Nueva página' }).click();
  const modal = page.getByRole('dialog', { name: 'Nueva página' });
  await modal.getByLabel('Título').fill('Escrita por soporte');
  const respuesta = page.waitForResponse((r) => r.url().endsWith('/api/admin/paginas') && r.request().method() === 'POST');
  await modal.getByRole('button', { name: 'Crear y editar' }).click();
  const r = await respuesta;
  expect(r.status()).toBe(403);
  expect((await r.json()).codigo).toBe('soporte_solo_lectura');
  await expect(modal.getByText(/Modo soporte en solo lectura/)).toBeVisible();
  await captura(page, '15-soporte-escritura-403');
  await modal.getByRole('button', { name: 'Cancelar' }).click();

  // Queda en la auditoría y la agencia ve el acceso.
  const { items } = await apiGet(request, `/api/plataforma/auditoria?id_agencia=${idAgencia}&accion=soporte.iniciar`, { token: superadmin.access_token });
  expect(items.length).toBeGreaterThan(0);
  expect(items[0].motivo).toBe('Prueba QA: revisar configuración');
  const accesos = await apiGet(request, '/api/mi-suscripcion/accesos-soporte', { token: ag.token, slug: ag.slug });
  expect(accesos[0]).toMatchObject({ solo_lectura: true, motivo: 'Prueba QA: revisar configuración' });

  // Habilitar escritura pide un segundo motivo y el banner lo refleja.
  await banner.getByRole('button', { name: 'Habilitar escritura' }).click();
  const dlgEscritura = page.getByRole('alertdialog', { name: /Habilitar escritura/ });
  await dlgEscritura.getByLabel(/Motivo para escribir/).fill('Prueba QA: corregir una página');
  const escritura = page.waitForResponse((r) => /\/api\/plataforma\/soporte\/\d+\/escritura$/.test(r.url()));
  await dlgEscritura.getByRole('button', { name: 'Habilitar escritura' }).click();
  expect((await escritura).status()).toBe(200);
  await expect(banner).toContainText('escritura habilitada');
  const accesosEscritura = await apiGet(request, '/api/mi-suscripcion/accesos-soporte', { token: ag.token, slug: ag.slug });
  expect(accesosEscritura[0].solo_lectura).toBe(false);

  // Salir del modo soporte vuelve a la consola.
  await banner.getByRole('button', { name: 'Salir del modo soporte' }).click();
  await expect(page.getByRole('heading', { name: 'Consola de la plataforma' })).toBeVisible();
});
