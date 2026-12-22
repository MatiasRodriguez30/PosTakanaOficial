import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { apiAdmin, iniciarSesionUI, irAPantalla } from './helpers.mjs';

// PNG válido mínimo (1x1 rojo) para probar subida y achicado en el navegador real
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC',
  'base64'
);

const MODULOS = ['stock', 'lugares'];
const configurarModulos = async (activo) => {
  for (const m of activo ? MODULOS : [...MODULOS].reverse()) {
    await apiAdmin(`/api/modulos/${m}`, {
      method: 'PUT',
      body: JSON.stringify({ activo }),
    });
  }
};

const auditar = async (page, nombre) => {
  for (const oscuro of [false, true]) {
    await page.evaluate((o) => document.documentElement.classList.toggle('dark', o), oscuro);
    await page.waitForTimeout(200);
    const { violations } = await new AxeBuilder({ page }).analyze();
    const graves = violations
      .filter((v) => ['serious', 'critical'].includes(v.impact))
      .flatMap((v) =>
        v.nodes.map((n) => `${v.id} ${n.target.join(' ')} :: ${n.failureSummary.split('\n')[1]}`)
      );
    expect.soft(graves, `${nombre} (${oscuro ? 'oscuro' : 'claro'})`).toEqual([]);
  }
  await page.evaluate(() => document.documentElement.classList.remove('dark'));
};

test.describe('Dónde está la bolsa (D2)', () => {
  test.beforeAll(() => configurarModulos(true));
  test.afterAll(() => configurarModulos(false));

  test('flujo completo: sacar fotos con IA simulada, revisar, filtrar Sólo en Casa, traer al negocio, administrar lugares y axe claro/oscuro', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await iniciarSesionUI(page);
    await irAPantalla(page, 'stock');

    await expect(page.getByRole('button', { name: /Sacar fotos/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Lugares$/i })).toBeVisible();

    // Obtener 2 presentaciones reales de la base sembrada
    const stock = await apiAdmin('/api/stock');
    const dogui15 = stock.find((s) => s.producto === 'Dogui Adulto' && s.presentacion === '15kg');
    const sabro10 = stock.find((s) => s.producto === 'Sabrosito Gatito' && s.presentacion === '10kg');
    expect(dogui15).toBeTruthy();
    expect(sabro10).toBeTruthy();

    // Interceptar /analizar con respuesta fija (incluye 1 ítem de baja confianza y 1 duda)
    await page.route('**/api/lugares/*/analizar', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          items: [
            {
              idProductoTipoPresentacion: dogui15.idProductoTipoPresentacion,
              id: dogui15.idProductoTipoPresentacion,
              idProducto: dogui15.idProducto,
              producto: dogui15.producto,
              presentacion: dogui15.presentacion,
              cantidad: 3,
              confianza: 0.94,
              foto: 0,
            },
            {
              idProductoTipoPresentacion: sabro10.idProductoTipoPresentacion,
              id: sabro10.idProductoTipoPresentacion,
              idProducto: sabro10.idProducto,
              producto: sabro10.producto,
              presentacion: sabro10.presentacion,
              cantidad: 2,
              confianza: 0.45,
              foto: 0,
            },
          ],
          dudas: ['Bolsa en el fondo sin etiqueta visible'],
          fotos: [],
        }),
      });
    });

    const hoja = page.locator('dialog[open]');

    // 1) Abrir hoja de fotos, elegir Casa y adjuntar foto
    await page.getByRole('button', { name: /Sacar fotos/i }).click();
    await expect(hoja).toBeVisible();
    await auditar(page, 'hoja fotos paso 1');

    await hoja.getByRole('radio', { name: 'Casa' }).click();
    await hoja.locator('input[type="file"][multiple]').setInputFiles({
      name: 'casa-estante.png',
      mimeType: 'image/png',
      buffer: PNG_1X1,
    });
    await expect(hoja.getByAltText('Foto 1')).toBeVisible();

    // 2) Reconocer -> confianza < 0.6 aparece primero con "Revisá" + dudas visibles
    await hoja.getByRole('button', { name: /Reconocer \(1\)/i }).click();
    await expect(hoja.getByText('Revisá', { exact: true })).toBeVisible();
    await expect(hoja.getByText('Bolsa en el fondo sin etiqueta visible')).toBeVisible();

    const primeros = hoja.getByRole('list', { name: /Productos a revisar/i }).locator('li');
    await expect(primeros.nth(0)).toContainText('Sabrosito Gatito');
    await expect(primeros.nth(0)).toContainText('Revisá');
    await expect(primeros.nth(1)).toContainText('Dogui Adulto');

    // Ajustar cantidad de Sabrosito (+1 => 3) y tildar revisión completa
    await hoja.getByRole('button', { name: /Sumar 1 a Sabrosito Gatito/i }).click();
    await hoja.getByRole('checkbox').check();
    await auditar(page, 'hoja fotos revisar');

    // 3) Guardar revisión en Casa
    await hoja.getByRole('button', { name: /Guardar en Casa/i }).click();
    await expect(hoja).toHaveCount(0);

    // Verificar existencias en Stock ("Casa 3" + "visto hoy ...")
    await expect(page.getByText('Casa 3').first()).toBeVisible();
    await expect(page.getByRole('button', { name: /visto hoy/i }).first()).toBeVisible();

    // Auditar Stock con lugares en claro y oscuro
    await auditar(page, 'stock con lugares');

    // 4) Filtro "Sólo en Casa"
    await page.getByRole('button', { name: /Sólo en Casa \(2\)/i }).click();
    await expect(page.getByText('Dogui Adulto')).toBeVisible();
    await expect(page.getByText('Sabrosito Gatito')).toBeVisible();
    await expect(page.getByText('Piedritas Sanitarias')).toHaveCount(0);

    // 5) "Traer al negocio" 1 bolsa de Dogui Adulto
    const filaDogui = page
      .locator('.surface-card > div')
      .filter({ hasText: 'Dogui Adulto' })
      .filter({ hasText: '15kg' })
      .first();
    await filaDogui.getByRole('button', { name: /Traer al negocio/i }).click();
    await expect(hoja).toBeVisible();
    await hoja.getByRole('button', { name: /Confirmar traslado/i }).click();
    await expect(hoja).toHaveCount(0);

    // Al volver a Todos, Dogui muestra "Negocio 1 · Casa 2"
    await page.getByRole('button', { name: 'Todos', exact: true }).click();
    await expect(page.getByText('Negocio 1 · Casa 2')).toBeVisible();

    // 6) Tocar "visto hoy ..." abre la hoja de foto
    await page.getByRole('button', { name: /visto hoy/i }).first().click();
    await expect(hoja).toBeVisible();
    await hoja.getByRole('button', { name: 'Cerrar' }).first().click();
    await expect(hoja).toHaveCount(0);

    // 7) Administrar lugares (sólo admin): crear Depósito y darlo de baja
    await page.getByRole('button', { name: /^Lugares$/i }).click();
    await expect(hoja).toBeVisible();
    await auditar(page, 'administrar lugares');
    await hoja.getByLabel(/Nombre del nuevo lugar/i).fill('Depósito');
    await hoja.getByRole('button', { name: /Agregar/i }).click();
    await expect(hoja.getByText('Depósito')).toBeVisible();
    await hoja.getByRole('button', { name: /Dar de baja Depósito/i }).click();
    await expect(hoja.getByText('Depósito')).toHaveCount(0);
    await hoja.getByRole('button', { name: 'Cerrar' }).first().click();
    await expect(hoja).toHaveCount(0);
  });
});
