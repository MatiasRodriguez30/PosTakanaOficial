import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { apiAdmin, iniciarSesionUI, irAPantalla } from './helpers.mjs';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC', 'base64');
const NRO = 'c'.repeat(32);

// La IA va simulada: acá se prueba la pantalla. El resto del POS es el de verdad.
const simular = async (page, respuestas, activa = 'agy') => {
  const mandados = [];
  const prov = (id, nombre) => ({ id, nombre, cobra: false, enHoraPico: false, modelo: 'm', modeloSugerido: 'm', tieneClave: true, claveDelServidor: false, llevaClave: id !== 'agy' });
  await page.route('**/api/ia', (r) => r.fulfill({ json: { activa, proveedores: [prov('agy', 'Antigravity (agy)'), prov('gemini', 'Gemini (Google)')] } }));
  await page.route('**/api/ai/charla', (r) => { mandados.push(r.request().postDataBuffer().toString('latin1')); return r.fulfill({ status: 202, json: { id: NRO } }); });
  await page.route(`**/api/ai/charla/${NRO}`, (r) => (r.request().method() === 'DELETE' ? r.fulfill({ json: { ok: true } }) : r.fulfill({ json: { estado: 'trabajando', paso: 'Pensando…', respuesta: null, error: null, ...(respuestas.length > 1 ? respuestas.shift() : respuestas[0]) } })));
  await page.route('**/static/uploads/borradores/*', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  return mandados;
};
const auditar = async (page, cual) => {
  for (const oscuro of [false, true]) {
    await page.evaluate((o) => document.documentElement.classList.toggle('dark', o), oscuro);
    await page.waitForTimeout(200);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect.soft(violations.filter((v) => ['serious', 'critical'].includes(v.impact)).flatMap((v) => v.nodes.map((n) => `${v.id} ${n.target.join(' ')}`)), cual).toEqual([]);
  }
  await page.evaluate(() => document.documentElement.classList.remove('dark'));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
};

test('asistente: pega una foto, sube un PDF, se va a Vender, vuelve y crea el producto', async ({ page }) => {
  const kilo = (await apiAdmin('/api/presentaciones')).find((t) => t.nombreTipoPresentacion === '15kg').codTipoPresentacion;
  const mandados = await simular(page, [{ paso: 'Mirando lo que mandaste…' }, { paso: 'Mirando lo que mandaste…' }, { estado: 'listo', respuesta: { accion: 'crear', respuesta: 'Revisá los datos y confirmá.', propuestas: [
    { tipo: 'crear', nombre: 'Zzz Vagoneta', categorias: [], presentaciones: [{ codTipoPresentacion: kilo, nombreTipo: '15kg', precio: 0, precioAnterior: null, sku: null, estado: 'nueva' }], foto: `/static/uploads/borradores/${NRO}.webp`, fotoCreada: true },
    { tipo: 'crear', nombre: 'Zzz Otro', categorias: [], presentaciones: [{ codTipoPresentacion: kilo, nombreTipo: '15kg', precio: 0, precioAnterior: null, sku: null, estado: 'nueva' }] },
  ] } }]);
  await iniciarSesionUI(page);
  await irAPantalla(page, 'asistente');
  await auditar(page, 'vacío');
  const texto = page.getByLabel('Mensaje para el asistente');
  await texto.evaluate((el, b64) => {
    const d = new DataTransfer();
    d.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'image.png', { type: 'image/png' }));
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true }));
  }, PNG.toString('base64'));
  await page.getByLabel('Agregar fotos o archivos').click();
  const elegir = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Subir fotos o archivos' }).click();
  await (await elegir).setFiles([{ name: 'lista.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') }]);
  await expect(page.getByRole('list', { name: 'Archivos para mandar' }).getByRole('listitem')).toHaveCount(2);
  await auditar(page, 'con archivos');
  await page.getByLabel('Cuánto piensa').selectOption('medium');
  await texto.fill('Creá este producto');
  await texto.press('Enter');
  await expect(page.getByText('Mirando lo que mandaste…')).toBeVisible();
  await irAPantalla(page, 'vender');
  await page.waitForTimeout(3500);
  await irAPantalla(page, 'asistente');
  await expect(page.getByText('2 cambios para revisar, 2 sin confirmar')).toBeVisible();
  expect(mandados).toHaveLength(1);
  for (const x of ['name="esfuerzo"\r\n\r\nmedium', 'filename="lista.pdf"', 'filename="image.png"']) expect(mandados[0]).toContain(x);
  await expect(page.getByText(/Imagen creada con IA/)).toBeVisible();
  await auditar(page, 'con propuestas');
  // La foto simulada no existe en el servidor: se crea sin ella
  await page.getByLabel('Usar esta foto').uncheck();
  let creado;
  try {
    await page.getByRole('button', { name: /Confirmar|Crear|Guardar/ }).first().click();
    await expect(page.getByText('2 cambios para revisar, 1 sin confirmar')).toBeVisible();
    creado = (await apiAdmin('/api/productos')).find((p) => p.nombre === 'Zzz Vagoneta');
    expect(creado.presentaciones[0].precio).toBe(0);
    expect((await apiAdmin('/api/productos')).some((p) => p.nombre === 'Zzz Otro')).toBe(false);
  } finally {
    if (creado) await apiAdmin(`/api/productos/${creado.id}`, { method: 'DELETE' });
  }
  await page.getByRole('button', { name: 'Charla nueva' }).click();
  await expect(page.getByText('¿Qué necesitás?')).toBeVisible();
});

test('asistente: si agy falla avisa y ofrece Gemini; frenar deja seguir', async ({ page }) => {
  const mandados = await simular(page, [{ estado: 'error', error: 'Antigravity llegó al límite de uso de tu cuenta' }, { paso: 'Pensando…' }]);
  await iniciarSesionUI(page);
  await irAPantalla(page, 'asistente');
  await page.getByLabel('Mensaje para el asistente').fill('hola');
  await page.getByRole('button', { name: 'Enviar' }).click();
  await expect(page.getByText(/llegó al límite/)).toBeVisible();
  await page.getByRole('button', { name: 'Probar con Gemini' }).click();
  await expect(page.getByRole('button', { name: 'Frenar' })).toBeVisible();
  expect(mandados[1]).toContain('name="con"\r\n\r\ngemini');
  await page.getByRole('button', { name: 'Frenar' }).click();
  await expect(page.getByRole('button', { name: 'Enviar' })).toBeVisible();
});
