import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { apiAdmin, iniciarSesionUI, irAPantalla } from './helpers.mjs';

// Un día completo con todos los módulos: lo que importa es que plata y stock cierren.
const MODULOS = ['stock', 'costos', 'caja', 'proveedores'];
const prender = async (activo) => {
  for (const m of activo ? MODULOS : [...MODULOS].reverse()) {
    await apiAdmin(`/api/modulos/${m}`, { method: 'PUT', body: JSON.stringify({ activo }) });
  }
};
test.beforeAll(() => prender(true));
test.afterAll(() => prender(false));

const auditar = async (page, nombre) => {
  for (const oscuro of [false, true]) {
    await page.evaluate((o) => document.documentElement.classList.toggle('dark', o), oscuro);
    await page.waitForTimeout(250);
    const { violations } = await new AxeBuilder({ page }).analyze();
    const graves = violations.filter((v) => ['serious', 'critical'].includes(v.impact))
      .flatMap((v) => v.nodes.map((n) => `${v.id} ${n.target.join(' ')} :: ${n.failureSummary.split('\n')[1]}`));
    expect.soft(graves, `${nombre} ${oscuro ? 'oscuro' : 'claro'}`).toEqual([]);
  }
  await page.evaluate(() => document.documentElement.classList.remove('dark'));
};

