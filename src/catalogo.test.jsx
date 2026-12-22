import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, renderHook, act, waitFor } from '@testing-library/react';
import { api } from './api';
import { guardarCatalogo, leerCatalogo } from './sinConexion';
import { useCatalogo, resetearCatalogo } from './catalogo';

const mockRespuestasCatalogo = ({
  productos = [{ id: 1, nombre: 'Dogui', presentaciones: [{ id: 10, precio: 1500 }] }],
  categorias = [{ codCategoria: 1, nombreCategoria: 'Perros' }],
  presentaciones = [{ codTipoPresentacion: 1, nombreTipoPresentacion: '1Kg' }],
  mediosPago = [{ codMedioPago: 1, nombreMedioPago: 'Efectivo' }],
} = {}) =>
  vi.spyOn(api, 'get').mockImplementation(async (url) => {
    if (url === '/api/productos') return productos;
    if (url === '/api/categorias') return categorias;
    if (url === '/api/presentaciones') return presentaciones;
    if (url === '/api/medios-pago') return mediosPago;
    return [];
  });

describe('catalogo.js', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    resetearCatalogo();
  });

  afterEach(() => {
    vi.useRealTimers();
    resetearCatalogo();
  });

  it('muestra al instante lo guardado con guardarCatalogo (formato prods/cats/pagos) y refresca detrás', async () => {
    guardarCatalogo({
      prods: [{ id: 9, nombre: 'En Caché' }],
      cats: [{ codCategoria: 2, nombreCategoria: 'Gatos' }],
      pagos: [{ codMedioPago: 1, nombreMedioPago: 'Efectivo' }],
    });

    let resolverProd;
    vi.spyOn(api, 'get').mockImplementation((url) => {
      if (url === '/api/productos') {
        return new Promise((resolve) => {
          resolverProd = resolve;
        });
      }
      return Promise.resolve([]);
    });

    const { result } = renderHook(() => useCatalogo());

    // Al instante muestra el caché sin bloquear en "cargando"
    expect(result.current.cargando).toBe(false);
    expect(result.current.productos).toEqual([{ id: 9, nombre: 'En Caché' }]);
    expect(result.current.categorias).toEqual([{ codCategoria: 2, nombreCategoria: 'Gatos' }]);
    expect(result.current.desactualizado).toBe(true);

    // Al completar el refresco detrás, actualiza en memoria y guarda compatible con leerCatalogo
    await act(async () => {
      resolverProd([{ id: 1, nombre: 'Fresco del servidor' }]);
    });

    await waitFor(() => {
      expect(result.current.desactualizado).toBe(false);
    });
    expect(result.current.productos).toEqual([{ id: 1, nombre: 'Fresco del servidor' }]);
    const guardado = leerCatalogo();
    expect(guardado.productos).toEqual([{ id: 1, nombre: 'Fresco del servidor' }]);
    expect(guardado.prods).toEqual([{ id: 1, nombre: 'Fresco del servidor' }]);
  });

  it('hace un solo juego de pedidos aunque 5 componentes usen useCatalogo() a la vez', async () => {
    const getSpy = mockRespuestasCatalogo();

    function Consumidor() {
      const { productos } = useCatalogo();
      return <span>{productos.length}</span>;
    }

    render(
      <>
        <Consumidor />
        <Consumidor />
        <Consumidor />
        <Consumidor />
        <Consumidor />
      </>
    );

    await waitFor(() => {
      // 4 endpoints x 1 sola ronda (no 4 x 5 = 20)
      expect(getSpy).toHaveBeenCalledTimes(4);
    });
  });

  it('marca desactualizado=true y conserva los datos guardados cuando falla la red', async () => {
    guardarCatalogo({
      prods: [{ id: 5, nombre: 'Guardado Offline' }],
      cats: [],
      pagos: [],
    });

    const err = new Error('Sin conexión');
    err.sinConexion = true;
    vi.spyOn(api, 'get').mockRejectedValue(err);

    const { result } = renderHook(() => useCatalogo());

    await waitFor(() => {
      expect(result.current.cargando).toBe(false);
      expect(result.current.desactualizado).toBe(true);
    });
    expect(result.current.productos).toEqual([{ id: 5, nombre: 'Guardado Offline' }]);
  });

  it('refresca al volver la conexión (online) y al volver a la pestaña sólo si pasaron más de 2 minutos', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-05-10T12:00:00Z'));

    const getSpy = mockRespuestasCatalogo();
    const { unmount } = renderHook(() => useCatalogo());

    // Ronda inicial: 4 pedidos
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    expect(getSpy).toHaveBeenCalledTimes(4);

    // Vuelve a la pestaña al minuto (< 2 min): NO refresca
    vi.advanceTimersByTime(60 * 1000);
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await Promise.resolve();
    });
    expect(getSpy).toHaveBeenCalledTimes(4);

    // Pasan más de 2 min desde la última actualización y vuelve a la pestaña: SÍ refresca
    vi.advanceTimersByTime(61 * 1000);
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await vi.runAllTimersAsync();
    });
    expect(getSpy).toHaveBeenCalledTimes(8);

    // Evento online: refresca inmediatamente
    await act(async () => {
      window.dispatchEvent(new Event('online'));
      await vi.runAllTimersAsync();
    });
    expect(getSpy).toHaveBeenCalledTimes(12);

    unmount();
  });
});

describe('refrescarCatalogo tras un cambio', () => {
  it('no reusa el pedido que salió antes del cambio', async () => {
    const { api } = await import('./api');
    const { refrescarCatalogo, resetearCatalogo } = await import('./catalogo');
    resetearCatalogo();
    let pedidos = 0;
    const espia = vi.spyOn(api, 'get').mockImplementation(async (url) => { if (url === '/api/productos') pedidos += 1; return []; });
    await Promise.all([refrescarCatalogo(), refrescarCatalogo(), refrescarCatalogo({ trasCambio: true }), refrescarCatalogo({ trasCambio: true })]);
    expect(pedidos).toBe(2);
    espia.mockRestore();
  });
});
