import { test, expect } from '@playwright/test';
import { apiAdmin, iniciarSesionUI, irAPantalla, USUARIOS } from './helpers.mjs';

const textosNavegacion = async (page, projectName) => {
  const nav = page.locator('nav[aria-label="Pantallas"]:visible');
  const textos = await nav.locator('a, button').allInnerTexts();
  if (projectName === 'celular') {
    const btnMas = nav.getByRole('button', { name: 'Más' });
    if ((await btnMas.count()) > 0) {
      await btnMas.click();
      const dialog = page.locator('dialog[open]').last();
      await dialog.waitFor({ state: 'visible' });
      const extra = await dialog.locator('button').allInnerTexts();
      await dialog.getByRole('button', { name: 'Cerrar', exact: true }).click();
      return [...textos, ...extra].map((t) => t.trim());
    }
  }
  return textos.map((t) => t.trim());
};

test.describe('Login, roles y módulos', () => {
  test('admin ve Vender, Precios, Ventas, Productos y Ajustes; módulos apagados no aparecen', async ({
    page,
  }, testInfo) => {
    await iniciarSesionUI(page, USUARIOS.admin);
    const items = await textosNavegacion(page, testInfo.project.name);

    expect(items).toEqual(expect.arrayContaining(['Vender', 'Precios', 'Ventas', 'Productos', 'Ajustes']));
    // Módulos apagados en la semilla (stock, caja, compras) no aparecen
    expect(items).not.toContain('Stock');
    expect(items).not.toContain('Caja');
    expect(items).not.toContain('Compras');
  });

  test('vendedor ve Vender, Precios y Ventas pero no Productos ni Ajustes', async ({
    page,
  }, testInfo) => {
    await iniciarSesionUI(page, USUARIOS.vendedor);
    const items = await textosNavegacion(page, testInfo.project.name);

    expect(items).toEqual(expect.arrayContaining(['Vender', 'Precios', 'Ventas']));
    expect(items).not.toContain('Productos');
    expect(items).not.toContain('Ajustes');

    // Si intenta entrar a mano a #/productos, cae en una pantalla permitida (Vender)
    await irAPantalla(page, 'productos');
    await expect(page.getByRole('heading', { name: 'Productos' })).toHaveCount(0);
    await expect(page.getByLabel('Buscar producto por nombre, tamaño o código')).toBeVisible();
  });

  test('invitado sólo puede ver Precios y no puede vender ni entrar a mano por URL', async ({
    page,
  }, testInfo) => {
    await iniciarSesionUI(page, USUARIOS.invitado);
    const items = await textosNavegacion(page, testInfo.project.name);

    expect(items).toContain('Precios');
    expect(items).not.toContain('Vender');
    expect(items).not.toContain('Productos');
    expect(items).not.toContain('Ajustes');

    // Intenta entrar a mano a #/vender y #/productos -> sigue en Precios, sin botón Cobrar
    for (const ruta of ['vender', 'productos', 'ajustes']) {
      await irAPantalla(page, ruta);
      await expect(page.getByRole('button', { name: /Cobrar/i })).toHaveCount(0);
      await expect(page.getByRole('heading', { name: 'Productos' })).toHaveCount(0);
    }
  });

  test('apagar un módulo en Ajustes lo oculta del menú y de la pantalla Vender', async ({
    page,
  }, testInfo) => {
    await iniciarSesionUI(page, USUARIOS.admin);
    try {
      await irAPantalla(page, 'ajustes');
      const switchClientes = page.getByRole('switch', { name: 'Clientes' });
      await expect(switchClientes).toHaveAttribute('aria-checked', 'true');
      await switchClientes.click();
      await expect(switchClientes).toHaveAttribute('aria-checked', 'false');

      const items = await textosNavegacion(page, testInfo.project.name);
      expect(items).not.toContain('Clientes');

      // En Vender tampoco aparece el botón "Agregar cliente (opcional)"
      await irAPantalla(page, 'vender');
      if (testInfo.project.name === 'celular') {
        await page.getByRole('button', { name: /Ver ticket|Ticket vacío/ }).click();
      }
      await expect(page.getByRole('button', { name: /Agregar cliente/i })).toHaveCount(0);
    } finally {
      // Restaurar módulo clientes para los siguientes tests
      await apiAdmin('/api/modulos/clientes', {
        method: 'PUT',
        body: JSON.stringify({ activo: true }),
      });
    }
  });
});
