import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { API_URL, apiAdmin, iniciarSesionUI, irAPantalla, loginApi } from './helpers.mjs';

test('completar códigos: autogenera el de una bolsa sin precio y pasa a la siguiente', async ({ page }) => {
  const tipo = (await apiAdmin('/api/presentaciones')).find((t) => t.nombreTipoPresentacion === '15kg').codTipoPresentacion;
  const { access_token } = await loginApi();
  const f = new FormData();
  f.append('nombre', 'Aaa Sin Código'); f.append('categorias', ''); f.append('presentaciones', JSON.stringify([{ codTipoPresentacion: tipo, precio: 0 }]));
  const p = await (await fetch(`${API_URL}/api/productos`, { method: 'POST', headers: { Authorization: `Bearer ${access_token}` }, body: f })).json();
  try {
    await iniciarSesionUI(page);
    await irAPantalla(page, 'productos');
    await page.getByRole('button', { name: /Completar códigos/ }).click();
    const hoja = page.locator('dialog[open]');
    const nombre = hoja.getByText('Aaa Sin Código', { exact: true });
    for (let i = 0; i < 40 && !(await nombre.isVisible()); i += 1) await hoja.getByRole('button', { name: 'Saltear' }).click();
    await expect(nombre).toBeVisible();
    await expect(hoja.getByText('Sin precio')).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect.soft(violations.filter((v) => ['serious', 'critical'].includes(v.impact)).map((v) => v.id)).toEqual([]);
    await hoja.getByRole('button', { name: 'Autogenerar' }).click();
    await expect(nombre).toHaveCount(0);
    await expect(page.getByText(/Aaa Sin Código 15 ?kg: 20\d{11}\. Imprimí/)).toBeVisible();
    const sku = (await apiAdmin('/api/productos')).find((x) => x.id === p.id).presentaciones[0].sku;
    expect(sku).toMatch(/^20\d{11}$/);
  } finally {
    await apiAdmin(`/api/productos/${p.id}`, { method: 'DELETE' });
  }
});