test('un día de negocio: caja, compra, bolsa abierta, venta anulada y cierre', async ({ page }) => {
  test.setTimeout(90_000);
  await iniciarSesionUI(page);
  const hoja = page.locator('dialog[open]');

  await irAPantalla(page, 'caja');
  await page.getByLabel('Efectivo inicial').fill('15.000');
  await page.getByRole('button', { name: 'Abrir caja' }).dblclick();
  await expect(page.getByText(/Inicial \$\s15\.000,00/)).toBeVisible();
  await page.getByRole('button', { name: 'Retiro' }).click();
  await hoja.getByLabel('Monto').fill('2.500');
  await hoja.getByLabel('Motivo').fill('Flete');
  await hoja.getByRole('button', { name: 'Guardar' }).dblclick();
  await expect(hoja).toHaveCount(0);
  expect((await apiAdmin('/api/caja/actual')).efectivoEsperado).toBe(12500);
  await auditar(page, 'caja');

  const stock = await apiAdmin('/api/stock');
  const porProducto = Object.values(Object.groupBy(stock, (s) => s.idProducto)).find((l) => l.length >= 2
    && l.some((x) => /^1\s?kg$/i.test(x.presentacion)) && l.some((x) => /^(15|20)\s?kg$/i.test(x.presentacion)));
  const kilo = porProducto.find((x) => /^1\s?kg$/i.test(x.presentacion));
  const bolsa = porProducto.find((x) => /^(15|20)\s?kg$/i.test(x.presentacion));
  const kilos = parseInt(bolsa.presentacion, 10);
  const ver = async () => {
    const s = await apiAdmin('/api/stock');
    return [bolsa, kilo].map((b) => s.find((x) => x.idProductoTipoPresentacion === b.idProductoTipoPresentacion).stock);
  };
  await apiAdmin('/api/stock/conteo', { method: 'POST', body: JSON.stringify({ items: [bolsa, kilo].map((b) => ({ idProductoTipoPresentacion: b.idProductoTipoPresentacion, contado: 0 })) }) });

  await apiAdmin('/api/proveedores', { method: 'POST', body: JSON.stringify({ nombre: `Distribuidora ${Date.now()}` }) });
  await irAPantalla(page, 'compras');
  await page.getByLabel(/Buscar producto o escanear/).fill(bolsa.producto);
  await page.getByRole('button', { name: new RegExp(`${bolsa.producto}.*${bolsa.presentacion}`) }).first().click();
  await page.getByLabel(/^Cantidad de/).fill('2');
  await page.getByLabel(/^Costo unitario de/).fill('30.000');
  await auditar(page, 'compras');
  await page.getByRole('button', { name: 'Registrar compra' }).dblclick();
  await expect(page.getByText(/Compra #\d+ registrada \(\$\s60\.000,00\)/)).toBeVisible();
  expect(await ver()).toEqual([2, 0]);

  await irAPantalla(page, 'stock');
  await auditar(page, 'stock');
  await page.getByRole('button', { name: 'Abrir bolsa' }).click();
  await hoja.locator('select').first().selectOption({ label: bolsa.producto });
  await hoja.getByRole('button', { name: 'Confirmar' }).dblclick();
  await expect(hoja).toHaveCount(0);
  expect(await ver()).toEqual([1, kilos]);
  expect((await apiAdmin('/api/costos'))[kilo.idProductoTipoPresentacion]).toBe(30000 / kilos);

  const medio = (await apiAdmin('/api/medios-pago')).find((m) => m.nombreMedioPago === 'Efectivo');
  const prod = (await apiAdmin('/api/productos')).find((p) => p.id === bolsa.idProducto);
  const precio = prod.presentaciones.find((p) => p.id === kilo.idProductoTipoPresentacion).precio;
  const venta = await apiAdmin('/api/registros', { method: 'POST', body: JSON.stringify({ codMedioPago: medio.codMedioPago, detalles: [{ idProductoTipoPresentacion: kilo.idProductoTipoPresentacion, cantidadRegistroPedido: 2 }] }) });
  expect(await ver()).toEqual([1, kilos - 2]);
  expect((await apiAdmin('/api/caja/actual')).efectivoEsperado).toBe(12500 + 2 * precio);

  await irAPantalla(page, 'ventas');
  await page.locator('main button[aria-expanded]').filter({ hasText: `#${venta.nroRegistro}` }).click();
  await page.getByRole('button', { name: 'Anular venta' }).click();
  await hoja.getByRole('textbox').fill('Se arrepintió');
  await hoja.getByRole('button', { name: 'Confirmar anulación' }).dblclick();
  await expect(hoja).toHaveCount(0);
  await auditar(page, 'ventas');
  expect(await ver()).toEqual([1, kilos]);

  await irAPantalla(page, 'caja');
  await page.getByRole('button', { name: 'Cerrar caja' }).click();
  await hoja.getByLabel('Cantidad de billetes de 10000 pesos').fill('1');
  await hoja.getByLabel('Monedas / otros').fill('2.500');
  await expect(hoja.getByText('Caja cuadrada')).toBeVisible();
  await auditar(page, 'cierre de caja');
  await hoja.getByRole('button', { name: 'Confirmar cierre' }).dblclick();
  await expect(page.getByText('Caja cerrada: cuadró justo')).toBeVisible();

  await irAPantalla(page, 'panel');
  await expect(page.getByText(/Ganancia estimada/i)).toBeVisible();
  await auditar(page, 'panel');
});

test('conteo de stock: no se pierde al cambiar de pantalla', async ({ page }) => {
  await iniciarSesionUI(page);
  await irAPantalla(page, 'stock');
  await page.getByRole('button', { name: 'Contar stock' }).click();
  await page.getByLabel(/^Contado para/).first().fill('7,5');
  await irAPantalla(page, 'vender');
  await page.getByLabel('Buscar producto por nombre, tamaño o código').waitFor();
  await irAPantalla(page, 'stock');
  await expect(page.getByRole('button', { name: 'Revisar (1)' })).toBeEnabled();
  await page.getByRole('button', { name: 'Salir de conteo' }).click();
});

test('clientes: alta por DNI y ficha', async ({ page }, info) => {
  const dni = `3${String(Date.now()).slice(-7)}`;
  await iniciarSesionUI(page);
  await irAPantalla(page, 'clientes');
  await page.getByLabel('Buscar cliente por DNI o nombre').fill(dni);
  await page.getByRole('button', { name: /Dar de alta/ }).click();
  const hoja = page.locator('dialog[open]');
  await hoja.getByLabel(/Nombre/).fill(`Cliente ${info.project.name}`);
  await hoja.getByRole('button', { name: /Guardar/ }).dblclick();
  await expect(page.getByRole('heading', { name: `Cliente ${info.project.name}` })).toBeVisible();
  expect(await apiAdmin(`/api/clientes?q=${dni}`)).toHaveLength(1);
  await auditar(page, 'clientes');
});
