import { test, expect } from '@playwright/test';
import { iniciarSesionUI, irAPantalla } from './helpers.mjs';

test('editar el comprobante: el nombre nuevo queda guardado y se usa en el ticket', async ({ page }) => {
  await iniciarSesionUI(page);
  await irAPantalla(page, 'ajustes');
  await page.getByRole('tab', { name: 'Comprobante' }).click();
  const vista = page.getByRole('region', { name: 'Así queda' });
  await expect(vista).not.toContainText('Te atendió');
  await page.getByLabel('Nombre del negocio').fill('Takana Centro');
  await page.getByLabel('e2e-admin', { exact: true }).fill('Leo');
  await expect(vista).toContainText('Te atendió: Leo');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByText('Comprobante guardado')).toBeVisible();
  await page.reload();
  await page.getByRole('tab', { name: 'Comprobante' }).click();
  await expect(page.getByLabel('Nombre del negocio')).toHaveValue('Takana Centro');
  await expect(vista).toContainText('Te atendió: Leo');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('TAKANA_COMPROBANTE')).vendedores)).toEqual({ 'e2e-admin': 'Leo' });
});
