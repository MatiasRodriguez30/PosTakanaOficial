import { test, expect } from '@playwright/test';
import { API_URL, apiAdmin, iniciarSesionUI, irAPantalla, loginApi } from './helpers.mjs';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC', 'base64');

test('ahorrar datos: este equipo deja de bajar fotos y otro no se entera', async ({ page, browser }, info) => {
  const tipo = (await apiAdmin('/api/presentaciones')).find((t) => t.nombreTipoPresentacion === '15kg').codTipoPresentacion;
  const f = new FormData();
  f.append('nombre', 'Foto Adulto Perro'); f.append('categorias', ''); f.append('presentaciones', JSON.stringify([{ codTipoPresentacion: tipo, precio: 100 }]));
  f.append('imagen', new Blob([PNG], { type: 'image/png' }), 'a.png');
  const { access_token } = await loginApi();
  const p = await (await fetch(`${API_URL}/api/productos`, { method: 'POST', headers: { Authorization: `Bearer ${access_token}` }, body: f })).json();
  const otro = await browser.newContext({ ...info.project.use, baseURL: info.project.use.baseURL });
  try {
    const pedidas = [];
    page.on('request', (r) => { if (r.url().includes('/static/')) pedidas.push(r.url()); });
    await iniciarSesionUI(page);
    await irAPantalla(page, 'vender');
    const foto = (g) => g.locator('img[src*="/uploads/"]');
    await page.getByRole('textbox', { name: /Buscar/ }).first().fill('foto adulto');
    await expect(foto(page)).toHaveAttribute('src', /\/uploads\/mini\//);
    const boton = page.getByRole('button', { name: 'Ahorrar datos' });
    if (info.project.name === 'celular') await page.getByRole('button', { name: 'Más' }).click();
    await boton.click();
    await expect(foto(page)).toHaveCount(0);
    pedidas.length = 0;
    await page.reload();
    await page.getByRole('textbox', { name: /Buscar/ }).first().fill('foto adulto');
    await expect(page.getByRole('button', { name: /Agregar Foto Adulto Perro/ })).toBeVisible();
    expect(pedidas).toEqual([]);
    // El mismo usuario en otro equipo las sigue viendo
    const g = await otro.newPage();
    await iniciarSesionUI(g);
    await irAPantalla(g, 'vender');
    await g.getByRole('textbox', { name: /Buscar/ }).first().fill('foto adulto');
    await expect(foto(g)).toHaveCount(1);
  } finally {
    await otro.close();
    await apiAdmin(`/api/productos/${p.id}`, { method: 'DELETE' });
  }
});

test('la foto de un producto se achica en el equipo antes de subirla', async ({ page }) => {
  await iniciarSesionUI(page);
  // Una foto como las del celular: 4000×3000 con detalle
  const original = Buffer.from(await page.evaluate(async () => {
    const c = Object.assign(document.createElement('canvas'), { width: 4000, height: 3000 });
    const x = c.getContext('2d');
    for (let i = 0; i < 6000; i += 1) { x.fillStyle = `hsl(${(i * 47) % 360} 70% 50%)`; x.fillRect((i * 997) % 4000, (i * 613) % 3000, 90, 60); }
    const b = await new Promise((r) => { c.toBlob(r, 'image/jpeg', 0.95); });
    return [...new Uint8Array(await b.arrayBuffer())];
  }));
  await irAPantalla(page, 'productos');
  await page.getByRole('button', { name: 'Nuevo', exact: true }).click();
  const hoja = page.locator('dialog[open]');
  await hoja.getByLabel('Nombre').fill('Foto Pesada');
  await hoja.getByLabel('Precio renglón 1').fill('100');
  await hoja.locator('input[type="file"]').first().setInputFiles({ name: 'celu.jpg', mimeType: 'image/jpeg', buffer: original });
  const [pedido] = await Promise.all([
    page.waitForRequest((r) => r.url().endsWith('/api/productos') && r.method() === 'POST'),
    hoja.getByRole('button', { name: 'Guardar', exact: true }).click(),
  ]);
  const respuesta = await (await pedido.response()).json();
  try {
    const subido = Number((await pedido.allHeaders())['content-length']);
    expect(original.length).toBeGreaterThan(1_000_000);
    expect(subido).toBeLessThan(original.length / 5);
    expect(respuesta.imgUrlProducto).toMatch(/\.webp$/);
  } finally {
    await apiAdmin(`/api/productos/${respuesta.id}`, { method: 'DELETE' });
  }
});
