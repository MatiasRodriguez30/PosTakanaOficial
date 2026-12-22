import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { iniciarSesionUI, irAPantalla, USUARIOS } from './helpers.mjs';

const auditarPantalla = async (page, etiqueta) => {
  const resultado = await new AxeBuilder({ page }).analyze();
  const graves = resultado.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical'
  );
  if (graves.length > 0) {
    const detalle = graves
      .map(
        (v) =>
          `[${v.impact}] ${v.id}: ${v.help}\n` +
          v.nodes.map((n) => `  - ${n.target.join(' ')} :: ${n.failureSummary}`).join('\n')
      )
      .join('\n');
    expect(graves, `Faltas graves/críticas de accesibilidad en ${etiqueta}:\n${detalle}`).toEqual([]);
  }
};

const activarTema = async (page, oscuro) => {
  await page.evaluate((esOscuro) => {
    document.documentElement.classList.toggle('dark', esOscuro);
    localStorage.setItem('TAKANA_THEME', esOscuro ? 'dark' : 'light');
  }, oscuro);
  await page.waitForTimeout(100);
};

test.describe('Accesibilidad (axe-core) en claro y oscuro', () => {
  test('Login sin faltas graves ni críticas en claro y oscuro', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.getByLabel('Usuario').waitFor();

    await activarTema(page, false);
    await auditarPantalla(page, 'Login (claro)');

    await activarTema(page, true);
    await auditarPantalla(page, 'Login (oscuro)');
  });

  test('pantallas principales (Vender, Precios, Ventas, Productos, Ajustes) sin faltas graves ni críticas', async ({
    page,
  }) => {
    await iniciarSesionUI(page, USUARIOS.admin);

    const pantallas = [
      { id: 'vender', esperar: () => page.getByLabel('Buscar producto por nombre, tamaño o código').waitFor() },
      { id: 'precios', esperar: () => page.locator('main').waitFor() },
      { id: 'ventas', esperar: () => page.locator('main').waitFor() },
      { id: 'productos', esperar: () => page.getByRole('heading', { name: 'Productos' }).waitFor() },
      { id: 'ajustes', esperar: () => page.getByRole('heading', { name: 'Ajustes' }).waitFor() },
    ];

    for (const { id, esperar } of pantallas) {
      await irAPantalla(page, id);
      await esperar();
      await page.waitForTimeout(200);

      await activarTema(page, false);
      await auditarPantalla(page, `${id} (claro)`);

      await activarTema(page, true);
      await auditarPantalla(page, `${id} (oscuro)`);
    }
  });
});
