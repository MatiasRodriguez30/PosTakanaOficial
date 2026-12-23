import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { apiAdmin, iniciarSesionUI, irAPantalla } from './helpers.mjs';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC', 'base64');
const NRO = 'c'.repeat(32);

// La IA va simulada: acá se prueba la pantalla. El resto del POS es el de verdad.
const simular = async (page, respuestas, activa = 'agy') => {
  const mandados = [];
  const prov = (id, nombre) => ({ id, nombre, cobra: false, enHoraPico: false, modelo: 'm', modeloSugerido: 'm', tieneClave: true, claveDelServidor: false, llevaClave: id !== 'agy' });
  await page.route('**/api/ia', (r) => r.fulfill({ json: { activa, proveedores: [prov('agy', 'Antigravity (agy)'), prov('agy2', 'Antigravity 2 (agy2)'), prov('gemini', 'Gemini (Google)')] } }));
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

test('asistente: cambia una tarjeta sin confirmar con una categoría nueva, y hace una ficha', async ({ page }) => {
  const kilo = (await apiAdmin('/api/presentaciones')).find((t) => t.nombreTipoPresentacion === '15kg').codTipoPresentacion;
  const marca = `Zzz ${Date.now()}`;
  const base = { tipo: 'crear', nombre: `${marca} conservadora`, categorias: [], categoriasNuevas: [], presentaciones: [{ codTipoPresentacion: kilo, nombreTipo: '15kg', precio: 100, precioAnterior: null, sku: null, estado: 'nueva' }] };
  const lista = (...propuestas) => ({ estado: 'listo', respuesta: { accion: 'crear', respuesta: 'Revisá.', propuestas } });
  const mandados = await simular(page, [lista(base), lista({ ...base, categoriasNuevas: [`${marca} A`], reemplaza: 1, presentaciones: [{ ...base.presentaciones[0], precio: 60000 }] }),
    lista({ tipo: 'ficha', entidad: 'categoria', titulo: 'categoría', op: 'crear', id: null, nombre: `${marca} C`, campos: [{ clave: 'nombreCategoria', etiqueta: 'Nombre', tipo: 'texto', obligatorio: true, valor: `${marca} C`, antes: null }], aviso: null, metodo: 'POST', ruta: '/api/categorias' })]);
  await iniciarSesionUI(page);
  await irAPantalla(page, 'asistente');
  const pedir = async (t) => { await page.getByLabel('Mensaje para el asistente').fill(t); await page.getByRole('button', { name: 'Enviar' }).click(); };
  await pedir('creá esto');
  await page.getByLabel('Precio').fill('60000');
  await pedir('armá una categoría y dásela');
  await expect(page.getByText('Reemplazada por la tarjeta de más abajo.')).toBeVisible();
  expect(mandados[1]).toContain('"precio":60000');
  await expect(page.getByRole('button', { name: 'Confirmar y crear' })).toHaveCount(1);
  await page.getByRole('button', { name: 'Nueva categoría' }).click();
  await page.getByLabel('Nombre de la categoría nueva').fill(`${marca} B`);
  await page.getByLabel('Nombre de la categoría nueva').press('Enter');
  await expect(page.getByRole('button', { name: `${marca} B (nueva)` })).toHaveAttribute('aria-pressed', 'true');
  await auditar(page, 'categoría nueva');
  try {
    await page.getByRole('button', { name: 'Confirmar y crear' }).click();
    await expect(page.getByText(/creado correctamente/)).toBeVisible();
    const p = (await apiAdmin('/api/productos')).find((x) => x.nombre === base.nombre);
    expect(p.categorias_asociadas.map((c) => c.categoria.nombreCategoria).sort()).toEqual([`${marca} A`, `${marca} B`]);
    expect(p.presentaciones[0].precio).toBe(60000);
    await pedir('creá la categoría C');
    const ficha = page.getByRole('region', { name: 'Crear categoría' });
    await ficha.getByLabel('Nombre').fill('');
    await ficha.getByRole('button', { name: 'Confirmar y crear' }).click();
    await expect(ficha.getByRole('alert')).toHaveText(/Falta completar: Nombre/);
    await auditar(page, 'ficha');
    await ficha.getByLabel('Nombre').fill(`${marca} D`);
    await ficha.getByRole('button', { name: 'Confirmar y crear' }).click();
    await expect(page.getByText(`Categoría «${marca} D»: alta hecha.`)).toBeVisible();
  } finally {
    for (const p of (await apiAdmin('/api/productos')).filter((x) => x.nombre.startsWith(marca))) await apiAdmin(`/api/productos/${p.id}`, { method: 'DELETE' });
    const cats = (await apiAdmin('/api/categorias')).filter((c) => c.nombreCategoria.startsWith(marca));
    for (const c of cats) await apiAdmin(`/api/categorias/${c.codCategoria}`, { method: 'DELETE' });
    expect(cats).toHaveLength(3);
  }
});

test('lo que se confirma en el asistente o se crea en Ajustes se ve en Productos sin recargar', async ({ page }) => {
  const kilo = (await apiAdmin('/api/presentaciones')).find((t) => t.nombreTipoPresentacion === '15kg').codTipoPresentacion;
  const marca = `Zzz ${Date.now()}`;
  const pres = (precio, precioAnterior, estado) => [{ codTipoPresentacion: kilo, nombreTipo: '15kg', precio, precioAnterior, sku: null, estado }];
  const respuestas = [{ estado: 'listo', respuesta: { accion: 'crear', respuesta: 'Revisá.', propuestas: [{ tipo: 'crear', nombre: marca, categorias: [], categoriasNuevas: [], presentaciones: pres(100, null, 'nueva') }] } }, {}];
  await simular(page, respuestas);
  await iniciarSesionUI(page);
  const buscar = async () => { await irAPantalla(page, 'productos'); const b = page.getByRole('searchbox').or(page.getByPlaceholder(/Buscar/)).first(); await b.fill(marca); };
  let cat;
  try {
    await buscar();
    await expect(page.getByText(marca, { exact: true })).toHaveCount(0);
    const pedir = async (t, boton) => { await irAPantalla(page, 'asistente'); await page.getByLabel('Mensaje para el asistente').fill(t); await page.getByRole('button', { name: 'Enviar' }).click(); await page.getByRole('button', { name: boton }).click(); await expect(page.getByText(/correctamente/).last()).toBeVisible(); };
    await pedir('creá', 'Confirmar y crear');
    await buscar();
    await expect(page.getByText(marca, { exact: true }).filter({ visible: true }).first()).toBeVisible();
    const { id } = (await apiAdmin('/api/productos')).find((x) => x.nombre === marca);
    respuestas[0] = { estado: 'listo', respuesta: { accion: 'modificar', respuesta: 'Revisá.', propuestas: [{ tipo: 'modificar', idProducto: id, nombre: marca, nombreAnterior: marca, categorias: [], categoriasAnteriores: [], categoriasNuevas: [], presentaciones: pres(77123, 100, 'modificada') }] } };
    await pedir('cambiá el precio', 'Confirmar cambios');
    await buscar();
    await expect(page.getByText(/77\.123/).filter({ visible: true }).first()).toBeVisible();
    // Ajustes usa las rutas de siempre: después de guardar pide el catálogo de nuevo
    const pedidos = [];
    page.on('request', (r) => { if (r.method() === 'GET' && r.url().endsWith('/api/productos')) pedidos.push(r.url()); });
    await irAPantalla(page, 'ajustes');
    await page.getByRole('tab', { name: /Categor|Catálogo/ }).first().click();
    await page.getByRole('button', { name: /Nueva|Agregar/ }).first().click();
    await page.getByRole('dialog').or(page.locator('form')).last().getByRole('textbox').first().fill(`${marca} cat`);
    await page.getByRole('button', { name: /Guardar|Crear/ }).last().click();
    await expect.poll(async () => { cat = (await apiAdmin('/api/categorias')).find((c) => c.nombreCategoria === `${marca} cat`); return Boolean(cat); }).toBe(true);
    await expect.poll(() => pedidos.length).toBeGreaterThan(0);
  } finally {
    for (const p of (await apiAdmin('/api/productos')).filter((x) => x.nombre === marca)) await apiAdmin(`/api/productos/${p.id}`, { method: 'DELETE' });
    if (cat) await apiAdmin(`/api/categorias/${cat.codCategoria}`, { method: 'DELETE' });
  }
});

test('la charla sobrevive a recargar, con fotos, ediciones y pedidos en marcha, y al cerrar sesión deja de verse', async ({ page }) => {
  const kilo = (await apiAdmin('/api/presentaciones')).find((t) => t.nombreTipoPresentacion === '15kg').codTipoPresentacion;
  const pres = [{ codTipoPresentacion: kilo, nombreTipo: '15kg', precio: 100, precioAnterior: null, sku: null, estado: 'nueva' }];
  const respuestas = [{ estado: 'listo', respuesta: { accion: 'crear', respuesta: 'Revisá la primera.', propuestas: [{ tipo: 'crear', nombre: 'Zzz Recarga', categorias: [], categoriasNuevas: [], presentaciones: pres }] } }];
  const mandados = await simular(page, respuestas);
  await iniciarSesionUI(page);
  await irAPantalla(page, 'asistente');
  const texto = page.getByLabel('Mensaje para el asistente');
  const recargar = async () => { await page.waitForTimeout(400); await page.reload({ waitUntil: 'networkidle' }); };
  await texto.evaluate(async (el) => {
    const cv = Object.assign(document.createElement('canvas'), { width: 300, height: 200 }); cv.getContext('2d').fillRect(20, 20, 90, 90);
    const d = new DataTransfer(); d.items.add(new File([await new Promise((r) => { cv.toBlob(r); })], 'bolsa.png', { type: 'image/png' }));
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true }));
  });
  await texto.fill('creá esto'); await texto.press('Enter');
  await expect(page.getByText('Revisá la primera.')).toBeVisible();
  const ancho = () => page.getByRole('list', { name: 'Archivos mandados' }).locator('img').evaluate((i) => i.naturalWidth);
  await expect.poll(ancho, 'antes de recargar').toBeGreaterThan(0);
  await page.getByLabel('Precio').fill('60000');
  await page.getByRole('button', { name: 'Nueva categoría' }).click();
  await page.getByLabel('Nombre de la categoría nueva').fill('Zzz Cat'); await page.getByLabel('Nombre de la categoría nueva').press('Enter');
  await recargar();
  await expect(page.getByText('creá esto')).toBeVisible();
  await expect(page.getByLabel('Precio')).toHaveValue('60000');
  await expect(page.getByRole('button', { name: 'Zzz Cat (nueva)' })).toBeVisible();
  await expect.poll(ancho, 'después de recargar').toBeGreaterThan(0);

  // Recarga con un pedido en marcha: no se manda otra vez, se sigue esperando y reemplaza la tarjeta
  respuestas[0] = { paso: 'Mirando lo que mandaste…' };
  await texto.fill('cambiale el nombre'); await texto.press('Enter');
  await expect(page.getByText('Mirando lo que mandaste…')).toBeVisible();
  await recargar();
  await expect(page.getByText('Mirando lo que mandaste…')).toBeVisible();
  respuestas[0] = { estado: 'listo', respuesta: { accion: 'crear', respuesta: 'Revisá la segunda.', propuestas: [{ tipo: 'crear', nombre: 'Zzz Otro', categorias: [], categoriasNuevas: [], presentaciones: pres, reemplaza: 1 }] } };
  await expect(page.getByText('Revisá la segunda.')).toHaveCount(1);
  await expect(page.getByText('Reemplazada por la tarjeta de más abajo.')).toBeVisible();
  expect(mandados).toHaveLength(2);
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await recargar();
  await expect(page.getByText('Revisá la segunda.')).toHaveCount(1);
  await expect(page.getByText(/Acción cancelada/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Confirmar y crear' })).toHaveCount(0);

  // Al cerrar sesión no queda a la vista
  if (!(await page.getByRole('button', { name: 'Cerrar sesión' }).first().isVisible())) await page.getByRole('button', { name: 'Más' }).click();
  await page.getByRole('button', { name: 'Cerrar sesión' }).filter({ visible: true }).first().click();
  await iniciarSesionUI(page);
  await irAPantalla(page, 'asistente');
  await expect(page.getByText('¿Qué necesitás?')).toBeVisible();
  await expect(page.getByText('Revisá la segunda.')).toHaveCount(0);
});

