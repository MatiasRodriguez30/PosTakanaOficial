import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { api } from './api';
import { leerVentasPendientes } from './sinConexion';
import { cobrar, TIMEOUT_COBRO_MS } from './venta';

const cartDemo = {
  cartItems: [
    {
      id: 10,
      nombre: 'Dogui Adulto',
      cantidad: 1.5,
      selectedPtp: { id: 101, precio: 2000 },
    },
  ],
  subtotal: 3000,
  descuentoPesos: 300,
  total: 2700,
  cliente: { codCliente: 14, nombre: 'Laura' },
};

describe('venta.js — cobrar()', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
  });

  afterEach(() => {
    vi.useRealTimers();
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
  });

  it('valida medio de pago y ticket no vacío', async () => {
    await expect(cobrar({ cart: cartDemo, codMedioPago: null, usuario: 'ana' })).rejects.toThrow(
      /medio de pago/i
    );
    await expect(
      cobrar({ cart: { cartItems: [] }, codMedioPago: 1, usuario: 'ana' })
    ).rejects.toThrow(/vacío/i);
  });

  it('envía la venta online con totalEsperado, codCliente, descuento y sin precioUnitario ni fechaRegistro', async () => {
    const postSpy = vi.spyOn(api, 'post').mockResolvedValueOnce({
      nroRegistro: 88,
      total: 2700,
    });

    const resultado = await cobrar({ cart: cartDemo, codMedioPago: 1, usuario: 'ana' });

    expect(resultado.enCola).toBe(false);
    expect(resultado.venta.nroRegistro).toBe(88);
    expect(leerVentasPendientes()).toEqual([]);

    expect(postSpy).toHaveBeenCalledTimes(1);
    const [url, payload, timeout] = postSpy.mock.calls[0];
    expect(url).toBe('/api/registros');
    expect(timeout).toBe(TIMEOUT_COBRO_MS);
    expect(payload).toMatchObject({
      codMedioPago: 1,
      codCliente: 14,
      descuento: 300,
      totalEsperado: 2700,
      detalles: [{ idProductoTipoPresentacion: 101, cantidadRegistroPedido: 1.5 }],
    });
    expect(payload.idCliente).toBeTruthy();
    expect(payload.fechaRegistro).toBeUndefined();
    expect(payload.detalles[0].precioUnitario).toBeUndefined();
  });

  it('encola con el MISMO idCliente, precios y fechaRegistro cuando tarda más de 6 s (timeout)', async () => {
    vi.useFakeTimers();

    // Simulamos un fetch que nunca responde hasta que AbortController lo aborte a los 6 s
    let bodyEnviado;
    vi.spyOn(globalThis, 'fetch').mockImplementation((_url, { body, signal }) => {
      bodyEnviado = JSON.parse(body);
      return new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => {
          const err = new Error('aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });
    });

    const promesa = cobrar({ cart: cartDemo, codMedioPago: 2, usuario: 'ana' });
    await vi.advanceTimersByTimeAsync(6000);
    const resultado = await promesa;

    expect(resultado.enCola).toBe(true);
    const pendientes = leerVentasPendientes();
    expect(pendientes).toHaveLength(1);
    // Regla crítica: mismo idCliente para el intento online y para la cola
    expect(pendientes[0].idCliente).toBe(bodyEnviado.idCliente);
    expect(pendientes[0].fechaRegistro).toBeTruthy();
    expect(pendientes[0].detalles[0].precioUnitario).toBe(2000);
    expect(pendientes[0].codCliente).toBe(14);
    expect(pendientes[0].descuento).toBe(300);
    expect(pendientes[0].usuario).toBe('ana');
  });

  it('encola de inmediato sin llamar a la red si navigator.onLine es false', async () => {
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    const postSpy = vi.spyOn(api, 'post');

    const resultado = await cobrar({ cart: cartDemo, codMedioPago: 1, usuario: 'ana' });

    expect(postSpy).not.toHaveBeenCalled();
    expect(resultado.enCola).toBe(true);
    expect(leerVentasPendientes()).toHaveLength(1);
    expect(leerVentasPendientes()[0].idCliente).toBe(resultado.venta.idCliente);
  });

  it('propaga errores de negocio (ej. 409 diferencia de precios) sin encolar la venta', async () => {
    const err409 = new Error('Los precios cambiaron');
    err409.status = 409;
    err409.sinConexion = false;
    vi.spyOn(api, 'post').mockRejectedValueOnce(err409);

    await expect(
      cobrar({ cart: cartDemo, codMedioPago: 1, usuario: 'ana' })
    ).rejects.toMatchObject({ status: 409 });

    expect(leerVentasPendientes()).toEqual([]);
  });
});
