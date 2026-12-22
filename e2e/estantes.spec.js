import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { apiAdmin, iniciarSesionUI, irAPantalla } from './helpers.mjs';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC', 'base64');
const modulo = (m, activo) => apiAdmin(`/api/modulos/${m}`, { method: 'PUT', body: JSON.stringify({ activo }) });

test('estantes: se cuenta uno, se vende y sólo ése pide otra foto', async ({ page }) => {
  await modulo('lugares', true);
  try {
    const dogui = (await apiAdmin('/api/stock')).find((s) => s.producto === 'Dogui Adulto' && s.presentacion === '15kg');
    await iniciarSesionUI(page);
    await irAPantalla(page, 'stock');
    const hoja = page.locator('dialog[open]');
    await page.getByRole('button', { name: /Sacar fotos/ }).click();
    for (const nombre of ['Estante 1', 'Estante 2']) {
      await hoja.getByRole('button', { name: 'Nuevo estante' }).click();
      await hoja.getByLabel('Nombre del estante').fill(nombre);
      await hoja.getByRole('button', { name: 'Guardar', exact: true }).click();
      await expect(hoja.getByRole('radio', { name: new RegExp(nombre) })).toBeChecked();
    }
    // Contar el Estante 1 a mano
    await hoja.getByRole('radio', { name: /Estante 1/ }).check();
    await hoja.getByRole('button', { name: 'Cargar a mano' }).click();
    await hoja.getByPlaceholder(/Buscar/i).fill('dogui adulto');
    await hoja.getByRole('button', { name: /^\+ 15kg/ }).first().click();
    await hoja.getByRole('button', { name: /Sumar 1 a Dogui Adulto/ }).click();
    await hoja.getByRole('button', { name: 'Guardar en Estante 1' }).click();
    await expect(hoja).toHaveCount(0);

    const pago = (await apiAdmin('/api/medios-pago'))[0].codMedioPago;
    await apiAdmin('/api/registros', { method: 'POST', body: JSON.stringify({ codMedioPago: pago, detalles: [{ idProductoTipoPresentacion: dogui.idProductoTipoPresentacion, cantidadRegistroPedido: 1 }] }) });
    await page.reload();
    await page.getByRole('button', { name: 'Sacar fotos (1 cambió)' }).click();
    await expect(hoja.getByRole('radio', { name: /Estante 1.*vendiste 1 Dogui Adulto 15kg \(quedan 1\)/ })).toBeVisible();
    await expect(hoja.getByRole('radio', { name: /Estante 2.*Todavía sin foto/ })).toBeVisible();
    for (const oscuro of [false, true]) {
      await page.evaluate((o) => document.documentElement.classList.toggle('dark', o), oscuro);
      await page.waitForTimeout(200);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect.soft(violations.filter((v) => ['serious', 'critical'].includes(v.impact)).flatMap((v) => v.nodes.map((n) => `${v.id} ${n.target.join(' ')}`))).toEqual([]);
    }
    await page.evaluate(() => document.documentElement.classList.remove('dark'));

    // Foto nueva donde no se ve lo que había: lo pregunta en vez de borrarlo
    await page.route('**/api/lugares/*/analizar', (r) => r.fulfill({ json: { items: [], dudas: [], fotos: [], vistas: [] } }));
    await hoja.getByRole('radio', { name: /Estante 1/ }).check();
    await hoja.locator('input[type="file"][multiple]').setInputFiles({ name: 'e.png', mimeType: 'image/png', buffer: PNG });
    await hoja.getByRole('button', { name: 'Reconocer (1)' }).click();
    await expect(hoja.getByText('Antes estaba y en estas fotos no se ve')).toBeVisible();
    await hoja.getByRole('button', { name: 'Guardar en Estante 1' }).click();
    await expect(hoja).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Sacar fotos', exact: true })).toBeVisible();
    expect((await apiAdmin('/api/lugares/estantes')).map((e) => e.estado)).toEqual(['al_dia', 'sin_foto']);
  } finally {
    // Dejar el Negocio en cero: otras pruebas cuentan qué hay sólo en Casa
    const negocio = (await apiAdmin('/api/lugares')).find((l) => l.vende).codLugar;
    await apiAdmin(`/api/lugares/${negocio}/revision`, { method: 'POST', body: JSON.stringify({ items: [], completa: true, fotos: [] }) });
    for (const e of await apiAdmin('/api/lugares/estantes')) await apiAdmin(`/api/lugares/estantes/${e.codEstante}`, { method: 'DELETE' });
    for (const m of ['lugares', 'stock']) await modulo(m, false);
  }
});