test('chats anteriores: se listan, se reabren con lo editado, siguen su pedido, se borran y son de cada uno', async ({ page }) => {
  const kilo = (await apiAdmin('/api/presentaciones')).find((t) => t.nombreTipoPresentacion === '15kg').codTipoPresentacion;
  const respuestas = [{ estado: 'listo', respuesta: { accion: 'crear', respuesta: 'Revisá la tarjeta.', propuestas: [{ tipo: 'crear', nombre: 'Zzz Chats', categorias: [], categoriasNuevas: [], presentaciones: [{ codTipoPresentacion: kilo, nombreTipo: '15kg', precio: 100, precioAnterior: null, sku: null, estado: 'nueva' }] }] } }];
  const mandados = await simular(page, respuestas);
  await iniciarSesionUI(page);
  await irAPantalla(page, 'asistente');
  const texto = page.getByLabel('Mensaje para el asistente');
  const chats = page.getByRole('button', { name: 'Chats', exact: true });
  const hoja = page.getByRole('dialog', { name: 'Chats anteriores' });
  const filas = hoja.getByRole('listitem');
  await chats.click();
  await expect(hoja.getByText(/Todavía no hay chats/)).toBeVisible();
  await hoja.getByRole('button', { name: 'Cerrar' }).click();

  await texto.fill('primer chat'); await texto.press('Enter');
  await expect(page.getByText('Revisá la tarjeta.')).toBeVisible();
  await page.getByLabel('Precio').fill('70000');
  await page.getByRole('button', { name: 'Charla nueva' }).click();
  await expect(page.getByText('¿Qué necesitás?')).toBeVisible();

  // El segundo queda con un pedido en marcha y se vuelve al primero
  respuestas[0] = { paso: 'Buscando…' };
  await texto.fill('segundo chat'); await texto.press('Enter');
  await expect(page.getByText('Buscando…')).toBeVisible();
  await chats.click();
  await expect(filas).toHaveCount(2);
  await expect(filas.nth(0)).toContainText('segundo chat');
  await expect(filas.nth(0)).toContainText(/Abierto ahora.*esperando respuesta/);
  await expect(filas.nth(1)).toContainText('1 sin confirmar');
  await auditar(page, 'chats anteriores');
  await filas.nth(1).getByRole('button', { name: /^primer chat/ }).click();
  await expect(hoja).toHaveCount(0);
  await expect(page.getByLabel('Precio')).toHaveValue('70000');
  await expect(page.getByText('Buscando…')).toHaveCount(0);

  // Al volver al segundo, la respuesta llega una sola vez y sin mandar de nuevo
  respuestas[0] = { estado: 'listo', respuesta: { accion: 'consulta', respuesta: 'Vendiste mucho.' } };
  await chats.click();
  await filas.filter({ hasText: 'segundo chat' }).getByRole('button', { name: /^segundo chat/ }).click();
  await expect(page.getByText('Vendiste mucho.')).toHaveCount(1);
  expect(mandados).toHaveLength(2);
  await page.waitForTimeout(400);
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.getByText('Vendiste mucho.')).toHaveCount(1);

  // Borrar pide confirmación, y borrar el abierto deja la pantalla vacía
  await chats.click();
  await filas.nth(0).getByRole('button', { name: 'Borrar segundo chat' }).click();
  await filas.nth(0).getByRole('button', { name: 'No', exact: true }).click();
  await expect(filas).toHaveCount(2);
  await filas.nth(0).getByRole('button', { name: 'Borrar segundo chat' }).click();
  await filas.nth(0).getByRole('button', { name: 'Borrar', exact: true }).click();
  await expect(filas).toHaveCount(1);
  await hoja.getByRole('button', { name: 'Cerrar' }).click();
  await expect(page.getByText('¿Qué necesitás?')).toBeVisible();

  // Son de quien los escribió
  await page.evaluate(() => localStorage.setItem('TAKANA_USERNAME', 'otra-persona'));
  await chats.click();
  await expect(hoja.getByText(/Todavía no hay chats/)).toBeVisible();
  await hoja.getByRole('button', { name: 'Cerrar' }).click();
  await page.evaluate(() => localStorage.setItem('TAKANA_USERNAME', 'e2e-admin'));
  await chats.click();
  await expect(filas).toHaveCount(1);
});

