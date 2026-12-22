import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('./api', () => ({
  api: {
    post: vi.fn(),
  },
}));

import { api } from './api';
import {
  EVENTO_VENTAS,
  guardarCatalogo,
  leerCatalogo,
  leerVentasPendientes,
  nuevoIdVenta,
  encolarVenta,
  descartarVenta,
  sincronizarVentas,
} from './sinConexion';

const crearVenta = (overrides = {}) => ({
  idCliente: 'venta-1',
  fechaRegistro: '2026-05-10T15:00:00.000Z',
  codMedioPago: 1,
  detalles: [{ idProductoTipoPresentacion: 10, cantidadRegistroPedido: 1, precioUnitario: 1500 }],
  total: 1500,
  usuario: 'ana',
  resumen: '1 x Sabrosito',
  ...overrides,
});

describe('sinConexion.js', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  describe('catálogo local', () => {
    it('guarda y lee el catálogo agregando la marca temporal guardadoEn', () => {
      expect(leerCatalogo()).toBeNull();

      guardarCatalogo({ prods: [{ id: 1 }], cats: [], pagos: [] });
      const leido = leerCatalogo();
      expect(leido.prods).toEqual([{ id: 1 }]);
      expect(typeof leido.guardadoEn).toBe('string');
      expect(Number.isNaN(Date.parse(leido.guardadoEn))).toBe(false);
    });

    it('devuelve null si el JSON guardado está corrupto', () => {
      localStorage.setItem('TAKANA_CATALOGO', '{json roto');
      expect(leerCatalogo()).toBeNull();
    });

    it('no lanza excepción si localStorage falla al guardar catálogo (ej. QuotaExceededError)', () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('QuotaExceededError');
      });

      expect(() => guardarCatalogo({ prods: [] })).not.toThrow();
      expect(errorSpy).toHaveBeenCalled();
    });
  });

  describe('cola de ventas pendientes y nuevoIdVenta', () => {
    it('devuelve lista vacía si no hay ventas o el JSON está corrupto', () => {
      expect(leerVentasPendientes()).toEqual([]);
      localStorage.setItem('TAKANA_VENTAS_PENDIENTES', 'no-json');
      expect(leerVentasPendientes()).toEqual([]);
    });

    it('encola, descarta ventas y dispara EVENTO_VENTAS en cada cambio', () => {
      const listener = vi.fn();
      window.addEventListener(EVENTO_VENTAS, listener);

      try {
        encolarVenta(crearVenta({ idCliente: 'v-1' }));
        encolarVenta(crearVenta({ idCliente: 'v-2' }));
        expect(leerVentasPendientes().map((v) => v.idCliente)).toEqual(['v-1', 'v-2']);
        expect(listener).toHaveBeenCalledTimes(2);

        descartarVenta('v-1');
        expect(leerVentasPendientes().map((v) => v.idCliente)).toEqual(['v-2']);
        expect(listener).toHaveBeenCalledTimes(3);
      } finally {
        window.removeEventListener(EVENTO_VENTAS, listener);
      }
    });

    it('nuevoIdVenta usa crypto.randomUUID y tiene fallback si no existe', () => {
      const id1 = nuevoIdVenta();
      const id2 = nuevoIdVenta();
      expect(id1).toBeTruthy();
      expect(id1).not.toBe(id2);

      const originalCrypto = window.crypto;
      Object.defineProperty(window, 'crypto', {
        value: {},
        configurable: true,
      });
      try {
        const fallback1 = nuevoIdVenta();
        const fallback2 = nuevoIdVenta();
        expect(fallback1).toMatch(/^\d+-[a-z0-9]+-[a-z0-9]+$/);
        expect(fallback1).not.toBe(fallback2);
      } finally {
        Object.defineProperty(window, 'crypto', {
          value: originalCrypto,
          configurable: true,
        });
      }
    });
  });

  describe('sincronizarVentas', () => {
    it('no hace nada si no recibe username', async () => {
      encolarVenta(crearVenta());
      await sincronizarVentas('');
      await sincronizarVentas(null);
      expect(api.post).not.toHaveBeenCalled();
      expect(leerVentasPendientes()).toHaveLength(1);
    });

    it('envía en orden FIFO sólo las ventas del usuario actual con el cuerpo limpio y las borra al confirmar', async () => {
      const orden = [];
      api.post.mockImplementation(async (_url, body) => {
        orden.push(body.idCliente);
        return { ok: true };
      });

      encolarVenta(crearVenta({ idCliente: 'ana-1', usuario: 'ana' }));
      encolarVenta(crearVenta({ idCliente: 'luis-1', usuario: 'luis' }));
      encolarVenta(crearVenta({ idCliente: 'ana-2', usuario: 'ana', codMedioPago: 2 }));

      await sincronizarVentas('ana');

      expect(orden).toEqual(['ana-1', 'ana-2']);
      expect(api.post).toHaveBeenNthCalledWith(1, '/api/registros', {
        idCliente: 'ana-1',
        fechaRegistro: '2026-05-10T15:00:00.000Z',
        codMedioPago: 1,
        detalles: [{ idProductoTipoPresentacion: 10, cantidadRegistroPedido: 1, precioUnitario: 1500 }],
      });
      // No envía campos de UI como total, usuario o resumen
      expect(api.post.mock.calls[0][1]).not.toHaveProperty('usuario');
      expect(api.post.mock.calls[0][1]).not.toHaveProperty('resumen');
      expect(api.post.mock.calls[0][1]).not.toHaveProperty('total');

      // Queda intacta la venta del otro usuario
      expect(leerVentasPendientes().map((v) => v.idCliente)).toEqual(['luis-1']);
    });

    it('no duplica ventas si se llama sincronizarVentas en paralelo ni al reintentar luego de enviada', async () => {
      let resolverPost;
      api.post.mockImplementation(
        () =>
          new Promise((resolve) => {
            resolverPost = resolve;
          })
      );

      encolarVenta(crearVenta({ idCliente: 'unica-1', usuario: 'ana' }));

      // Dos llamadas concurrentes (ej. evento online + visibilitychange + botón Enviar ahora)
      const p1 = sincronizarVentas('ana');
      const p2 = sincronizarVentas('ana');

      expect(api.post).toHaveBeenCalledTimes(1);

      resolverPost({ ok: true });
      await Promise.all([p1, p2]);

      expect(leerVentasPendientes()).toEqual([]);

      // Una nueva sincronización ya no vuelve a enviar la venta confirmada
      await sincronizarVentas('ana');
      expect(api.post).toHaveBeenCalledTimes(1);
    });

    it('corta el envío y mantiene la cola sin marcar error cuando falla sin conexión', async () => {
      const errRed = new Error('Sin conexión con el servidor');
      errRed.sinConexion = true;
      api.post.mockRejectedValueOnce(errRed);

      encolarVenta(crearVenta({ idCliente: 'v-1', usuario: 'ana' }));
      encolarVenta(crearVenta({ idCliente: 'v-2', usuario: 'ana' }));

      await sincronizarVentas('ana');

      expect(api.post).toHaveBeenCalledTimes(1);
      const pendientes = leerVentasPendientes();
      expect(pendientes.map((v) => v.idCliente)).toEqual(['v-1', 'v-2']);
      expect(pendientes[0].error).toBeUndefined();

      // Al volver la conexión puede sincronizar nuevamente (sincronizando volvió a false)
      api.post.mockResolvedValue({ ok: true });
      await sincronizarVentas('ana');
      expect(api.post).toHaveBeenCalledTimes(3);
      expect(leerVentasPendientes()).toEqual([]);
    });

    it('corta el envío sin marcar error cuando el servidor responde 401 (sesión vencida)', async () => {
      const err401 = new Error('Token expirado');
      err401.status = 401;
      err401.sinConexion = false;
      api.post.mockRejectedValueOnce(err401);

      encolarVenta(crearVenta({ idCliente: 'v-1', usuario: 'ana' }));
      encolarVenta(crearVenta({ idCliente: 'v-2', usuario: 'ana' }));

      await sincronizarVentas('ana');

      expect(api.post).toHaveBeenCalledTimes(1);
      const pendientes = leerVentasPendientes();
      expect(pendientes).toHaveLength(2);
      expect(pendientes[0].error).toBeUndefined();
    });

    it('marca con error una venta rechazada (4xx != 401) y continúa enviando las siguientes', async () => {
      const err400 = new Error('Producto inexistente');
      err400.status = 400;
      err400.sinConexion = false;

      api.post
        .mockRejectedValueOnce(err400)
        .mockResolvedValueOnce({ ok: true });

      encolarVenta(crearVenta({ idCliente: 'v-mala', usuario: 'ana' }));
      encolarVenta(crearVenta({ idCliente: 'v-buena', usuario: 'ana' }));

      await sincronizarVentas('ana');

      expect(api.post).toHaveBeenCalledTimes(2);
      const pendientes = leerVentasPendientes();
      expect(pendientes).toHaveLength(1);
      expect(pendientes[0].idCliente).toBe('v-mala');
      expect(pendientes[0].error).toBe('Producto inexistente');
    });

    it('encolarVenta ignora un idCliente ya encolado para no duplicar envíos', async () => {
      api.post.mockResolvedValue({ ok: true });
      const venta = crearVenta({ idCliente: 'dup-1', usuario: 'ana' });

      encolarVenta(venta);
      encolarVenta(venta);
      expect(leerVentasPendientes()).toHaveLength(1);

      await sincronizarVentas('ana');
      expect(api.post).toHaveBeenCalledTimes(1);
    });

    it('no envía una venta que fue descartada mientras se sincronizaba la anterior', async () => {
      let resolverPrimera;
      api.post.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolverPrimera = resolve;
          })
      );
      api.post.mockResolvedValueOnce({ ok: true });

      encolarVenta(crearVenta({ idCliente: 'v-1', usuario: 'ana' }));
      encolarVenta(crearVenta({ idCliente: 'v-2', usuario: 'ana' }));

      const promesa = sincronizarVentas('ana');
      descartarVenta('v-2');
      resolverPrimera({ ok: true });
      await promesa;

      expect(api.post).toHaveBeenCalledTimes(1);
    });

    it('saltea ventas ya marcadas con error por defecto y las reintenta si se pide explícitamente', async () => {
      const err400 = new Error('Producto borrado');
      err400.status = 400;
      api.post.mockRejectedValueOnce(err400);

      encolarVenta(crearVenta({ idCliente: 'v-err', usuario: 'ana' }));
      await sincronizarVentas('ana');
      expect(api.post).toHaveBeenCalledTimes(1);

      // Reintento automático: no vuelve a mandar la que ya falló con error de negocio
      await sincronizarVentas('ana');
      expect(api.post).toHaveBeenCalledTimes(1);

      // Reintento manual explícito
      api.post.mockResolvedValueOnce({ ok: true });
      await sincronizarVentas('ana', { reintentarConError: true });
      expect(api.post).toHaveBeenCalledTimes(2);
      expect(leerVentasPendientes()).toEqual([]);
    });

    it('envía codCliente y descuento cuando vienen cargados en la venta en cola', async () => {
      api.post.mockResolvedValueOnce({ ok: true });
      encolarVenta(
        crearVenta({
          idCliente: 'v-cli',
          usuario: 'ana',
          codCliente: 42,
          descuento: 150.5,
        })
      );

      await sincronizarVentas('ana');
      expect(api.post).toHaveBeenCalledWith('/api/registros', {
        idCliente: 'v-cli',
        fechaRegistro: '2026-05-10T15:00:00.000Z',
        codMedioPago: 1,
        detalles: [{ idProductoTipoPresentacion: 10, cantidadRegistroPedido: 1, precioUnitario: 1500 }],
        codCliente: 42,
        descuento: 150.5,
      });
    });

    it('libera el catálogo guardado para hacer lugar si localStorage está lleno y confirma la venta', () => {
      guardarCatalogo({ prods: [{ id: 1, nombre: 'Grande' }] });
      expect(leerCatalogo()).not.toBeNull();

      const originalSetItem = Storage.prototype.setItem;
      let falloPrimero = false;
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (clave, valor) {
        if (clave === 'TAKANA_VENTAS_PENDIENTES' && !falloPrimero) {
          falloPrimero = true;
          throw new DOMException('QuotaExceededError', 'QuotaExceededError');
        }
        return originalSetItem.call(this, clave, valor);
      });

      encolarVenta(crearVenta({ idCliente: 'v-salvada' }));

      expect(leerCatalogo()).toBeNull();
      expect(leerVentasPendientes().map((v) => v.idCliente)).toEqual(['v-salvada']);
    });

    it('lanza error claro si sigue sin espacio incluso después de borrar el catálogo', () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new DOMException('QuotaExceededError', 'QuotaExceededError');
      });

      expect(() => encolarVenta(crearVenta({ idCliente: 'v-sin-espacio' }))).toThrow(
        /No hay espacio en el equipo/i
      );
      expect(errorSpy).toHaveBeenCalled();
    });

    it('lanza error claro si setItem no arroja excepción pero al releer la venta no quedó guardada', () => {
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        // Simula storage roto que descarta la escritura en silencio
      });

      expect(() => encolarVenta(crearVenta({ idCliente: 'v-fantasma' }))).toThrow(
        /No se pudo confirmar que la venta quedara guardada/i
      );
    });
  });
});
