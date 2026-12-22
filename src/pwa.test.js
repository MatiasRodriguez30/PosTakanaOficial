import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { registrarSW, aplicarActualizacionSW, EVENTO_ACTUALIZACION_SW } from './pwa';

const mockIsNative = vi.fn(() => false);

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => mockIsNative(),
  },
}));

describe('PWA: manifest, registrarSW y sw.js', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockIsNative.mockReturnValue(false);
    delete window.Capacitor;
  });

  it('public/manifest.webmanifest es válido y referencia /icono.svg, /icono-192.png y /icono-512.png', () => {
    const ruta = path.resolve(process.cwd(), 'public/manifest.webmanifest');
    const manifest = JSON.parse(fs.readFileSync(ruta, 'utf8'));

    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('/');
    const srcs = manifest.icons.map((i) => i.src);
    expect(srcs).toEqual(expect.arrayContaining(['/icono.svg', '/icono-192.png', '/icono-512.png']));
  });

  it('registrarSW no registra el service worker dentro de Capacitor', async () => {
    mockIsNative.mockReturnValue(true);
    const register = vi.fn();
    Object.defineProperty(navigator, 'serviceWorker', {
      value: { register, controller: {} },
      configurable: true,
    });

    const reg = await registrarSW();
    expect(reg).toBeNull();
    expect(register).not.toHaveBeenCalled();
  });

  it('registrarSW avisa con un evento al detectar versión nueva sin recargar automáticamente', async () => {
    let onUpdateFound;
    let onStateChange;
    const postMessage = vi.fn();

    const nuevoWorker = {
      state: 'installing',
      addEventListener: vi.fn((ev, cb) => {
        if (ev === 'statechange') onStateChange = cb;
      }),
    };

    const registroMock = {
      waiting: null,
      installing: nuevoWorker,
      addEventListener: vi.fn((ev, cb) => {
        if (ev === 'updatefound') onUpdateFound = cb;
      }),
    };

    Object.defineProperty(navigator, 'serviceWorker', {
      value: {
        register: vi.fn().mockResolvedValue(registroMock),
        controller: { state: 'activated' },
      },
      configurable: true,
    });

    const onEvento = vi.fn();
    const onCallback = vi.fn();
    window.addEventListener(EVENTO_ACTUALIZACION_SW, onEvento);

    try {
      const reg = await registrarSW({ onActualizacion: onCallback });
      expect(reg).toBe(registroMock);
      expect(navigator.serviceWorker.register).toHaveBeenCalledWith('/sw.js');

      // Simula nueva versión descargada e instalada en segundo plano
      onUpdateFound();
      nuevoWorker.state = 'installed';
      registroMock.waiting = { postMessage };
      onStateChange();

      expect(onEvento).toHaveBeenCalledTimes(1);
      expect(onCallback).toHaveBeenCalledTimes(1);

      // Recién cuando el usuario decide aplicar, envía SKIP_WAITING
      const { aplicar } = onEvento.mock.calls[0][0].detail;
      expect(aplicar()).toBe(true);
      expect(postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
      expect(aplicarActualizacionSW({})).toBe(false);
    } finally {
      window.removeEventListener(EVENTO_ACTUALIZACION_SW, onEvento);
    }
  });

  it('al abrir usa la versión que ya estaba lista y busca otra al volver a la app', async () => {
    const postMessage = vi.fn();
    const update = vi.fn().mockResolvedValue();
    const registro = { waiting: { postMessage }, update, addEventListener: vi.fn() };
    Object.defineProperty(navigator, 'serviceWorker', {
      value: { register: vi.fn().mockResolvedValue(registro), controller: {}, addEventListener: vi.fn() },
      configurable: true,
    });
    await registrarSW();
    expect(postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    expect(update).not.toHaveBeenCalled();
    document.dispatchEvent(new Event('visibilitychange'));
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('public/sw.js guarda la versión entera, no toca /api ni /static y no mezcla versiones', async () => {
    const swCode = fs.readFileSync(path.resolve(process.cwd(), 'public/sw.js'), 'utf8')
      .replace("'desarrollo'", "'v2'")
      .replace('ARCHIVOS = []', "ARCHIVOS = ['/index.html', '/assets/a.js']");
    const handlers = {};
    const store = new Map();
    const ruta = (r) => (typeof r === 'string' ? r : new URL(r.url).pathname);
    const cache = {
      addAll: vi.fn(async (urls) => urls.forEach((u) => store.set(u, `guardado ${u}`))),
      match: vi.fn(async (r) => store.get(ruta(r))),
    };
    const caches = { open: vi.fn(async () => cache), keys: vi.fn(async () => ['takana-v1', 'takana-v2', 'otra-app']), delete: vi.fn(async () => true) };
    const self = { location: { origin: 'https://pos.test' }, addEventListener: (t, f) => { handlers[t] = f; }, skipWaiting: vi.fn(), clients: { claim: vi.fn() } };
    const red = vi.fn(async () => 'de la red');
    new Function('self', 'caches', 'fetch', swCode)(self, caches, red);
    const pedir = async (url, extra = {}) => {
      let r;
      handlers.fetch({ request: { method: 'GET', url: `https://pos.test${url}`, mode: 'cors', ...extra }, respondWith: (p) => { r = p; } });
      return r;
    };

    let espera;
    handlers.install({ waitUntil: (p) => { espera = p; } });
    await espera;
    expect(self.skipWaiting).not.toHaveBeenCalled();

    expect(await pedir('/', { mode: 'navigate' })).toBe('guardado /index.html');
    expect(await pedir('/assets/a.js')).toBe('guardado /assets/a.js');
    expect(red).not.toHaveBeenCalled();
    expect(await pedir('/assets/viejo.js')).toBe('de la red');
    for (const url of ['/api/productos', '/static/uploads/x.webp']) expect(await pedir(url)).toBeUndefined();
    expect(await pedir('/index.html', { method: 'POST' })).toBeUndefined();

    handlers.activate({ waitUntil: (p) => { espera = p; } });
    await espera;
    expect(caches.delete.mock.calls).toEqual([['takana-v1']]); // sólo lo viejo propio

    handlers.message({ data: { type: 'SKIP_WAITING' } });
    expect(self.skipWaiting).toHaveBeenCalledTimes(1);
  });
});