test('el chat guardado por la versión anterior pasa a la lista', async ({ page }) => {
  await simular(page, [{ paso: 'Pensando…' }]);
  await iniciarSesionUI(page);
  await page.evaluate(() => new Promise((ok, mal) => {
    const r = indexedDB.open('takana-asistente', 1);
    r.onerror = mal;
    r.onupgradeneeded = () => r.result.createObjectStore('charlas');
    r.onsuccess = () => { const t = r.result.transaction('charlas', 'readwrite'); t.objectStore('charlas').put({ id: 'a'.repeat(32), usuario: 'e2e-admin', mensajes: [{ id: '1', rol: 'user', texto: 'de antes' }], pedido: null }, 'charla'); t.oncomplete = () => { r.result.close(); ok(); }; };
  }));
  await irAPantalla(page, 'asistente');
  await expect(page.getByText('de antes')).toBeVisible();
  await page.getByRole('button', { name: 'Chats', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Chats anteriores' }).getByRole('button', { name: /^de antes/ })).toBeVisible();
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

test('asistente: con una cuenta al límite se repite con la otra, y agy2 se elige en Ajustes', async ({ page }) => {
  const mandados = await simular(page, [{ estado: 'error', error: 'Antigravity llegó al límite de uso de tu cuenta' }, { estado: 'listo', respuesta: { accion: 'consulta', respuesta: 'Con la segunda.' } }]);
  let guardado = null;
  await page.route('**/api/ia/*/modelos', (r) => r.fulfill({ json: r.request().url().includes('agy2') ? [{ id: 'gemini-helium-low', nombre: 'Gemini Helium' }] : [{ id: 'gemini-4-neon-low', nombre: 'Gemini Neon' }] }));
  await iniciarSesionUI(page);
  await irAPantalla(page, 'asistente');
  await page.getByLabel('Mensaje para el asistente').fill('hola'); await page.getByLabel('Mensaje para el asistente').press('Enter');
  await expect(page.getByRole('button', { name: 'Probar con Antigravity', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Probar con Antigravity 2' }).click();
  await expect(page.getByText('Con la segunda.')).toBeVisible();
  expect(mandados[1]).toContain('name="con"\r\n\r\nagy2');

  const prov = (id, nombre, modelo) => ({ id, nombre, cobra: false, enHoraPico: false, modelo, modeloSugerido: modelo, tieneClave: true, claveDelServidor: true, llevaClave: false });
  await page.route('**/api/ia', (r) => { if (r.request().method() === 'PUT') guardado = r.request().postDataJSON(); return r.fulfill({ json: { activa: guardado?.activa || 'agy', proveedores: [prov('agy', 'Antigravity (agy)', 'gemini-4-neon-low'), prov('agy2', 'Antigravity 2 (agy2)', 'gemini-helium-low')] } }); });
  await irAPantalla(page, 'ajustes');
  await page.getByRole('tab', { name: 'IA', exact: true }).click();
  await expect(page.getByLabel('Modelo de Antigravity 2 (agy2)').locator('option:checked')).toContainText('Helium');
  await expect(page.getByLabel('Modelo de Antigravity (agy)').locator('option:checked')).toContainText('Neon');
  await page.getByRole('radio', { name: /Antigravity 2/ }).check();
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('radio', { name: /Antigravity 2.*En uso ahora/ })).toBeChecked();
  expect(guardado.activa).toBe('agy2');
  await auditar(page, 'ajustes con dos cuentas');
});

test('asistente: la foto de la charla se amplía, se mueve y se cierra', async ({ page }, info) => {
  await simular(page, [{ estado: 'listo', respuesta: { accion: 'responder', respuesta: 'Se ve una lista.' } }]);
  await iniciarSesionUI(page);
  await irAPantalla(page, 'asistente');
  await page.getByLabel('Mensaje para el asistente').evaluate(async (el) => {
    const c = Object.assign(document.createElement('canvas'), { width: 1600, height: 1000 });
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 1600, 1000); x.fillStyle = '#111'; x.font = '40px sans-serif';
    for (let i = 1; i < 20; i += 1) x.fillText(`Renglón ${i} de la lista de ventas`, 60, i * 50);
    const d = new DataTransfer(); d.items.add(new File([await new Promise((r) => { c.toBlob(r); })], 'ventas.png', { type: 'image/png' }));
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true }));
  });
  await page.getByRole('button', { name: 'Enviar' }).click();
  await expect(page.getByText('Se ve una lista.')).toBeVisible();
  const abrir = page.getByRole('list', { name: 'Archivos mandados' }).getByRole('button', { name: 'Ampliar ventas.png' });
  const visor = page.getByRole('dialog', { name: 'ventas.png' });
  const foto = visor.getByAltText('ventas.png');
  await abrir.click();
  await expect(visor).toBeVisible();
  const chica = await foto.boundingBox();
  const cx = chica.x + chica.width / 2; const cy = chica.y + chica.height / 2;
  await auditar(page, 'visor');

  await page.mouse.click(cx, cy);
  await expect.poll(async () => Math.round((await foto.boundingBox()).width / chica.width * 10)).toBe(25);
  const grande = await foto.boundingBox();
  await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx - 60, cy, { steps: 6 }); await page.mouse.up();
  await expect.poll(async () => (await foto.boundingBox()).x - grande.x).toBeLessThan(-40);
  await expect(visor).toBeVisible();
  await page.mouse.click(cx, cy);
  await expect.poll(async () => Math.round((await foto.boundingBox()).width)).toBe(Math.round(chica.width));

  await page.mouse.wheel(0, -100);
  await expect.poll(async () => (await foto.boundingBox()).width).toBeGreaterThan(chica.width);
  await visor.getByRole('button', { name: 'Alejar' }).click();
  await visor.getByRole('button', { name: 'Acercar' }).click();
  const antes = (await foto.boundingBox()).width;
  const cdp = await page.context().newCDPSession(page);
  const dedos = (type, s) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: s ? [{ x: cx - s, y: cy, id: 1 }, { x: cx + s, y: cy, id: 2 }] : [] });
  await dedos('touchStart', 40); for (const s of [50, 60, 70, 80]) await dedos('touchMove', s); await dedos('touchEnd');
  await expect.poll(async () => (await foto.boundingBox()).width / antes).toBeGreaterThan(1.6);
  await expect(visor).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(visor).toBeHidden();
  await expect(abrir).toBeFocused();
  await page.keyboard.press('Enter');
  await visor.getByRole('button', { name: 'Cerrar' }).click();
  await expect(visor).toBeHidden();
});

