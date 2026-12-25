import { test, expect } from '@playwright/test';
import {
  apiAdmin,
  cerrarHojaTicketSiCelular,
  escanearPorLector,
  iniciarSesionUI,
  irAPantalla,
  listarVentasApi,
  loginApi,
  obtenerTicket,
  USUARIOS,
} from './helpers.mjs';

test.describe('Ventas en el mostrador', () => {
  test('venta por búsqueda, por lector y por importe ("dame $500") con descuento y vuelto', async ({
    page,
  }, testInfo) => {
    await iniciarSesionUI(page, USUARIOS.vendedor);
    await irAPantalla(page, 'vender');
    await page.getByRole('button', { name: /Agregar Dogui Adulto/ }).first().waitFor();

    // 1. Por búsqueda + Enter ("dogui 15") -> agrega Dogui Adulto 15kg ($24.000)
    const buscador = page.getByLabel('Buscar producto por nombre, tamaño o código');
    await buscador.fill('dogui 15');
    await buscador.press('Enter');
    await buscador.fill('');

    // 2. Por lector USB/Bluetooth (ráfaga rápida + Enter) -> Sabrosito Gatito 1Kg ($1.500)
    await escanearPorLector(page, '7790002000012');

    // 3. Por importe ("dame $500") sobre Sabrosito Gatito 1Kg
    const ticket = await obtenerTicket(page, testInfo.project.name);
    await expect(ticket).toContainText('Dogui Adulto');
    await expect(ticket).toContainText('Sabrosito Gatito');

    const itemSabrosito = ticket.locator('li', { hasText: 'Sabrosito Gatito' });
    await itemSabrosito.getByRole('button', { name: '$ Por importe' }).click();
    const campoImporte = itemSabrosito.getByLabel('Importe en pesos');
    await campoImporte.fill('500');
    await campoImporte.press('Enter');

    // Subtotal esperado: 24.000 + 500 = 24.500
    await expect(ticket).toContainText('24.500,00');

    // 4. Abrir Cobro, aplicar 10% descuento ($2.450 -> $22.050) y pagar con $25.000 (vuelto $2.950)
    await ticket.getByRole('button', { name: /Cobrar/i }).click();
    const dialogCobro = page.locator('dialog[open]').last();
    await expect(dialogCobro).toContainText('¿Cómo paga?');

    await dialogCobro.getByRole('button', { name: '10 %' }).click();
    await expect(dialogCobro).toContainText('22.050,00');

    const campoPago = dialogCobro.getByLabel('Con cuánto paga, en pesos');
    await campoPago.fill('25000');
    await expect(dialogCobro).toContainText('Vuelto');
    await expect(dialogCobro).toContainText('2.950,00');

    const ventasAntes = (await listarVentasApi()).length;
    await dialogCobro.locator('footer button[type="submit"]').click();
    await expect(dialogCobro).toContainText(/Venta \d+ cobrada/);
    await expect(dialogCobro).toContainText('2.950');

    const ventasDespues = (await listarVentasApi()).length;
    expect(ventasDespues).toBe(ventasAntes + 1);
  });

  test('doble toque rápido en Cobrar registra exactamente una venta', async ({ page }, testInfo) => {
    await iniciarSesionUI(page, USUARIOS.vendedor);
    await irAPantalla(page, 'vender');
    await page.getByRole('button', { name: /Agregar Piedritas Sanitarias/ }).first().click();

    // Retrasa POST /api/registros para garantizar que el segundo clic llegue en vuelo
    let pedidosPost = 0;
    await page.route('**/api/registros', async (route) => {
      if (route.request().method() === 'POST') {
        pedidosPost += 1;
        await new Promise((r) => setTimeout(r, 350));
      }
      await route.continue();
    });

    const ventasAntes = (await listarVentasApi()).length;

    const ticket = await obtenerTicket(page, testInfo.project.name);
    await ticket.getByRole('button', { name: /Cobrar/i }).click();
    const dialogCobro = page.locator('dialog[open]').last();
    await expect(dialogCobro).toContainText('¿Cómo paga?');

    const btnConfirmar = dialogCobro.locator('footer button[type="submit"]');
    // Dos clics seguidos (el segundo con force por si queda disabled inmediatamente)
    await btnConfirmar.click();
    await btnConfirmar.click({ force: true }).catch(() => {});

    await expect(dialogCobro).toContainText(/Venta \d+ cobrada/);
    expect(pedidosPost).toBe(1);
    const ventasDespues = (await listarVentasApi()).length;
    expect(ventasDespues).toBe(ventasAntes + 1);
  });

  test('dejar una venta en espera y retomarla sin perder la otra', async ({ page }, testInfo) => {
    await iniciarSesionUI(page, USUARIOS.vendedor);
    await irAPantalla(page, 'vender');

    // Venta A: Dogui Adulto 1Kg
    await page.getByRole('button', { name: /Agregar Dogui Adulto 1 kg/i }).click();
    const ticket = await obtenerTicket(page, testInfo.project.name);
    await expect(ticket).toContainText('Dogui Adulto');

    // Dejar en espera
    await ticket.getByRole('button', { name: 'Dejar en espera y atender a otro' }).click();
    await expect(ticket).toContainText('Pasá el lector o tocá un precio');
    await expect(ticket.getByRole('button', { name: 'En espera (1)' })).toBeVisible();

    // Venta B: Piedritas Sanitarias
    await cerrarHojaTicketSiCelular(page, testInfo.project.name);
    await page.getByRole('button', { name: /Agregar Piedritas Sanitarias/ }).click();

    const ticket2 = await obtenerTicket(page, testInfo.project.name);
    await expect(ticket2).toContainText('Piedritas Sanitarias');

    // Retomar Venta A -> Venta B queda en espera
    await ticket2.getByRole('button', { name: 'En espera (1)' }).click();
    const dialogEspera = page.locator('dialog[open]', { hasText: 'Ventas en espera' });
    await dialogEspera.getByRole('button', { name: /Dogui Adulto/ }).click();

    await expect(ticket2).toContainText('Dogui Adulto');
    await expect(ticket2.getByRole('button', { name: 'En espera (1)' })).toBeVisible();
  });

  test('alta rápida de cliente nuevo por DNI desde el ticket y cobro asociado', async ({
    page,
  }, testInfo) => {
    const dniUnico = String(35000000 + Math.floor(Math.random() * 900000));
    const nombreCliente = `Cliente E2E ${dniUnico.slice(-4)}`;

    await iniciarSesionUI(page, USUARIOS.vendedor);
    await irAPantalla(page, 'vender');
    await page.getByRole('button', { name: /Agregar Dogui Adulto 1 kg/i }).click();

    const ticket = await obtenerTicket(page, testInfo.project.name);
    await ticket.getByRole('button', { name: /Agregar cliente/i }).click();

    const dialogCli = page.locator('dialog[open]', { hasText: '¿Quién compra?' });
    await dialogCli.waitFor({ state: 'visible' });
    await dialogCli.getByLabel('DNI o nombre').fill(dniUnico);

    // Espera a que detecte DNI nuevo y muestre campo Nombre
    await dialogCli.getByLabel('Nombre', { exact: true }).waitFor({ state: 'visible' });
    await dialogCli.getByLabel('Nombre', { exact: true }).fill(nombreCliente);
    await dialogCli.getByRole('button', { name: 'Dar de alta y seguir' }).click();

    const ticketConCliente = await obtenerTicket(page, testInfo.project.name);
    await expect(ticketConCliente).toContainText(nombreCliente);

    // Cobrar venta con el cliente asociado
    await ticketConCliente.getByRole('button', { name: /Cobrar/i }).click();
    const dialogCobro = page.locator('dialog[open]').last();
    await expect(dialogCobro).toContainText('¿Cómo paga?');
    await dialogCobro.locator('footer button[type="submit"]').click();
    await expect(dialogCobro).toContainText(/Venta \d+ cobrada/);

    const ventas = await listarVentasApi();
    expect(ventas[0]?.cliente?.nombre).toBe(nombreCliente);
  });

  test('cambio de precio en el servidor con ticket abierto: 409 actualiza el precio y permite cobrar', async ({
    page,
  }, testInfo) => {
    const productos = await apiAdmin('/api/productos');
    const piedras = productos.find((p) => p.nombre === 'Piedritas Sanitarias');
    const ptp = piedras.presentaciones[0];
    const precioOriginal = ptp.precio;

    try {
      await iniciarSesionUI(page, USUARIOS.vendedor);
      await irAPantalla(page, 'vender');
      await page.getByRole('button', { name: /Agregar Piedritas Sanitarias/ }).click();

      // El servidor cambia el precio mientras el ticket ya está armado en pantalla
      await apiAdmin(`/api/productos/${piedras.id}/presentaciones/${ptp.codTipoPresentacion}`, {
        method: 'PATCH',
        body: JSON.stringify({ precio: 3900 }),
      });

      const ticket = await obtenerTicket(page, testInfo.project.name);
      await ticket.getByRole('button', { name: /Cobrar/i }).click();
      const dialogCobro = page.locator('dialog[open]').last();
      await expect(dialogCobro).toContainText('¿Cómo paga?');
      await dialogCobro.locator('footer button[type="submit"]').click();

      // 409 muestra alerta y cobrar() refrescó el catálogo -> el total ya muestra $3.900
      await expect(dialogCobro.locator('[role="alert"]')).toBeVisible();
      await expect(dialogCobro).toContainText('3.900,00');

      // Ahora sí cobra al nuevo precio
      await dialogCobro.locator('footer button[type="submit"]').click();
      await expect(dialogCobro).toContainText(/Venta \d+ cobrada/);
    } finally {
      await apiAdmin(`/api/productos/${piedras.id}/presentaciones/${ptp.codTipoPresentacion}`, {
        method: 'PATCH',
        body: JSON.stringify({ precio: precioOriginal }),
      });
    }
  });
});

