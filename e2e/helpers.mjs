export const API_URL = 'http://127.0.0.1:18071';
export const PASS_E2E = 'takana-e2e-2026';

export const USUARIOS = {
  admin: 'e2e-admin',
  vendedor: 'e2e-vendedor',
  invitado: 'e2e-invitado',
};

export async function loginApi(username = USUARIOS.admin) {
  const resp = await fetch(`${API_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password: PASS_E2E, rol: '' }),
  });
  if (!resp.ok) throw new Error(`Login API falló (${resp.status}) para ${username}`);
  return resp.json();
}

export async function apiAdmin(endpoint, opciones = {}) {
  const { access_token } = await loginApi(USUARIOS.admin);
  const resp = await fetch(`${API_URL}${endpoint}`, {
    ...opciones,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${access_token}`,
      ...(opciones.headers || {}),
    },
  });
  const data = await resp.json().catch(() => null);
  if (!resp.ok) throw new Error(`API ${endpoint} -> ${resp.status}: ${JSON.stringify(data)}`);
  return data;
}

export async function iniciarSesionUI(page, username = USUARIOS.admin) {
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.getByLabel('Usuario').fill(username);
  await page.getByLabel('Contraseña').fill(PASS_E2E);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.locator('nav[aria-label="Pantallas"]:visible').waitFor({ state: 'visible' });
}

export async function irAPantalla(page, idPantalla) {
  await page.goto(`/#/${idPantalla}`, { waitUntil: 'networkidle' });
}

// Emula ráfaga de lector USB/Bluetooth (< 40 ms entre teclas, terminada en Enter)
export async function escanearPorLector(page, codigo) {
  await page.evaluate((cod) => {
    for (const ch of cod) {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: ch, bubbles: true, cancelable: true }));
    }
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  }, codigo);
}

// En celular (360px) el ticket se abre tocando "Ver ticket"; en tablet/PC está siempre visible al costado
export async function obtenerTicket(page, projectName) {
  if (projectName === 'celular') {
    const dialogAbierto = page.locator('dialog[open] section[aria-label="Ticket"]');
    if ((await dialogAbierto.count()) === 0) {
      await page.getByRole('button', { name: /Ver ticket|Ticket vacío/ }).click();
      await dialogAbierto.waitFor({ state: 'visible' });
    }
    return dialogAbierto;
  }
  return page.locator('section[aria-label="Ticket"]').first();
}

export async function cerrarHojaTicketSiCelular(page, projectName) {
  if (projectName === 'celular') {
    const cerrar = page.locator('dialog[open] button[aria-label="Cerrar"]').first();
    if ((await cerrar.count()) > 0) {
      await cerrar.click();
    }
  }
}

export async function listarVentasApi() {
  return apiAdmin('/api/registros?limite=200');
}
