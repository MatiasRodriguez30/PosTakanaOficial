import React, { useContext } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { api } from './api';
import { resetearCatalogo } from './catalogo';
import { CartContext, CartProvider } from './context/CartContext';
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
    resetearCatalogo();
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
  });

  afterEach(() => {
    vi.useRealTimers();
    resetearCatalogo();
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

  it('envía cantidad sin redondear en venta por importe ("dame $500") con totalEsperado exacto', async () => {
    const postSpy = vi.spyOn(api, 'post').mockResolvedValueOnce({ nroRegistro: 99, total: 500 });
    const cartPorImporte = {
      cartItems: [
        {
          id: 10,
          nombre: 'Sabrosito Suelto',
          cantidad: 500 / 1500,
          selectedPtp: { id: 102, precio: 1500 },
        },
      ],
      total: 500,
    };

    const res = await cobrar({ cart: cartPorImporte, codMedioPago: 1, usuario: 'ana' });
    expect(res.enCola).toBe(false);
    const [, payload] = postSpy.mock.calls[0];
    expect(payload.detalles[0].cantidadRegistroPedido).toBe(500 / 1500);
    expect(payload.totalEsperado).toBe(500);
  });

  it('si falla el guardado en localStorage sin conexión, propaga el error y no da la venta por cobrada', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const errRed = new Error('Sin conexión');
    errRed.sinConexion = true;
    vi.spyOn(api, 'post').mockRejectedValueOnce(errRed);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('QuotaExceededError', 'QuotaExceededError');
    });

    await expect(
      cobrar({ cart: cartDemo, codMedioPago: 1, usuario: 'ana' })
    ).rejects.toThrow(/No hay espacio en el equipo/i);
    expect(leerVentasPendientes()).toEqual([]);
    expect(errorSpy).toHaveBeenCalled();
  });

  it('ante 409 por cambio de precio refresca el catálogo antes de relanzar el error y actualiza el ticket', async () => {
    const err409 = new Error('Los precios cambiaron');
    err409.status = 409;
    err409.sinConexion = false;
    vi.spyOn(api, 'post').mockRejectedValueOnce(err409);

    const ordenEventos = [];
    vi.spyOn(api, 'get').mockImplementation(async (url) => {
      if (url === '/api/productos') {
        ordenEventos.push('refresco-catalogo');
        return [
          {
            id: 10,
            nombre: 'Dogui Adulto',
            presentaciones: [
              { id: 101, precio: 2500, tipo_presentacion: { nombreTipoPresentacion: '1Kg' } },
            ],
          },
        ];
      }
      return [];
    });

    const wrapper = ({ children }) => React.createElement(CartProvider, null, children);
    const { result } = renderHook(() => useContext(CartContext), { wrapper });

    act(() => {
      result.current.addToCart({
        id: 10,
        nombre: 'Dogui Adulto',
        selectedPtp: { id: 101, precio: 2000, tipo_presentacion: { nombreTipoPresentacion: '1Kg' } },
      });
    });

    await act(async () => {
      try {
        await cobrar({ cart: result.current, codMedioPago: 1, usuario: 'ana' });
      } catch (e) {
        ordenEventos.push(`catch-${e.status}`);
      }
    });

    // Primero refrescó el catálogo y recién después llegó el 409 al caller
    expect(ordenEventos).toEqual(['refresco-catalogo', 'catch-409']);
    // El ticket ya tiene el precio nuevo y no se encoló nada
    expect(result.current.cartItems[0].selectedPtp.precio).toBe(2500);
    expect(result.current.total).toBe(2500);
    expect(result.current.cambiosDePrecio).toEqual([
      expect.objectContaining({
        key: '10-101',
        precioAnterior: 2000,
        precioNuevo: 2500,
        dadoDeBaja: false,
      }),
    ]);
    expect(leerVentasPendientes()).toEqual([]);
  });
});