test('cada vendedor ve sólo sus ventas y el admin ve todas', async ({ page, browser }) => {
  const medio = (await apiAdmin('/api/medios-pago'))[0].codMedioPago;
  const ptp = (await apiAdmin('/api/productos')).flatMap((p) => p.presentaciones).find((p) => p.precio > 0).id;
  const venta = { method: 'POST', body: JSON.stringify({ codMedioPago: medio, detalles: [{ idProductoTipoPresentacion: ptp, cantidadRegistroPedido: 1 }] }) };
  const { access_token: sesion } = await loginApi(USUARIOS.vendedor);
  const delAdmin = await apiAdmin('/api/registros', venta);
  const delVendedor = await apiAdmin('/api/registros', { ...venta, headers: { Authorization: `Bearer ${sesion}` } });
  const fila = (p, { nroRegistro }) => p.locator('main button[aria-expanded]').filter({ has: p.getByText(`#${nroRegistro}`, { exact: true }) });

  await iniciarSesionUI(page, USUARIOS.vendedor);
  await irAPantalla(page, 'ventas');
  await expect(page.getByRole('heading', { name: 'Mis ventas' })).toBeVisible();
  await expect(fila(page, delVendedor)).toHaveCount(1);
  await expect(fila(page, delAdmin)).toHaveCount(0);

  const otra = await browser.newPage();
  await iniciarSesionUI(otra, USUARIOS.admin);
  await irAPantalla(otra, 'ventas');
  await expect(fila(otra, delVendedor)).toHaveCount(1);
  await expect(fila(otra, delAdmin)).toHaveCount(1);
  await otra.close();
});
