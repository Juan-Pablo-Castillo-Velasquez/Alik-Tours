// SaaS · constructor de páginas de una agencia nueva (editor visual).
//
// Dado el admin de una agencia en prueba, cuando crea una página desde una
// plantilla, la edita en el editor visual (agrega un bloque, cambia su diseño,
// reordena) y la publica, entonces se ve en /p/<slug>. El borrador no cambia
// lo publicado hasta volver a publicar. Ocultarla la saca del menú, la
// papelera la deja en 404 y restaurarla la recupera.
import { test, expect } from './fixtures.js';
import { API_URL } from './support/api.js';
import { abrirPanel, apiGet, captura, crearAgenciaVerificada, cabeceras } from './support/saas.js';

test.describe.configure({ mode: 'serial' });

test('crear desde plantilla, editar en el editor visual, publicar, ocultar, papelera y restaurar', async ({ page, request }) => {
  test.setTimeout(90_000);
  const ag = await crearAgenciaVerificada(request);
  const slugPagina = `promo-${Date.now().toString(36)}`;
  const titulo = 'Promo de temporada QA';
  const publica = () => request.get(`${API_URL}/api/paginas/${slugPagina}`, { headers: cabeceras(null, ag.slug) });

  await abrirPanel(page, ag.sesion, ag.slug, 'sitio');
  await page.getByRole('tab', { name: 'Páginas' }).click();
  await page.getByRole('button', { name: 'Nueva página' }).click();
  const modal = page.getByRole('dialog', { name: 'Nueva página' });
  await modal.getByRole('radio', { name: /Promoción/ }).click();
  await modal.getByLabel('Título').fill(titulo);
  await modal.getByLabel('Dirección (opcional)').fill(slugPagina);
  await modal.getByRole('button', { name: 'Crear y editar' }).click();

  // Editor visual abierto con las secciones de la plantilla.
  const capas = page.getByRole('list', { name: 'Secciones de la página' });
  await expect(capas).toBeVisible();
  const antes = await capas.getByRole('listitem').count();
  expect(antes).toBeGreaterThanOrEqual(3);

  // Agregar un bloque "Preguntas frecuentes" al final.
  await page.getByRole('button', { name: 'Agregar sección' }).click();
  // «Agregar sección» abre la pestaña Agregar del panel (catálogo de componentes).
  const galeria = page.getByTestId('panel-agregar');
  await galeria.getByLabel('Buscar bloque').fill('Preguntas');
  await galeria.getByRole('button', { name: /Preguntas frecuentes/ }).first().click();

  // El bloque nuevo queda seleccionado en el panel: se llena su contenido.
  const panel = page.getByRole('complementary', { name: 'Panel de edición' });
  await expect(panel.getByRole('heading', { name: 'Preguntas frecuentes' })).toBeVisible();
  await panel.getByLabel('Título', { exact: true }).fill('Dudas QA');
  await panel.getByRole('button', { name: 'Agregar pregunta' }).click();
  await panel.getByRole('textbox', { name: 'Pregunta', exact: true }).fill('¿Incluye traslados?');
  await panel.getByRole('textbox', { name: 'Respuesta', exact: true }).fill('Sí, ida y regreso al aeropuerto.');

  // Cambiar su diseño.
  await panel.getByRole('tab', { name: 'Diseño' }).click();
  const fondoOscuro = panel.getByRole('radiogroup', { name: 'Fondo' }).getByRole('radio', { name: 'Oscuro' });
  await fondoOscuro.click();
  await expect(fondoOscuro).toBeChecked();
  await panel.getByRole('radiogroup', { name: 'Alineación' }).getByRole('radio', { name: 'Centro' }).click();

  // Reordenar: en la lista de secciones, subir el bloque nuevo una posición.
  await panel.getByRole('button', { name: 'Todas las secciones' }).click();
  await expect(capas.getByRole('listitem')).toHaveCount(antes + 1);
  await capas.getByRole('button', { name: /^Subir «/ }).last().click();
  await expect(page.getByRole('status').filter({ hasText: /guardado/i }).first()).toBeVisible();
  await captura(page, '06-editor-visual');

  // Antes de publicar, el público no la ve.
  expect((await publica()).status()).toBe(404);
  await page.getByRole('button', { name: 'Publicar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Publicada', exact: true })).toBeVisible();

  const publicada = await (await publica()).json();
  const tiposPublicados = publicada.secciones.map((s) => s.tipo);
  expect(tiposPublicados).toHaveLength(antes + 1);
  expect(tiposPublicados.indexOf('preguntas')).toBe(antes - 1);
  const faq = publicada.secciones.find((s) => s.tipo === 'preguntas');
  expect(JSON.stringify(faq)).toContain('Dudas QA');
  expect(JSON.stringify(faq), 'el diseño elegido se publica').toContain('oscuro');

  // El sitio público de la agencia la muestra en /p/<slug>.
  const visitante = await page.context().newPage();
  await visitante.goto(`/p/${slugPagina}?agencia=${ag.slug}`);
  await expect(visitante.getByRole('heading', { level: 1 }).first()).toBeVisible();
  await expect(visitante.getByRole('heading', { name: 'Dudas QA' })).toBeVisible();
  await expect(visitante.getByText('¿Incluye traslados?')).toBeVisible();
  await captura(visitante, '07-pagina-publicada');

  // Un cambio en el borrador (borrar el bloque nuevo) no toca lo publicado.
  await capas.getByRole('button', { name: /^Eliminar «/ }).nth(antes - 1).click();
  // El diálogo tiene nombre accesible (hallazgo QA).
  await page.getByRole('alertdialog', { name: 'Eliminar sección' }).getByRole('button', { name: 'Eliminar', exact: true }).click();
  await expect(capas.getByRole('listitem')).toHaveCount(antes);
  await expect(page.getByRole('button', { name: 'Publicar', exact: true })).toBeVisible();
  const sigue = await (await publica()).json();
  expect(sigue.secciones.map((s) => s.tipo)).toEqual(tiposPublicados);

  // Volver a la lista: ponerla en el menú (vía API, no es lo que se prueba), ocultarla.
  const [{ id }] = (await apiGet(request, '/api/admin/paginas', { token: ag.token, slug: ag.slug })).filter((p) => p.slug === slugPagina);
  const conMenu = await request.put(`${API_URL}/api/admin/paginas/${id}`, {
    headers: cabeceras(ag.token, ag.slug),
    data: { en_menu: true },
  });
  expect(conMenu.ok(), await conMenu.text()).toBeTruthy();
  const menu = async () => (await apiGet(request, '/api/paginas/menu', { slug: ag.slug })).map((e) => e.slug ?? e.url);
  expect((await menu()).join(' ')).toContain(slugPagina);

  await page.reload();
  await page.getByRole('tab', { name: 'Páginas' }).click();
  await page.getByRole('button', { name: `Ocultar «${titulo}»` }).click();
  await expect(page.getByRole('button', { name: `Publicar «${titulo}»` })).toBeVisible();
  expect((await menu()).join(' ')).not.toContain(slugPagina);

  // Papelera → 404 público.
  await page.getByRole('button', { name: `Mover «${titulo}» a la papelera` }).click();
  const confirmar = page.getByRole('alertdialog');
  if (await confirmar.getByRole('button', { name: /papelera|Mover|Eliminar/ }).count()) {
    await confirmar.getByRole('button', { name: /papelera|Mover|Eliminar/ }).last().click();
  }
  await expect(page.getByRole('button', { name: `Editar «${titulo}»` })).toHaveCount(0);
  expect((await publica()).status()).toBe(404);

  // Restaurar desde la papelera.
  await page.getByRole('group', { name: 'Filtrar por estado' }).getByRole('button', { name: /Papelera/ }).click();
  await page.getByRole('button', { name: 'Restaurar' }).first().click();
  await page.getByRole('group', { name: 'Filtrar por estado' }).getByRole('button', { name: /Todas/ }).click();
  await expect(page.getByRole('button', { name: `Editar «${titulo}»` })).toBeVisible();
  await captura(page, '08-paginas-restaurada');
});
