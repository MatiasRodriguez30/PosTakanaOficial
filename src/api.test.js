import { describe, it, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { api, getApiUrl } from './api';

const respuestaJson = (body, { status = 200, ok = status >= 200 && status < 300 } = {}) => ({
  ok,
  status,
  json: vi.fn().mockResolvedValue(body),
});

describe('api.js', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    localStorage.clear();
    window.location.hash = '';
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  describe('limpieza inicial y getApiUrl', () => {
    it('borra la clave vieja TAKANA_API_URL de localStorage al importar el módulo', async () => {
      localStorage.setItem('TAKANA_API_URL', 'http://viejo.local:8000');
      vi.resetModules();
      await import('./api');
      expect(localStorage.getItem('TAKANA_API_URL')).toBeNull();
    });

    it('usa VITE_API_URL sin barras finales cuando está definida', async () => {
      vi.stubEnv('VITE_API_URL', '  https://api.takana.com.ar///  ');
      vi.resetModules();
      const mod = await import('./api');
      expect(mod.getApiUrl()).toBe('https://api.takana.com.ar');
    });

    it('apunta a http://localhost:8000 en localhost/127.0.0.1 y a mismo origen en acceso remoto', async () => {
      vi.stubEnv('VITE_API_URL', '');
      vi.resetModules();
      const mod = await import('./api');

      // jsdom por defecto usa localhost
      expect(mod.getApiUrl()).toBe('http://localhost:8000');

      const originalLocation = window.location;
      Object.defineProperty(window, 'location', {
        value: { ...originalLocation, hostname: '192.168.0.15' },
        configurable: true,
      });
      try {
        expect(mod.getApiUrl()).toBe('');
      } finally {
        Object.defineProperty(window, 'location', {
          value: originalLocation,
          configurable: true,
        });
      }
    });
  });

  describe('métodos HTTP y encabezados', () => {
    it('envía GET/POST/PUT/PATCH/DELETE con JSON y Authorization cuando hay token', async () => {
      localStorage.setItem('TAKANA_TOKEN', 'tok-123');
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(respuestaJson({ ok: true }));

      await api.get('/api/productos');
      expect(fetchSpy).toHaveBeenLastCalledWith(
        `${getApiUrl()}/api/productos`,
        expect.objectContaining({
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer tok-123',
          },
          signal: expect.any(AbortSignal),
        })
      );

      await api.post('/api/registros', { total: 500 });
      expect(fetchSpy).toHaveBeenLastCalledWith(
        `${getApiUrl()}/api/registros`,
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ total: 500 }),
        })
      );

      await api.put('/api/productos/1', { nombre: 'A' });
      expect(fetchSpy).toHaveBeenLastCalledWith(
        `${getApiUrl()}/api/productos/1`,
        expect.objectContaining({ method: 'PUT', body: JSON.stringify({ nombre: 'A' }) })
      );

      await api.patch('/api/productos/1', { activo: false });
      expect(fetchSpy).toHaveBeenLastCalledWith(
        `${getApiUrl()}/api/productos/1`,
        expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ activo: false }) })
      );

      await api.delete('/api/productos/1');
      expect(fetchSpy).toHaveBeenLastCalledWith(
        `${getApiUrl()}/api/productos/1`,
        expect.objectContaining({ method: 'DELETE' })
      );
    });

    it('no agrega Authorization cuando no hay token en localStorage', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(respuestaJson([]));
      await api.get('/api/publico');
      const [, opts] = fetchSpy.mock.calls[0];
      expect(opts.headers).toEqual({ 'Content-Type': 'application/json' });
    });

    it('upload envía FormData sin Content-Type usando POST o PUT', async () => {
      localStorage.setItem('TAKANA_TOKEN', 'tok-up');
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(respuestaJson({ id: 5 }));
      const fd = new FormData();
      fd.append('nombre', 'Bolsa');

      await api.upload('/api/productos', fd);
      expect(fetchSpy).toHaveBeenLastCalledWith(
        `${getApiUrl()}/api/productos`,
        expect.objectContaining({
          method: 'POST',
          headers: { Authorization: 'Bearer tok-up' },
          body: fd,
        })
      );

      await api.upload('/api/productos/5', fd, true);
      expect(fetchSpy).toHaveBeenLastCalledWith(
        `${getApiUrl()}/api/productos/5`,
        expect.objectContaining({
          method: 'PUT',
          headers: { Authorization: 'Bearer tok-up' },
          body: fd,
        })
      );
    });

    it('devuelve null si una respuesta 2xx no trae cuerpo JSON (ej. 204)', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue({
        ok: true,
        status: 204,
        json: vi.fn().mockRejectedValue(new SyntaxError('Unexpected end of JSON input')),
      });

      const res = await api.delete('/api/productos/1');
      expect(res).toBeNull();
    });
  });

  describe('manejo de 401, errores HTTP, red y tiempo agotado', () => {
    it('ante 401 limpia la sesión, dispara auth-expired y lanza error con status 401 y sinConexion=false', async () => {
      localStorage.setItem('TAKANA_TOKEN', 'vencido');
      localStorage.setItem('TAKANA_USER_ROL', 'vendedor');
      localStorage.setItem('TAKANA_USERNAME', 'ana');

      const onExpired = vi.fn();
      window.addEventListener('auth-expired', onExpired);

      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        respuestaJson({ detail: 'Sesión expirada' }, { status: 401 })
      );

      try {
        await expect(api.get('/api/registros')).rejects.toMatchObject({
          message: 'Sesión expirada',
          status: 401,
          sinConexion: false,
        });

        expect(localStorage.getItem('TAKANA_TOKEN')).toBeNull();
        expect(localStorage.getItem('TAKANA_USER_ROL')).toBeNull();
        expect(localStorage.getItem('TAKANA_USERNAME')).toBeNull();
        expect(onExpired).toHaveBeenCalledTimes(1);
      } finally {
        window.removeEventListener('auth-expired', onExpired);
      }
    });

    it('ante 401 no dispara auth-expired si window.location.hash incluye "login"', async () => {
      window.location.hash = '#/login';
      const onExpired = vi.fn();
      window.addEventListener('auth-expired', onExpired);

      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        respuestaJson({ detail: 'Credenciales inválidas' }, { status: 401 })
      );

      try {
        await expect(api.post('/api/auth/login', {})).rejects.toMatchObject({
          status: 401,
          sinConexion: false,
        });
        expect(onExpired).not.toHaveBeenCalled();
      } finally {
        window.removeEventListener('auth-expired', onExpired);
      }
    });

    it('distingue 4xx (sinConexion=false) de 5xx (sinConexion=true) y usa mensaje por defecto si falta detail', async () => {
      vi.spyOn(globalThis, 'fetch')
        .mockResolvedValueOnce(respuestaJson({ detail: 'Stock insuficiente' }, { status: 400 }))
        .mockResolvedValueOnce(respuestaJson(null, { status: 503 }));

      await expect(api.post('/api/registros', {})).rejects.toMatchObject({
        message: 'Stock insuficiente',
        status: 400,
        sinConexion: false,
      });

      await expect(api.get('/api/productos')).rejects.toMatchObject({
        message: 'Ha ocurrido un error en la solicitud',
        status: 503,
        sinConexion: true,
      });
    });

    // Bug documentado: FastAPI devuelve 422 con detail como array de objetos;
    // new Error(data.detail) termina mostrando "[object Object]".
    test.fails('muestra un mensaje legible cuando FastAPI devuelve 422 con detail como array (bug documentado)', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        respuestaJson(
          { detail: [{ loc: ['body', 'precio'], msg: 'debe ser mayor a 0', type: 'value_error' }] },
          { status: 422 }
        )
      );

      let atrapado;
      try {
        await api.post('/api/productos', { precio: -1 });
      } catch (e) {
        atrapado = e;
      }
      expect(atrapado.message).not.toContain('[object Object]');
      expect(atrapado.message).toContain('debe ser mayor a 0');
    });

    it('convierte fallos de red en error con sinConexion=true', async () => {
      vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));

      await expect(api.get('/api/productos')).rejects.toMatchObject({
        message: 'Sin conexión con el servidor',
        sinConexion: true,
      });
    });

    it('aborta y devuelve error de tiempo agotado con sinConexion=true tras el timeout por defecto (15s)', async () => {
      vi.useFakeTimers();

      vi.spyOn(globalThis, 'fetch').mockImplementation(
        (_url, { signal }) =>
          new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () => {
              const err = new DOMException('Aborted', 'AbortError');
              reject(err);
            });
          })
      );

      const promesa = api.get('/api/productos');
      const asercion = expect(promesa).rejects.toMatchObject({
        message: 'La solicitud tardó demasiado en responder',
        sinConexion: true,
      });

      await vi.advanceTimersByTimeAsync(15000);
      await asercion;
    });

    it('respeta un timeoutMs personalizado en peticiones lentas', async () => {
      vi.useFakeTimers();

      vi.spyOn(globalThis, 'fetch').mockImplementation(
        (_url, { signal }) =>
          new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () => {
              const err = new Error('aborted');
              err.name = 'AbortError';
              reject(err);
            });
          })
      );

      const promesa = api.post('/api/registros', { total: 100 }, 250);
      const asercion = expect(promesa).rejects.toMatchObject({
        message: 'La solicitud tardó demasiado en responder',
        sinConexion: true,
      });

      await vi.advanceTimersByTimeAsync(250);
      await asercion;
    });
  });
});
