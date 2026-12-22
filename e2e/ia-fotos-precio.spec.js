import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { API_URL, apiAdmin, escanearPorLector, iniciarSesionUI, irAPantalla, loginApi } from './helpers.mjs';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC', 'base64');

const auditar = async (page, nombre) => {
  for (const oscuro of [false, true]) {
    await page.evaluate((o) => document.documentElement.classList.toggle('dark', o), oscuro);
    await page.waitForTimeout(200);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect.soft(violations.filter((v) => ['serious', 'critical'].includes(v.impact)).flatMap((v) => v.nodes.map((n) => `${v.id} ${n.target.join(' ')}`)), nombre).toEqual([]);
  }
  await page.evaluate(() => document.documentElement.classList.remove('dark'));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${nombre} sin desborde`).toBeLessThanOrEqual(0);
};

test('¿Dónde está?: busca, escanea y muestra la bolsa marcada en su foto', async ({ page }) => {
  await apiAdmin('/api/modulos/lugares', { method: 'PUT', body: JSON.stringify({ activo: true }) });
  try {
    const dogui = (await apiAdmin('/api/stock')).find((s) => s.producto === 'Dogui Adulto' && s.presentacion === '15kg');
    const base = { codLugar: 2, lugar: 'Casa', fecha: new Date().toISOString().slice(0, 19), deFotos: 2 };
    await page.route('**/static/uploads/revisiones/*', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
    await page.route('**/api/lugares/vistas', (r) => r.fulfill({ json: [
      { ...base, id: 1, foto: '/static/uploads/revisiones/a.webp', nroFoto: 1, caja: [0, 0, 300, 300], texto: 'Vagoneta Gatos', kg: 20, idProducto: null, producto: null, confianza: 0.4 },
      { ...base, id: 2, foto: '/static/uploads/revisiones/b.webp', nroFoto: 2, caja: [700, 700, 900, 950], texto: 'Dogui Adultos', kg: 15, idProducto: dogui.idProducto, producto: 'Dogui Adulto', confianza: 0.9 },
      { ...base, id: 3, foto: '/static/uploads/revisiones/b.webp', nroFoto: 2, caja: [700, 300, 900, 600], texto: 'Dogui Adultos', kg: 15, idProducto: dogui.idProducto, producto: 'Dogui Adulto', confianza: 0.9 },
    ] }));
    await iniciarSesionUI(page);
    await irAPantalla(page, 'stock');
    await page.getByRole('button', { name: '¿Dónde está?' }).click();
    const hoja = page.locator('dialog[open]');
    const lista = hoja.getByRole('list', { name: 'Dónde se vio' });
    await expect(lista.getByRole('listitem')).toHaveCount(2);
    await hoja.getByLabel('Qué bolsa buscás').fill('dogui 15');
    await expect(lista.getByRole('listitem')).toHaveCount(1);
    await expect(lista).toContainText('Casa, foto 2: abajo, a la derecha');
    await expect(lista).toContainText('se ven 2');
    await expect(hoja.locator('svg[data-cajas="2"]')).toBeVisible();
    await auditar(page, '¿Dónde está?');
    await hoja.getByLabel('Qué bolsa buscás').fill('vagoneta');
    await expect(lista).toContainText('no es seguro que sea ésa');
    await hoja.getByLabel('Qué bolsa buscás').blur();
    await escanearPorLector(page, '7790001000152');
    await expect(lista).toContainText('Dogui Adulto');
    await hoja.getByLabel('Qué bolsa buscás').fill('whiskas');
    await expect(hoja.getByText('No aparece en las últimas fotos')).toBeVisible();
  } finally {
    for (const m of ['lugares', 'stock']) await apiAdmin(`/api/modulos/${m}`, { method: 'PUT', body: JSON.stringify({ activo: false }) });
  }
});

test('Precios: «Ver dónde está» abre la foto con las bolsas marcadas, y sin foto dice qué hacer', async ({ page }) => {
  for (const m of ['stock', 'lugares']) await apiAdmin(`/api/modulos/${m}`, { method: 'PUT', body: JSON.stringify({ activo: true }) });
  try {
    const dogui = (await apiAdmin('/api/productos')).find((p) => p.nombre === 'Dogui Adulto');
    const vista = (o) => ({ id: 1, codLugar: 1, lugar: 'Negocio', estante: 'Pared del fondo', fecha: '2026-12-20T10:00:00', foto: '/uploads/revisiones/x.webp', nroFoto: 1, deFotos: 1, caja: [0, 0, 300, 300], texto: 'Dogui', kg: 15, idProducto: dogui.id, producto: dogui.nombre, confianza: 0.9, ...o });
    let vistas = [vista(), vista({ id: 2, caja: [310, 0, 600, 300] }), vista({ id: 3, idProducto: null, producto: null, texto: 'Otra marca' })];
    await page.route('**/api/lugares/vistas', (r) => r.fulfill({ json: vistas }));
    await page.route('**/api/lugares', (r) => r.fulfill({ json: [{ codLugar: 1, nombre: 'Negocio', vende: true }, { codLugar: 2, nombre: 'Casa', vende: false }] }));
    await page.route('**/api/lugares/existencias', (r) => r.fulfill({ json: [{ idProductoTipoPresentacion: 1, idProducto: dogui.id, producto: dogui.nombre, presentacion: '15kg', total: 5, lugares: [{ codLugar: 1, nombre: 'Negocio', cantidad: 2 }, { codLugar: 2, nombre: 'Casa', cantidad: 3 }] }] }));
    await iniciarSesionUI(page);
    await irAPantalla(page, 'precios');
    await page.getByLabel(/Buscar precio/).fill('dogui adulto');
    await page.getByLabel(/Buscar precio/).press('Enter');
    await page.getByRole('button', { name: 'Ver dónde está' }).click();
    const hoja = page.getByRole('dialog', { name: /Dónde está Dogui Adulto/ });
    await expect(hoja.getByText('15kg: Negocio 2 · Casa 3')).toBeVisible();
    await expect(hoja.getByRole('button', { name: /se ven 2.*Pared del fondo, foto 1: arriba, a la izquierda/ })).toHaveAttribute('aria-expanded', 'true');
    await expect(hoja.getByText('Otra marca')).toHaveCount(0);
    await auditar(page, 'Precios: dónde está');
    await hoja.getByRole('button', { name: 'Casa', exact: true }).click(); // un solo lugar: ni cantidades ni fotos del otro
    await expect(hoja.getByText('15kg: Casa 3')).toBeVisible();
    await expect(hoja.getByText('No aparece en las últimas fotos de Casa')).toBeVisible();
    await hoja.getByRole('button', { name: 'Negocio', exact: true }).click();
    await expect(hoja.getByText('15kg: Negocio 2')).toBeVisible();
    await expect(hoja.getByText(/se ven 2/)).toBeVisible();
    await page.keyboard.press('Escape');
    vistas = [];
    await page.getByRole('button', { name: 'Ver dónde está' }).click();
    await expect(hoja.getByText('No aparece en las últimas fotos')).toBeVisible();
    await hoja.getByRole('button', { name: 'Sacar fotos en Stock' }).click();
    await expect(page).toHaveURL(/#\/stock/);
  } finally {
    for (const m of ['lugares', 'stock']) await apiAdmin(`/api/modulos/${m}`, { method: 'PUT', body: JSON.stringify({ activo: false }) });
  }
});

test('un tamaño sin precio no se ve en Vender ni en Precios y al escanearlo avisa', async ({ page }) => {
  const tipos = await apiAdmin('/api/presentaciones');
  const tipo = (n) => tipos.find((t) => t.nombreTipoPresentacion === n)?.codTipoPresentacion;
  const { access_token } = await loginApi();
  const crear = async (nombre, presentaciones) => {
    const f = new FormData();
    f.append('nombre', nombre); f.append('categorias', ''); f.append('presentaciones', JSON.stringify(presentaciones));
    const r = await fetch(`${API_URL}/api/productos`, { method: 'POST', headers: { Authorization: `Bearer ${access_token}` }, body: f });
    expect(r.ok, await r.clone().text()).toBeTruthy();
    return r.json();
  };
  const a = await crear('Zeta Adulto Perro', [{ codTipoPresentacion: tipo('15kg'), precio: 0, sku: '7799000000015' }, { codTipoPresentacion: tipo('1Kg') ?? tipo('1kg'), precio: 900, sku: '7799000000022' }]);
  const b = await crear('Zeta Cachorro Perro', [{ codTipoPresentacion: tipo('15kg'), precio: 0 }]);
  try {
    await iniciarSesionUI(page);
    await irAPantalla(page, 'vender');
    await page.getByRole('textbox', { name: /Buscar/ }).first().fill('zeta');
    await expect(page.getByRole('button', { name: /Agregar Zeta Adulto Perro 1 kg/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Zeta Adulto Perro 15 kg/ })).toHaveCount(0);
    await expect(page.getByText('Zeta Cachorro Perro')).toHaveCount(0);
    await escanearPorLector(page, '7799000000015');
    await expect(page.getByText(/Zeta Adulto Perro 15 kg no tiene precio/)).toBeVisible();
    expect(await page.evaluate(() => document.querySelectorAll('[data-renglon]').length)).toBe(0);
    await irAPantalla(page, 'precios');
    await expect(page.getByLabel(/Buscar precio/)).toBeVisible();
    await escanearPorLector(page, '7799000000015');
    await expect(page.getByText('Zeta Adulto Perro 15 kg no tiene precio cargado')).toBeVisible();
    await escanearPorLector(page, '7799000000022');
    await expect(page.getByRole('heading', { name: 'Zeta Adulto Perro' })).toBeVisible();
    await expect(page.getByText('15 kg', { exact: true })).toHaveCount(0);
    // El que no tiene ningún precio se encuentra igual, sin nada para vender. Con los lugares apagados no hay botón.
    await page.getByLabel(/Buscar precio/).fill('zeta cachorro');
    await expect(page.getByRole('heading', { name: 'Zeta Cachorro Perro' })).toBeVisible();
    await expect(page.getByText('Sin precio cargado')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Agregar al ticket' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Ver dónde está' })).toHaveCount(0);
  } finally {
    for (const p of [a, b]) await apiAdmin(`/api/productos/${p.id}`, { method: 'DELETE' });
  }
});

test('Ajustes → IA: pide la clave para usar DeepSeek y no la vuelve a mostrar', async ({ page }) => {
  await iniciarSesionUI(page);
  await irAPantalla(page, 'ajustes');
  await page.getByRole('tab', { name: 'IA', exact: true }).click();
  const deepseek = page.getByRole('radio', { name: /DeepSeek/ });
  const gemini = page.getByRole('radio', { name: /Gemini/ });
  await expect(gemini).toBeChecked();
  await deepseek.check();
  await expect(gemini).not.toBeChecked();
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByText('Para usar DeepSeek cargá su clave')).toBeVisible();
  await page.getByLabel('Clave de DeepSeek').fill('sk-de-mentira-123456');
  await auditar(page, 'Ajustes IA');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByText('IA guardada')).toBeVisible();
  await page.reload();
  await page.getByRole('tab', { name: 'IA', exact: true }).click();
  await expect(deepseek).toBeChecked();
  await expect(page.getByLabel('Clave de DeepSeek')).toHaveValue('');
  expect(await page.content()).not.toContain('sk-de-mentira');
  await gemini.check();
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Borrar clave' })).toBeEnabled();
  await page.getByRole('button', { name: 'Borrar clave' }).click();
  await expect(page.getByText('Todavía no hay ninguna.')).toHaveCount(2);
});

test('si ningún producto tiene precio, Vender y Precios lo dicen y llevan a Productos', async ({ page }) => {
  await page.route('**/api/productos', async (r) => {
    if (r.request().method() !== 'GET') return r.continue();
    const json = await (await r.fetch()).json();
    return r.fulfill({ json: json.map((p) => ({ ...p, presentaciones: p.presentaciones.map((x) => ({ ...x, precio: 0 })) })) });
  });
  await iniciarSesionUI(page);
  for (const pantalla of ['precios', 'vender']) {
    await irAPantalla(page, pantalla);
    await expect(page.getByText('Todavía no hay productos con precio')).toBeVisible();
    await expect(page.getByText(/Puede ser la conexión/)).toHaveCount(0);
  }
  await page.getByRole('button', { name: 'Cargar precios en Productos' }).click();
  await expect(page).toHaveURL(/#\/productos/);
});
