import { expect, test } from '@playwright/test';
import { USUARIOS, iniciarSesionUI, irAPantalla, obtenerTicket } from './helpers.mjs';

// `vite preview` manda las cabeceras de vercel.json (ver vite.config.js), así que TODAS las
// pruebas corren con la política puesta. Ésta además comprueba que no bloquee nada propio.
test('la política de seguridad está puesta y no bloquea nada de la app', async ({ page }) => {
  const bloqueos = [];
  page.on('console', (m) => { if (/Content Security Policy|Permissions policy/i.test(m.text())) bloqueos.push(m.text()); });
  await page.addInitScript(() => {
    window.__bloqueos = [];
    document.addEventListener('securitypolicyviolation', (e) => window.__bloqueos.push(`${e.violatedDirective} ${e.blockedURI}`));
  });

  const r = await page.goto('/');
  const h = r.headers();
  expect(h['content-security-policy']).toContain("script-src 'self'");
  expect(h['x-frame-options']).toBe('DENY');
  expect(h['x-content-type-options']).toBe('nosniff');

  await iniciarSesionUI(page);
  for (const p of ['vender', 'ventas', 'productos', 'precios', 'clientes', 'stock', 'caja', 'compras', 'panel', 'ajustes']) {
    await irAPantalla(page, p);
  }
  expect(await page.evaluate(() => window.__bloqueos)).toEqual([]);
  expect(bloqueos).toEqual([]);

  // Cámara y micrófono siguen disponibles para la app.
  const permitido = await page.evaluate(() => ['camera', 'microphone'].map((f) => document.featurePolicy?.allowsFeature(f) ?? true));
  expect(permitido).toEqual([true, true]);

  // Y el código metido en la página no corre.
  const corrio = await page.evaluate(() => {
    const s = document.createElement('script');
    s.textContent = 'window.__inyectado = true';
    document.body.appendChild(s);
    return Boolean(window.__inyectado);
  });
  expect(corrio).toBe(false);
});

test('el tema oscuro se aplica antes de dibujar', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('TAKANA_THEME', 'dark'));
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('html')).toHaveClass(/dark/);
});

test('el ticket se imprime con su formato', async ({ page }, testInfo) => {
  // Se arma en un marco aparte que hereda la política: si bloqueara sus estilos, saldría sin formato.
  await iniciarSesionUI(page, USUARIOS.vendedor);
  await irAPantalla(page, 'vender');
  await page.getByRole('button', { name: /Agregar Piedritas Sanitarias/ }).first().click();
  const ticket = await obtenerTicket(page, testInfo.project.name);
  await ticket.getByRole('button', { name: /Cobrar/i }).click();
  const cobro = page.locator('dialog[open]').last();
  await cobro.locator('footer button[type="submit"]').click();
  await expect(cobro).toContainText(/Venta \d+ cobrada/);

  // El marco se quita solo a los dos segundos: se mira en el momento.
  await cobro.getByRole('button', { name: 'Imprimir' }).click();
  const marco = await page.evaluate(() => {
    const doc = document.querySelector('iframe[aria-hidden="true"]').contentDocument;
    const total = doc.querySelector('.total');
    return { texto: total.textContent, display: doc.defaultView.getComputedStyle(total).display };
  });
  expect(marco.texto).toContain('TOTAL');
  expect(marco.display).toBe('flex');
});