test('ajustes: el modelo de Antigravity se elige de una lista, y si no llega se escribe', async ({ page }) => {
  await simular(page, [{}]);
  let guardado;
  const prov = (modelo) => ({ activa: 'agy', proveedores: [{ id: 'agy', nombre: 'Antigravity (agy)', cobra: false, enHoraPico: false, modelo, modeloSugerido: 'gemini-4-neon-low', tieneClave: true, claveDelServidor: false, llevaClave: false }] });
  await page.route('**/api/ia', (r) => { if (r.request().method() === 'PUT') guardado = r.request().postDataJSON(); return r.fulfill({ json: prov(guardado?.modelos.agy ?? 'gemini-4-neon-high') }); });
  let anda = true;
  await page.route('**/api/ia/agy/modelos', (r) => (anda ? r.fulfill({ json: [{ id: 'gemini-4-neon-low', nombre: 'Gemini Neon' }, { id: 'claude-opus-5-5-low', nombre: 'Claude Opus 5.5' }] }) : r.fulfill({ status: 503, json: { detail: 'x' } })));
  await iniciarSesionUI(page);
  await irAPantalla(page, 'ajustes');
  await page.getByRole('tab', { name: 'IA', exact: true }).click();
  const modelo = page.getByLabel('Modelo de Antigravity (agy)');
  await expect(modelo.locator('option')).toHaveText(['Gemini Neon (recomendado)', 'Claude Opus 5.5']);
  await expect(modelo).toHaveValue('gemini-4-neon-low');
  await expect(page.getByRole('button', { name: 'Guardar' })).toBeDisabled();
  await auditar(page, 'modelos');
  await modelo.selectOption({ label: 'Claude Opus 5.5' });
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect.poll(() => guardado?.modelos.agy).toBe('claude-opus-5-5-low');
  await expect(modelo).toHaveValue('claude-opus-5-5-low');
  anda = false;
  await page.reload();
  await irAPantalla(page, 'ajustes');
  await page.getByRole('tab', { name: 'IA', exact: true }).click();
  await expect(modelo).toHaveJSProperty('tagName', 'INPUT');
  await expect(modelo).toHaveValue('claude-opus-5-5-low');
});
