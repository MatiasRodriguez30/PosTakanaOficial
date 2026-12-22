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

  it('public/sw.js nunca intercepta /api, devuelve shell offline en navegación y cachea estáticos', async () => {
    const swCode = fs.readFileSync(path.resolve(process.cwd(), 'public/sw.js'), 'utf8');
    const handlers = {};
    const store = new Map();

    const cacheMock = {
      add: vi.fn(async (u) => store.set(u, { ok: true, url: u })),
      match: vi.fn(async (req) => {
        const key = typeof req === 'string' ? req : new URL(req.url).pathname;
        return store.get(key) || undefined;
      }),
      put: vi.fn(async (req, res) => {
        const key = typeof req === 'string' ? req : new URL(req.url).pathname;
        store.set(key, res);
      }),
    };

    const cachesMock = {
      open: vi.fn(async () => cacheMock),
      keys: vi.fn(async () => ['takana-shell-v0', 'takana-shell-v1']),
      delete: vi.fn(async () => true),
    };

    const selfMock = {
      location: { origin: 'https://pos.takana.test' },
      addEventListener: (tipo, fn) => {
        handlers[tipo] = fn;
      },
      skipWaiting: vi.fn(),
      clients: { claim: vi.fn() },
    };

    const fetchMock = vi.fn();

    // Ejecuta el SW en un contexto aislado
    const ejecutar = new Function('self', 'caches', 'fetch', swCode);
    ejecutar(selfMock, cachesMock, fetchMock);

    // 1. Install precachea el shell sin llamar skipWaiting automáticamente
    let installProm;
    handlers.install({ waitUntil: (p) => (installProm = p) });
    await installProm;
    expect(selfMock.skipWaiting).not.toHaveBeenCalled();
    expect(store.has('/index.html')).toBe(true);

    // 2. Mensaje SKIP_WAITING sí dispara skipWaiting
    handlers.message({ data: { type: 'SKIP_WAITING' } });
    expect(selfMock.skipWaiting).toHaveBeenCalledTimes(1);

    // 3. Petición a /api/productos NO se intercepta ni se cachea
    const respondApi = vi.fn();
    handlers.fetch({
      request: { method: 'GET', url: 'https://pos.takana.test/api/productos', mode: 'cors' },
      respondWith: respondApi,
    });
    expect(respondApi).not.toHaveBeenCalled();

    // 4. Navegación offline cae al /index.html cacheado
    fetchMock.mockRejectedValueOnce(new TypeError('offline'));
    let navRespProm;
    handlers.fetch({
      request: { method: 'GET', url: 'https://pos.takana.test/', mode: 'navigate' },
      respondWith: (p) => (navRespProm = p),
    });
    const navResp = await navRespProm;
    expect(navResp).toEqual({ ok: true, url: '/' });

    // 5. Estático cachea respuesta 200 basic y la sirve de caché luego
    const assetResp = { ok: true, type: 'basic', clone: () => assetResp };
    fetchMock.mockResolvedValueOnce(assetResp);
    let assetProm;
    handlers.fetch({
      request: { method: 'GET', url: 'https://pos.takana.test/assets/app.js', mode: 'cors' },
      respondWith: (p) => (assetProm = p),
    });
    expect(await assetProm).toBe(assetResp);
    expect(store.has('/assets/app.js')).toBe(true);
  });
});
