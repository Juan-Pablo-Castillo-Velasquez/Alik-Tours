// FLUJO: vuelo + hotel opcional. El cliente reserva un vuelo y, si quiere,
// le agrega un hotel en la ciudad de destino; todo queda en una sola reserva
// con el total que vio. Sin activar el hotel, la reserva es solo el vuelo.
import { test, expect } from './fixtures.js';
import {
  abrirSesionEnNavegador,
  borrarHotel,
  crearClienteConPerfil,
  crearHotel,
  crearOfertaVuelo,
  obtenerReserva,
  tokenAdmin,
  unico,
} from './support/api.js';

test('reservar un vuelo y agregarle un hotel en el destino', async ({ page, request }) => {
  // Arrange (API): ciudad única con un hotel y un vuelo ida y regreso (3 noches)
  const token = await tokenAdmin(request);
  const ciudad = unico('Bahía');
  const hotel = await crearHotel(request, token, { nombre_hotel: unico('Hotel Combo'), ciudad });
  try {
    const oferta = await crearOfertaVuelo(request, token, {
      venta_independiente: true,
      destino_ciudad: ciudad,
      destino_iata: null,
    });
    const { sesion, cliente } = await crearClienteConPerfil(request);
    await abrirSesionEnNavegador(page, sesion, { id_cliente: cliente.id_cliente });

    await page.goto(`/vuelos/${oferta.id_oferta}/reservar?adultos=1&ninos=0&infantes=0`);
    await page.getByLabel('Fecha de nacimiento del pasajero 1').fill('1990-05-20');

    // El hotel es opcional: se enciende y se elige la habitación
    await page.getByRole('switch', { name: 'Agregar hotel a la reserva' }).check();
    await expect(page.getByText(hotel.nombre_hotel)).toBeVisible();
    await page.getByRole('checkbox', { name: new RegExp(`en ${hotel.nombre_hotel}`) }).check();
    await expect(page.getByText(/Hotel agregado: 1 habitación/)).toBeVisible();

    // Resumen: vuelo 450.000 + 3 noches × 320.000 = 1.410.000
    await expect(page.getByText('Resumen: vuelo + hotel')).toBeVisible();
    await expect(page.getByText('$1.410.000').first()).toBeVisible();

    await page.getByRole('checkbox', { name: /Acepto los/ }).check();
    await page.getByRole('button', { name: 'Confirmar reserva' }).click();
    const aviso = page.getByText(/Tu reserva de vuelo \+ hotel #\d+ quedó registrada/);
    await expect(aviso).toBeVisible();
    const idReserva = Number((await aviso.textContent()).match(/#(\d+)/)[1]);
    const reserva = await obtenerReserva(request, token, idReserva);
    expect(reserva.precio_total).toBe(1410000);
    expect(reserva.tipo_producto).toBe('vuelo');
    expect(reserva.id_oferta_vuelo).toBe(oferta.id_oferta);
  } finally {
    await borrarHotel(request, token, hotel.id_hotel).catch(() => {});
  }
});

test('el buscador de vuelos filtra por escalas y lleva los pasajeros al detalle', async ({ page, request }) => {
  const token = await tokenAdmin(request);
  const destino = unico('Cayo');
  await crearOfertaVuelo(request, token, { venta_independiente: true, destino_ciudad: destino, destino_iata: null, escalas: 0, precio_adulto: 300000 });
  const conEscala = await crearOfertaVuelo(request, token, {
    venta_independiente: true,
    destino_ciudad: destino,
    destino_iata: null,
    escalas: 1,
    precio_adulto: 250000,
  });

  await page.goto(`/vuelos?destino=${encodeURIComponent(destino)}`);
  await expect(page.getByText('2 vuelos coinciden')).toBeVisible();

  // Escalas con conteo y precio desde
  await page.getByRole('checkbox', { name: /^1 escala/ }).first().click();
  await expect(page).toHaveURL(/escalas=1/);
  await expect(page.getByText('1 vuelo coincide')).toBeVisible();
  await page.getByRole('button', { name: 'Quitar filtro 1 escala' }).click();
  await expect(page.getByText('2 vuelos coinciden')).toBeVisible();

  // Pasajeros: 2 adultos → la tarjeta muestra el total del grupo y el detalle los recibe
  await page.getByRole('button', { name: /pasajero/ }).click();
  await page.getByRole('button', { name: 'Agregar adultos' }).click();
  await page.getByRole('button', { name: 'Listo' }).click();
  const tarjeta = page.getByRole('article').filter({ has: page.getByRole('heading', { name: conEscala.titulo }) });
  await expect(tarjeta).toContainText('Total 2 pasajeros: $500.000');
  await tarjeta.getByRole('link', { name: 'Ver vuelo' }).click();
  await expect(page).toHaveURL(/a=2/);
});

test('reservar un hotel y agregarle un vuelo que encaja con la estadía', async ({ page, request }) => {
  const token = await tokenAdmin(request);
  const ciudad = unico('Puerto');
  const hotel = await crearHotel(request, token, { nombre_hotel: unico('Hotel Vuelo'), ciudad });
  try {
    // Vuelo: llega el día 40 y regresa el 43 → estadía del 40 al 43
    const oferta = await crearOfertaVuelo(request, token, { venta_independiente: true, destino_ciudad: ciudad, destino_iata: null });
    const habitaciones = await (await request.get(`http://localhost:8000/api/hoteles/${hotel.id_hotel}/habitaciones`)).json();
    const { sesion, cliente } = await crearClienteConPerfil(request);
    await abrirSesionEnNavegador(page, sesion, { id_cliente: cliente.id_cliente });

    await page.goto(
      `/checkout/${hotel.id_hotel}?habitacion=${habitaciones[0].id_habitacion}&start=${oferta.fecha_salida}&end=${oferta.fecha_regreso}&people=1`,
    );
    await page.getByRole('button', { name: /Continuar/ }).click();

    // Paso 2: el vuelo es opcional
    await page.getByRole('switch', { name: 'Agregar vuelo a la reserva' }).check();
    await page.getByRole('radio', { name: /BOG →/ }).click();
    await page.getByLabel('Fecha de nacimiento del pasajero 1').fill('1990-05-20');
    // 3 noches × 320.000 + vuelo 450.000
    await expect(page.getByText('$1.410.000').first()).toBeVisible();
    await page.getByRole('button', { name: /Continuar/ }).click();

    // Paso 3: la revisión muestra el vuelo
    await expect(page.getByText(`Vuelo Bogotá → ${ciudad}`)).toBeVisible();
  } finally {
    await borrarHotel(request, token, hotel.id_hotel).catch(() => {});
  }
});
