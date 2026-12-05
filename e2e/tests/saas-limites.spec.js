// SaaS · límites del plan (docs/SAAS-PRODUCTO.md §1.4, docs/API-SAAS.md §0 y §2.2).
//
// Dada una agencia en prueba (5 páginas, 10 productos), cuando intenta crear
// uno más, entonces la API responde 403 limite_plan y el panel muestra el
// aviso con "Mejorar plan", que lleva a Mi plan. Nada se borra.
import { test, expect } from './fixtures.js';
import { API_URL, unico } from './support/api.js';
import { abrirPanel, apiPost, captura, crearAgenciaVerificada, cabeceras, apiGet, sesionSuperadmin } from './support/saas.js';

test('superar el límite de páginas muestra "Mejorar plan"', async ({ page, request }) => {
  const ag = await crearAgenciaVerificada(request);
  const { uso } = await apiGet(request, '/api/mi-suscripcion', { token: ag.token, slug: ag.slug });
  expect(uso.max_paginas.limite).toBe(5);
  for (let i = uso.max_paginas.uso; i < uso.max_paginas.limite; i += 1) {
    await apiPost(request, '/api/admin/paginas', { titulo: `Relleno ${i}`, plantilla: 'en_blanco', estado: 'borrador' }, { token: ag.token, slug: ag.slug });
  }

  await abrirPanel(page, ag.sesion, ag.slug, 'sitio');
  await page.getByRole('tab', { name: 'Páginas' }).click();
  await page.getByRole('button', { name: 'Nueva página' }).click();
  const modal = page.getByRole('dialog', { name: 'Nueva página' });
  await modal.getByLabel('Título').fill('Una de más');
  const respuesta = page.waitForResponse((r) => r.url().endsWith('/api/admin/paginas') && r.request().method() === 'POST');
  await modal.getByRole('button', { name: 'Crear y editar' }).click();
  const r = await respuesta;
  expect(r.status()).toBe(403);
  expect(await r.json()).toMatchObject({ codigo: 'limite_plan', clave: 'max_paginas', limite: 5, uso: 5, plan: 'prueba' });

  const aviso = page.getByRole('dialog', { name: 'Llegaste al límite de tu plan' });
  await expect(aviso).toBeVisible();
  await expect(aviso).toContainText('5');
  await captura(page, '09-aviso-limite-plan');
  await aviso.getByRole('button', { name: 'Mejorar plan' }).click();
  await expect(page).toHaveURL(/modulo=suscripcion/);
  await expect(page.getByRole('heading', { name: /Mi plan/ }).first()).toBeVisible();
});

test('superar el límite de productos responde 403 limite_plan', async ({ request }) => {
  const ag = await crearAgenciaVerificada(request);
  const opciones = { token: ag.token, slug: ag.slug };
  for (let i = 0; i < 10; i += 1) {
    await apiPost(request, '/api/paquetes', { nombre_paquete: unico('Paquete límite'), duracion_dias: 2, noches: 1, precio_base: 500000 }, opciones);
  }
  const once = await request.post(`${API_URL}/api/paquetes`, {
    headers: cabeceras(ag.token, ag.slug),
    data: { nombre_paquete: unico('Paquete once'), duracion_dias: 2, noches: 1, precio_base: 500000 },
  });
  expect(once.status()).toBe(403);
  const cuerpo = await once.json();
  expect(cuerpo).toMatchObject({ codigo: 'limite_plan', clave: 'max_productos', limite: 10, uso: 10 });
  expect(cuerpo.detail).toMatch(/Mejora tu plan/);
  // Lo que ya existía sigue ahí.
  expect(await apiGet(request, '/api/paquetes', opciones)).toHaveLength(10);
});

// Agencia en plan Inicial (sin vuelos ni comunidad): pago manual aprobado por API.
async function agenciaInicial(request) {
  const ag = await crearAgenciaVerificada(request);
  const reporte = await request.post(`${API_URL}/api/mi-suscripcion/pagos-manuales`, {
    headers: cabeceras(ag.token, ag.slug),
    multipart: { plan: 'inicial', ciclo: 'mensual', metodo: 'nequi', referencia: `QA-${Date.now()}` },
  });
  expect(reporte.status(), await reporte.text()).toBe(201);
  const pago = await reporte.json();
  const superadmin = await sesionSuperadmin(request);
  await apiPost(request, `/api/plataforma/pagos-suscripcion/${pago.id}/aprobar`, { motivo: 'QA' }, { token: superadmin.access_token });
  return ag;
}

test('el visitante del sitio de una agencia Inicial no ve avisos de "Mejorar plan"', async ({ page, request }) => {
  const ag = await agenciaInicial(request);
  const funciones = await apiGet(request, '/api/agencia/funciones', { slug: ag.slug });
  expect(funciones.funciones.modulo_vuelos).toBe(false);
  for (const ruta of ['/', '/vuelos', '/comunidad']) {
    await page.goto(`${ruta}?agencia=${ag.slug}`);
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByText('Mejorar plan')).toHaveCount(0);
  }
});

test('el sitio público de una agencia Inicial no ofrece Vuelos, Comunidad ni Corporativo', async ({ page, request }) => {
  // Hallazgo QA: el menú, el pie y el buscador del inicio no leían
  // /api/agencia/funciones y la página de vuelos le hablaba al viajero del plan.
  const ag = await agenciaInicial(request);
  await page.goto(`/?agencia=${ag.slug}`);
  await expect(page.getByRole('link', { name: 'Paquetes' }).first()).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('link', { name: 'Vuelos' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Comunidad/ })).toHaveCount(0);
  await expect(page.locator('a[href="/corporate"]')).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Vuelos' })).toHaveCount(0);
  for (const ruta of ['/vuelos', '/comunidad', '/corporate']) {
    await page.goto(`${ruta}?agencia=${ag.slug}`);
    await expect(page.getByRole('heading', { name: 'Esta sección no está disponible' })).toBeVisible();
    await expect(page.getByText(/Tu plan .* no incluye/)).toHaveCount(0);
  }
  await captura(page, '17-publico-plan-inicial-seccion-no-disponible');
});
