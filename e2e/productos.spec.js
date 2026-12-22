import { test, expect } from '@playwright/test';
import { iniciarSesionUI, irAPantalla, USUARIOS } from './helpers.mjs';

test.describe('Productos (alta, edición, código repetido, baja/deshacer, aumento)', () => {
  test('flujo completo de Productos adaptado a celular, tablet y PC', async ({ page }, testInfo) => {
    const esCelular = testInfo.project.name === 'celular';
    const nombreProd = `Alimento E2E ${testInfo.project.name} ${Date.now() % 10000}`;

    await iniciarSesionUI(page, USUARIOS.admin);
    await irAPantalla(page, 'productos');
    await expect(page.getByRole('heading', { name: 'Productos' })).toBeVisible();

    // 1. Alta en Hoja al costado
    await page.getByRole('button', { name: 'Nuevo' }).click();
    const ficha = page.locator('dialog[open]').last();
    await ficha.waitFor({ state: 'visible' });
    await ficha.getByLabel('Nombre').fill(nombreProd);
    await ficha.locator('[aria-label="Categorías del producto"] button').first().click();
    await ficha.getByLabel('Precio renglón 1').fill('2000');
    await ficha.getByRole('button', { name: 'Guardar', exact: true }).click();
    await ficha.waitFor({ state: 'hidden' });

    // Filtrar el producto recién creado
    const buscador = page.getByLabel('Buscar producto por nombre, tamaño o código');
    await buscador.fill(nombreProd);
    const contenedorVisible = esCelular ? page.locator('ul:visible') : page.locator('table:visible');
    await expect(contenedorVisible.getByText(nombreProd).first()).toBeVisible();

    if (!esCelular) {
      // 2. Edición en celda (tablet y PC)
      const celdaPrecio = page.locator('table tbody tr').first().locator('td').nth(3).locator('button');
      await celdaPrecio.click();
      const inputPrecio = page.locator('table tbody tr').first().locator('td').nth(3).locator('input');
      await inputPrecio.fill('2500');
      await inputPrecio.press('Enter');
      await expect(page.locator('table tbody tr').first().locator('td').nth(3)).toContainText('2.500,00');

      // 3. Código repetido (7790001000015 pertenece a Dogui Adulto 1Kg) -> error claro sin perder texto
      const celdaCod = page.locator('table tbody tr').first().locator('td').nth(4).locator('button');
      await celdaCod.click();
      const inputCod = page.locator('table tbody tr').first().locator('td').nth(4).locator('input');
      await inputCod.fill('7790001000015');
      await inputCod.press('Enter');
      const alerta = page.locator('table tbody tr').first().locator('td').nth(4).locator('[role="alert"]');
      await expect(alerta).toBeVisible();
      await expect(alerta).toContainText(/en uso|Dogui/i);
      await expect(inputCod).toHaveValue('7790001000015');
      await inputCod.press('Escape');
    } else {
      // En celular: tocar producto abre ficha -> edita precio y prueba código repetido
      await contenedorVisible.getByRole('button', { name: new RegExp(nombreProd) }).first().click();
      const dEdit = page.locator('dialog[open]').last();
      await dEdit.getByLabel('Precio renglón 1').fill('2500');
      await dEdit.getByLabel('Código renglón 1', { exact: true }).fill('7790001000015');
      await dEdit.getByRole('button', { name: 'Guardar', exact: true }).click();
      await expect(dEdit.locator('[role="alert"]')).toContainText(/en uso|Dogui/i);

      // Limpia el código repetido y guarda el precio nuevo ($2.500)
      await dEdit.getByLabel('Código renglón 1', { exact: true }).fill('');
      await dEdit.getByRole('button', { name: 'Guardar', exact: true }).click();
      await dEdit.waitFor({ state: 'hidden' });
      await expect(contenedorVisible.getByText('2.500,00').first()).toBeVisible();
    }

    // 4. Aumento masivo con vista previa (+10% -> $2.750)
    await page.getByRole('button', { name: /Aumento/ }).click();
    const dAum = page.locator('dialog[open]').last();
    await dAum.getByLabel('Porcentaje (%)').fill('10');
    await dAum.getByRole('button', { name: 'Ver cómo queda' }).click();
    await expect(dAum).toContainText('Vista previa (1 cambio)');
    await expect(dAum).toContainText('2.750,00');
    await dAum.locator('footer button', { hasText: 'Aplicar a' }).click();
    await dAum.waitFor({ state: 'hidden' });
    await expect(contenedorVisible.getByText('2.750,00').first()).toBeVisible();

    // 5. Baja sin confirmación + Deshacer
    if (!esCelular) {
      await page.getByRole('button', { name: `Dar de baja ${nombreProd}` }).click();
    } else {
      await contenedorVisible.getByRole('button', { name: new RegExp(nombreProd) }).first().click();
      const dBaja = page.locator('dialog[open]').last();
      await dBaja.getByRole('button', { name: 'Baja' }).click();
    }

    const btnDeshacer = page.getByRole('button', { name: 'Deshacer' });
    await expect(btnDeshacer).toBeVisible();
    await expect(contenedorVisible.getByText(nombreProd, { exact: true })).toHaveCount(0);

    await btnDeshacer.click();
    await expect(contenedorVisible.getByText(nombreProd).first()).toBeVisible();

    // Limpieza final del producto de prueba
    if (!esCelular) {
      await page.getByRole('button', { name: `Dar de baja ${nombreProd}` }).click();
    } else {
      await contenedorVisible.getByRole('button', { name: new RegExp(nombreProd) }).first().click();
      const dClean = page.locator('dialog[open]').last();
      await dClean.getByRole('button', { name: 'Baja' }).click();
    }
    await expect(contenedorVisible.getByText(nombreProd, { exact: true })).toHaveCount(0);
  });
});
