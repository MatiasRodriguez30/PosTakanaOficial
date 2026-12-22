import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import {
  API_URL,
  iniciarSesionUI,
  irAPantalla,
  listarVentasApi,
  obtenerTicket,
  USUARIOS,
} from './helpers.mjs';

test.describe('Sin conexión, idempotencia y PWA', () => {
  test('corte de red durante el cobro encola la venta y entra UNA sola vez al volver la conexión', async ({
    page,
  }, testInfo) => {
    await iniciarSesionUI(page, USUARIOS.vendedor);
    await irAPantalla(page, 'vender');
    await page.getByRole('button', { name: /Agregar Dogui Adulto 1 kg/i }).click();

    const ventasAntes = (await listarVentasApi()).length;

    // Corta la red en el intento de cobro
    await page.route('**/api/registros', (route) => route.abort('internetdisconnected'));

    const ticket = await obtenerTicket(page, testInfo.project.name);
    await ticket.getByRole('button', { name: /Cobrar/i }).click();
    const dialogCobro = page.locator('dialog[open]').last();
    await expect(dialogCobro).toContainText('¿Cómo paga?');
    await dialogCobro.locator('footer button[type="submit"]').click();

    await expect(dialogCobro).toContainText('Se envía sola cuando vuelva la conexión');
    await dialogCobro.getByRole('button', { name: 'Nueva venta' }).click();

    // Todavía no llegó al servidor, pero figura 1 venta sin enviar
    expect((await listarVentasApi()).length).toBe(ventasAntes);
    await expect(page.getByText('1 venta sin enviar')).toBeVisible();

    // Vuelve la conexión -> sincroniza sola y entra exactamente UNA vez
    await page.unroute('**/api/registros');
    await page.evaluate(() => window.dispatchEvent(new Event('online')));

    await expect(page.getByText('1 venta sin enviar')).toHaveCount(0);
    expect((await listarVentasApi()).length).toBe(ventasAntes + 1);
  });

  test('respuesta perdida DESPUÉS de que el servidor guardó: se reenvía con el mismo idCliente sin duplicar', async ({
    page,
  }, testInfo) => {
    await iniciarSesionUI(page, USUARIOS.vendedor);
    await irAPantalla(page, 'vender');
    await page.getByRole('button', { name: /Agregar Sabrosito Gatito 1 kg/i }).click();

    const ventasAntes = (await listarVentasApi()).length;
    let interceptadaUnaVez = false;

    await page.route('**/api/registros', async (route) => {
      if (route.request().method() === 'POST' && !interceptadaUnaVez) {
        interceptadaUnaVez = true;
        // Reenvía el POST real al servidor (la venta SE GUARDA en la DB)
        const headers = route.request().headers();
        const respReal = await fetch(`${API_URL}/api/registros`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: headers.authorization || '',
          },
          body: route.request().postData(),
        });
        expect(respReal.ok).toBe(true);
        // Pero la respuesta se pierde antes de llegar al navegador
        await route.abort('failed');
        return;
      }
      await route.continue();
    });

    const ticket = await obtenerTicket(page, testInfo.project.name);
    await ticket.getByRole('button', { name: /Cobrar/i }).click();
    const dialogCobro = page.locator('dialog[open]').last();
    await expect(dialogCobro).toContainText('¿Cómo paga?');
    await dialogCobro.locator('footer button[type="submit"]').click();

    // El cliente creyó que falló y la encoló con el MISMO idCliente
    await expect(dialogCobro).toContainText('Se envía sola cuando vuelva la conexión');
    await dialogCobro.getByRole('button', { name: 'Nueva venta' }).click();

    // En el servidor ya existe 1 venta nueva
    expect((await listarVentasApi()).length).toBe(ventasAntes + 1);

    // Al volver la conexión, la cola reintenta con el mismo idCliente -> servidor idempotente -> SIGUE siendo 1
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(page.getByText('1 venta sin enviar')).toHaveCount(0);

    const ventasDespues = await listarVentasApi();
    expect(ventasDespues.length).toBe(ventasAntes + 1);
  });

  test('app compilada (vite preview) abre sin internet incluso tras recargar y mantiene catálogo', async ({
    page,
    context,
  }) => {
    await iniciarSesionUI(page, USUARIOS.vendedor);
    await irAPantalla(page, 'vender');
    await page.getByRole('button', { name: /Agregar Dogui Adulto 1 kg/i }).waitFor();

    // Esperar a que el Service Worker esté activo y controlando la página
    await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller && reg.active) {
        await new Promise((r) => setTimeout(r, 200));
      }
    });

    // Cortar red real del contexto y recargar la página completa
    await context.setOffline(true);
    try {
      await page.reload({ waitUntil: 'domcontentloaded' });
      // La app abre entera desde caché del SW y muestra los productos guardados en localStorage
      await expect(page.getByRole('button', { name: /Agregar Dogui Adulto 1 kg/i })).toBeVisible();
      await expect(page.getByText(/Sin conexión/i)).toBeVisible();
    } finally {
      await context.setOffline(false);
    }
  });

  test('versión nueva del service worker avisa "Actualizar", no recarga sola y conserva el ticket', async ({
    page,
  }, testInfo) => {
    const swPath = path.join(process.cwd(), 'dist', 'sw.js');
    const swOriginalDisco = fs.readFileSync(swPath, 'utf8');

    try {
      await iniciarSesionUI(page, USUARIOS.vendedor);
      await irAPantalla(page, 'vender');
      await page.getByRole('button', { name: /Agregar Dogui Adulto 1 kg/i }).waitFor();

      // Asegurar que la página esté controlada por el SW actual
      await page.evaluate(() => navigator.serviceWorker.ready);
      await page.reload({ waitUntil: 'networkidle' });
      await page.getByRole('button', { name: /Agregar Dogui Adulto 1 kg/i }).waitFor();

      // Armar un ticket a medias (NO se debe perder al llegar versión nueva)
      await page.getByRole('button', { name: /Agregar Dogui Adulto 1 kg/i }).click();

      // Publicar una versión nueva real en dist/sw.js para que vite preview la sirva al actualizar
      const swNuevo = swOriginalDisco.replace(
        /const VERSION = '[^']+';/,
        `const VERSION = 'e2e-v2-${Date.now()}';`
      );
      fs.writeFileSync(swPath, swNuevo, 'utf8');

      // Disparar chequeo real de actualización del SW
      await page.evaluate(async () => {
        const reg = await navigator.serviceWorker.getRegistration();
        await reg?.update();
      });

      // Aparece el aviso con botón "Actualizar" sin haber recargado automáticamente
      await expect(page.getByText('Hay una versión nueva de Takana')).toBeVisible();
      const btnActualizar = page.getByRole('button', { name: 'Actualizar' });
      await expect(btnActualizar).toBeVisible();

      // Al tocar "Actualizar", recarga y el ticket cargado a medias sigue intacto
      const recarga = page.waitForEvent('load');
      await btnActualizar.click();
      await recarga;

      const ticket = await obtenerTicket(page, testInfo.project.name);
      await expect(ticket).toContainText('Dogui Adulto');
    } finally {
      fs.writeFileSync(swPath, swOriginalDisco, 'utf8');
    }
  });
});
