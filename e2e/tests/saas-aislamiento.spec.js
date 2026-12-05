// SaaS · aislamiento entre agencias (docs/MULTI-AGENCIA.md).
//
// Dada una agencia nueva y Alik Tours (agencia 1), cuando cada una crea sus
// productos, entonces ninguna ve hoteles, paquetes, reservas ni páginas de la
// otra, y el sitio público de la nueva muestra SU marca, no "Alik Tours".
import { test, expect } from './fixtures.js';
import { API_URL, sesionAdmin, unico, borrarHotel, crearHotel } from './support/api.js';
import { abrirPanel, apiGet, apiPost, captura, crearAgenciaVerificada, cabeceras } from './support/saas.js';

test.describe('aislamiento entre agencias', () => {
  let nueva;
  let alik;
  let hotelNueva;
  let hotelAlik;
  let paqueteNueva;

  test.beforeAll(async ({ request }) => {
    nueva = await crearAgenciaVerificada(request);
    alik = await sesionAdmin(request);
    const tipos = await (await request.get(`${API_URL}/api/hoteles/tipos-habitacion`)).json();
    hotelNueva = await apiPost(
      request,
      '/api/hoteles/',
      {
        nombre_hotel: unico('Hotel Solo Nueva'),
        ciudad: unico('Villa Nueva'),
        pais: 'Colombia',
        calificacion: 4,
        habitaciones: [{ id_tipo_habitacion: tipos[0].id_tipo_habitacion, numero_habitacion: '101', precio_noche: 200000 }],
      },
      { token: nueva.token, slug: nueva.slug },
    );
    paqueteNueva = await apiPost(
      request,
      '/api/paquetes',
      { nombre_paquete: unico('Paquete Solo Nueva'), duracion_dias: 3, noches: 2, precio_base: 900000 },
      { token: nueva.token, slug: nueva.slug },
    );
    hotelAlik = await crearHotel(request, alik.access_token, { nombre_hotel: unico('Hotel Solo Alik'), ciudad: unico('Villa Alik') });
  });

  test.afterAll(async ({ request }) => {
    if (hotelAlik) await borrarHotel(request, alik.access_token, hotelAlik.id_hotel);
  });

  test('la API de cada agencia solo devuelve lo suyo', async ({ request }) => {
    const deNueva = { token: nueva.token, slug: nueva.slug };
    const deAlik = { token: alik.access_token };

    const hotelesNueva = (await apiGet(request, '/api/hoteles/?limit=300', deNueva)).map((h) => h.id_hotel);
    const hotelesAlik = (await apiGet(request, '/api/hoteles/?limit=300', deAlik)).map((h) => h.id_hotel);
    expect(hotelesNueva).toEqual([hotelNueva.id_hotel]);
    expect(hotelesAlik).toContain(hotelAlik.id_hotel);
    expect(hotelesAlik).not.toContain(hotelNueva.id_hotel);

    const paquetesNueva = (await apiGet(request, '/api/paquetes', deNueva)).map((p) => p.id_paquete);
    const paquetesAlik = (await apiGet(request, '/api/paquetes?limit=300', deAlik)).map((p) => p.id_paquete);
    expect(paquetesNueva).toEqual([paqueteNueva.id_paquete]);
    expect(paquetesAlik).not.toContain(paqueteNueva.id_paquete);

    expect(await apiGet(request, '/api/reservas', deNueva)).toEqual([]);

    const paginasNueva = (await apiGet(request, '/api/admin/paginas', deNueva)).map((p) => p.id);
    const paginasAlik = (await apiGet(request, '/api/admin/paginas', deAlik)).map((p) => p.id);
    expect(paginasNueva.filter((id) => paginasAlik.includes(id))).toEqual([]);

    // Un hotel de la otra agencia por id directo: no existe para ella.
    const cruzado = await request.get(`${API_URL}/api/hoteles/${hotelAlik.id_hotel}`, { headers: cabeceras(nueva.token, nueva.slug) });
    expect(cruzado.status()).toBe(404);

    // Una sesión no sirve en otra agencia.
    const tokenAjeno = await request.get(`${API_URL}/api/reservas`, { headers: cabeceras(alik.access_token, nueva.slug) });
    expect(tokenAjeno.status()).toBe(403);
    const alReves = await request.get(`${API_URL}/api/reservas`, { headers: cabeceras(nueva.token) });
    expect(alReves.status()).toBe(403);
  });

  test('el sitio público de la agencia nueva lleva su marca, no la de Alik Tours', async ({ page }) => {
    await page.goto(`/?agencia=${nueva.slug}`);
    await expect(page.getByRole('navigation').first()).toContainText(nueva.nombre);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('body')).not.toContainText('Alik Tours');
    await expect(page).not.toHaveTitle(/Alik Tours/);
    // Nada de los datos propios de Alik Tours (RNT, fundadores)...
    await expect(page.locator('body')).not.toContainText('224224');
    await expect(page.locator('body')).not.toContainText(/fundada por/i);
    // ...y sí la marca de la plataforma y la franja de prueba (API-SAAS §2.3).
    const pie = page.locator('footer');
    await expect(pie.getByText('Sitio en periodo de prueba')).toBeVisible();
    await expect(pie.getByRole('link', { name: 'AlikTours' })).toHaveAttribute('href', '/para-agencias');
    await captura(page, '05-sitio-publico-agencia-nueva', { fullPage: true });
  });

  test('en el panel, cada admin ve solo sus hoteles', async ({ page }) => {
    await abrirPanel(page, nueva.sesion, nueva.slug, 'hoteles');
    await expect(page.getByText(hotelNueva.nombre_hotel).first()).toBeVisible();
    await expect(page.getByText(hotelAlik.nombre_hotel)).toHaveCount(0);

    await abrirPanel(page, alik, null, 'hoteles');
    await expect(page.getByRole('main')).toBeVisible();
    await page.getByRole('main').getByRole('textbox').first().fill(hotelAlik.nombre_hotel).catch(() => {});
    await expect(page.getByText(hotelAlik.nombre_hotel).first()).toBeVisible();
    await expect(page.getByText(hotelNueva.nombre_hotel)).toHaveCount(0);
  });
});
