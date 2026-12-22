import { test, expect } from '@playwright/test';
import { iniciarSesionUI, irAPantalla } from './helpers.mjs';

const tarjetas = (page) => page.getByRole('button', { name: /^Agregar .+\$/ });

test('filtrar por categoría y ordenar por precio en Vender', async ({ page }) => {
  await iniciarSesionUI(page);
  await page.getByRole('button', { name: /^Filtros/ }).click();
  const hoja = page.locator('dialog[open]');
  await hoja.getByLabel('Ordenar').selectOption('caro');
  await hoja.getByRole('button', { name: 'Bolsas' }).click();
  await hoja.getByRole('button', { name: 'Ver productos' }).click();
  await expect(tarjetas(page).first()).toBeVisible();
  const nombres = await tarjetas(page).evaluateAll((l) => l.map((b) => b.getAttribute('aria-label')));
  expect(nombres.every((n) => !/ 1 kg,/i.test(n))).toBe(true); // sólo bolsas
  const precios = nombres.map((n) => Number(n.split('$')[1].replace(/\./g, '').match(/[\d]+/)[0]));
  expect(precios[0]).toBe(Math.max(...precios));
  await page.getByRole('button', { name: 'Limpiar' }).click();
  await expect(page.getByRole('button', { name: /^Filtros$/ })).toBeVisible();
});

test('vender sólo con el teclado', async ({ page }, info) => {
  test.skip(info.project.name !== 'pc', 'los atajos son para la PC');
  await iniciarSesionUI(page);
  const buscador = page.getByLabel('Buscar producto por nombre, tamaño o código');
  const ticket = page.locator('section[aria-label="Ticket"]').first();
  await expect(buscador).toBeFocused();
  await page.keyboard.type('dogui', { delay: 60 });
  await expect(page.getByRole('group', { name: 'Categorías' })).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await expect(tarjetas(page).first()).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('+');
  await expect(ticket.getByLabel('Cantidad')).toHaveValue('2');
  await page.keyboard.press('-');
  await expect(ticket.getByLabel('Cantidad')).toHaveValue('1');
  await page.keyboard.press('F6');
  await page.keyboard.type('3', { delay: 60 });
  await page.keyboard.press('Enter');
  await expect(ticket.getByLabel('Cantidad')).toHaveValue('3');
  await expect(buscador).toBeFocused();
  await page.keyboard.press('F9');
  await expect(page.locator('dialog[open]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(buscador).toBeFocused();
});

test('etiquetas: elegir producto, páginas y bajar el PDF', async ({ page }) => {
  await iniciarSesionUI(page);
  await irAPantalla(page, 'productos');
  await page.getByRole('button', { name: 'Etiquetas' }).click();
  const hoja = page.locator('dialog[open]');
  await expect(hoja.getByRole('button', { name: 'Descargar PDF' })).toBeDisabled();
  await hoja.getByLabel('Agregar producto').fill('dogui');
  await hoja.getByLabel('Agregar producto').press('Enter');
  await hoja.getByLabel(/^Páginas de Dogui Adulto/).first().fill('2');
  await expect(hoja.getByText('2 páginas · 60 etiquetas')).toBeVisible();
  const [descarga] = await Promise.all([page.waitForEvent('download'), hoja.getByRole('button', { name: 'Descargar PDF' }).click()]);
  expect(descarga.suggestedFilename()).toBe('etiquetas.pdf');
  await expect(page.locator('dialog[open]')).toHaveCount(0);
});

// La segunda venta abría la ventana con el foco en la X: el Enter cerraba en vez de cobrar.
test('dos ventas seguidas con F9 y Enter, y Enter apretado no saltea el resultado', async ({ page }, info) => {
  test.skip(info.project.name !== 'pc', 'los atajos son para la PC');
  await iniciarSesionUI(page);
  const buscador = page.getByLabel('Buscar producto por nombre, tamaño o código');
  const dialogo = page.locator('dialog[open]');
  for (let venta = 1; venta <= 3; venta += 1) {
    await expect(buscador).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(tarjetas(page).first()).toBeFocused();
    await page.keyboard.press('Enter');
    await page.keyboard.press('F9');
    await expect(dialogo.getByRole('button', { name: /^Cobrar/ })).toBeFocused();
    for (let i = 0; i < 25; i += 1) { await page.keyboard.down('Enter'); await page.waitForTimeout(30); }
    await page.keyboard.up('Enter');
    await expect(dialogo.getByText(/^Venta \d+ cobrada$/)).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(dialogo).toHaveCount(0);
  }
});

test('cargar un producto: escribir el tamaño, costo y recargo calculan el precio redondeado', async ({ page }, info) => {
  await iniciarSesionUI(page);
  await irAPantalla(page, 'productos');
  await page.getByRole('button', { name: 'Nuevo' }).click();
  const ficha = page.locator('dialog[open]').last();
  await ficha.getByLabel('Nombre').fill(`Recargo ${info.project.name} ${Date.now() % 10000}`);
  await ficha.locator('[aria-label="Categorías del producto"] button').first().click();
  const tamano = ficha.getByRole('combobox', { name: 'Tamaño renglón 1' });
  await tamano.click();
  await expect(ficha.getByRole('listbox', { name: 'Tamaños' })).toBeVisible();
  await page.keyboard.type('15');
  await expect(ficha.getByRole('option').first()).toHaveText(/15\s*kg/i);
  await page.keyboard.press('Enter');
  await expect(tamano).toHaveValue(/15\s*kg/i);
  await tamano.click();
  await page.keyboard.press('Escape'); // cierra la lista, no la ficha
  await expect(ficha.getByRole('listbox')).toHaveCount(0);
  await expect(tamano).toBeVisible();
  const costo = ficha.getByLabel('Costo renglón 1');
  if (await costo.count()) {
    await costo.fill('25405');
    await ficha.getByLabel('Recargo renglón 1').fill('25');
    await expect(ficha.getByLabel('Precio renglón 1')).toHaveValue('31750');
    await expect(ficha.getByText(/daba \$\s*31\.756,25/)).toBeVisible();
  } else await ficha.getByLabel('Precio renglón 1').fill('31750');
  await ficha.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
});

test('categorías: si no entran, las flechas llevan hasta la última y vuelven', async ({ page }) => {
  await iniciarSesionUI(page);
  await page.setViewportSize({ width: 360, height: 780 });
  await irAPantalla(page, 'precios');
  const fila = page.getByRole('group', { name: 'Categorías' }).first();
  const mas = page.getByRole('button', { name: 'Más categorías' });
  await expect(fila.getByRole('button').first()).toBeVisible();
  // Se achica la fila para que nunca entren todas, sin depender de cuántas haya cargadas.
  await fila.evaluate((f) => { f.parentElement.style.maxWidth = '150px'; });
  await expect(mas).toBeVisible();
  for (let i = 0; i < 12 && await mas.count(); i += 1) { await mas.click({ timeout: 2000 }).catch(() => {}); await page.waitForTimeout(500); }
  await expect(mas).toHaveCount(0);
  await expect(fila.getByRole('button').last()).toBeInViewport();
  await fila.hover();
  await page.mouse.wheel(0, -3000);
  await expect(page.getByRole('button', { name: 'Categorías anteriores' })).toHaveCount(0);
  await expect(mas).toBeVisible();
});
