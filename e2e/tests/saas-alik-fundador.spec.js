// SaaS · Alik Tours (agencia 1, plan fundador) sigue funcionando igual:
// sin límites, sin banner de prueba, sin "Mi plan" ni "Primeros pasos", y su
// sitio conserva su RNT y sus fundadores sin la marca de la plataforma.
import { test, expect } from './fixtures.js';
import { API_URL, sesionAdmin, unico } from './support/api.js';
import { abrirPanel, apiGet, apiPost, captura, cabeceras } from './support/saas.js';

test('el panel de Alik Tours no muestra prueba ni límites', async ({ page, request }) => {
  const alik = await sesionAdmin(request);
  const sus = await apiGet(request, '/api/mi-suscripcion', { token: alik.access_token });
  expect(sus).toMatchObject({ es_fundador: true, estado: 'activa', aviso: null });
  expect(sus.plan.clave).toBe('fundador');

  await abrirPanel(page, alik, null);
  const menu = page.getByRole('navigation').first();
  await expect(menu.getByRole('button', { name: 'Dashboard' })).toBeVisible();
  await expect(menu.getByRole('button', { name: 'Telemetría IoT' })).toBeVisible();
  await expect(menu.getByRole('button', { name: 'Mi plan' })).toHaveCount(0);
  await expect(menu.getByRole('button', { name: 'Primeros pasos' })).toHaveCount(0);
  await expect(menu.getByRole('button', { name: 'Consola de la plataforma' })).toHaveCount(0);
  await expect(page.getByText(/días de prueba/)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Primeros pasos' })).toHaveCount(0);
  await captura(page, '16-alik-panel-sin-prueba');
});

test('Alik Tours no tiene límite de páginas (crea más de 5 y las borra)', async ({ request }) => {
  const alik = await sesionAdmin(request);
  const opciones = { token: alik.access_token };
  const antes = (await apiGet(request, '/api/admin/paginas', opciones)).length;
  const creadas = [];
  try {
    for (let i = antes; i < 6; i += 1) {
      creadas.push(await apiPost(request, '/api/admin/paginas', { titulo: unico('QA fundador'), plantilla: 'en_blanco', estado: 'borrador' }, opciones));
    }
    expect((await apiGet(request, '/api/admin/paginas', opciones)).length).toBeGreaterThanOrEqual(6);
  } finally {
    for (const p of creadas) {
      await request.delete(`${API_URL}/api/admin/paginas/${p.id}`, { headers: cabeceras(alik.access_token) });
      await request.delete(`${API_URL}/api/admin/paginas/${p.id}/definitivo`, { headers: cabeceras(alik.access_token) });
    }
  }
  expect((await apiGet(request, '/api/admin/paginas', opciones)).length).toBe(antes);
});

test('el sitio público de Alik Tours conserva su identidad, sin marca de plataforma ni franja de prueba', async ({ page }) => {
  await page.goto('/?agencia=');
  await page.waitForLoadState('networkidle');
  await expect(page.getByText('Registro Nacional de Turismo 224224')).toBeVisible();
  const pie = page.locator('footer');
  await expect(pie).toContainText('Alik Tours');
  await expect(pie).toContainText(/fundada por/i);
  await expect(pie.getByText('Sitio en periodo de prueba')).toHaveCount(0);
  await expect(pie.getByRole('link', { name: 'AlikTours' })).toHaveCount(0);
});
