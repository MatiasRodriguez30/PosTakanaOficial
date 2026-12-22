import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, renderHook, act } from '@testing-library/react';
import { useBusquedaInteligente, ordenarPorBusqueda, AvisoBusqueda } from './busqueda';

const crearRespuestaBusqueda = (productos, modo = 'significado', ok = true) => ({
  ok,
  headers: {
    get: (clave) => (clave === 'X-Busqueda' ? modo : null),
  },
  json: vi.fn().mockResolvedValue(productos),
});

describe('busqueda.jsx', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('useBusquedaInteligente', () => {
    it('no consulta al backend con términos menores a 3 caracteres o compuestos sólo por dígitos (códigos de barras)', async () => {
      vi.useFakeTimers();
      const fetchSpy = vi.spyOn(globalThis, 'fetch');

      const { result, rerender } = renderHook(({ q }) => useBusquedaInteligente(q), {
        initialProps: { q: 'ga' },
      });

      await act(async () => {
        await vi.advanceTimersByTimeAsync(500);
      });
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(result.current).toBeNull();

      rerender({ q: '  ab  ' });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(500);
      });
      expect(fetchSpy).not.toHaveBeenCalled();

      rerender({ q: '7791234567890' });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(500);
      });
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(result.current).toBeNull();
    });

    it('aplica debounce de 300ms, envía token y devuelve ids y modo de búsqueda', async () => {
      vi.useFakeTimers();
      localStorage.setItem('TAKANA_TOKEN', 'tok-busqueda');

      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValue(crearRespuestaBusqueda([{ id: 7 }, { id: 2 }], 'significado'));

      const { result, rerender } = renderHook(({ q }) => useBusquedaInteligente(q), {
        initialProps: { q: 'gat' },
      });

      // Antes de los 300ms cambia el término: cancela el primer timer
      await act(async () => {
        await vi.advanceTimersByTimeAsync(200);
      });
      rerender({ q: 'comida gato bebé' });

      await act(async () => {
        await vi.advanceTimersByTimeAsync(200);
      });
      expect(fetchSpy).not.toHaveBeenCalled();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(100);
      });

      expect(fetchSpy).toHaveBeenCalledTimes(1);
      const [url, opciones] = fetchSpy.mock.calls[0];
      expect(url).toContain('/api/productos/buscar?limite=30&q=comida%20gato%20beb%C3%A9');
      expect(opciones.headers).toEqual({ Authorization: 'Bearer tok-busqueda' });
      expect(opciones.signal).toBeInstanceOf(AbortSignal);

      expect(result.current).toEqual({
        termino: 'comida gato bebé',
        ids: [7, 2],
        modo: 'significado',
      });
    });

    it('oculta resultados obsoletos al cambiar el término y aborta la petición en curso', async () => {
      vi.useFakeTimers();
      const señales = [];
      vi.spyOn(globalThis, 'fetch').mockImplementation((_url, { signal }) => {
        señales.push(signal);
        return Promise.resolve(crearRespuestaBusqueda([{ id: 1 }], 'texto'));
      });

      const { result, rerender } = renderHook(({ q }) => useBusquedaInteligente(q), {
        initialProps: { q: 'gato' },
      });

      await act(async () => {
        await vi.advanceTimersByTimeAsync(300);
      });
      expect(result.current).toEqual({ termino: 'gato', ids: [1], modo: 'texto' });

      // Al cambiar a otro término, inmediatamente deja de mostrar el resultado anterior
      rerender({ q: 'perro' });
      expect(result.current).toBeNull();
      expect(señales[0].aborted).toBe(true);
    });

    it('devuelve null ante respuesta no-ok o fallo de red sin romper el componente', async () => {
      vi.useFakeTimers();
      vi.spyOn(globalThis, 'fetch')
        .mockResolvedValueOnce(crearRespuestaBusqueda([], null, false))
        .mockRejectedValueOnce(new TypeError('Failed to fetch'));

      const { result, rerender } = renderHook(({ q }) => useBusquedaInteligente(q), {
        initialProps: { q: 'gato' },
      });

      await act(async () => {
        await vi.advanceTimersByTimeAsync(300);
      });
      expect(result.current).toBeNull();

      rerender({ q: 'perro' });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(300);
      });
      expect(result.current).toBeNull();
    });
  });

  describe('ordenarPorBusqueda', () => {
    it('ordena según resultado.ids e ignora ids ausentes en el catálogo local', () => {
      const productos = [
        { id: 1, nombre: 'A' },
        { id: 2, nombre: 'B' },
        { id: 3, nombre: 'C' },
      ];

      const ordenados = ordenarPorBusqueda(productos, { ids: [3, 999, 1] });
      expect(ordenados).toEqual([
        { id: 3, nombre: 'C' },
        { id: 1, nombre: 'A' },
      ]);

      expect(ordenarPorBusqueda(productos, { ids: [] })).toEqual([]);
    });
  });

  describe('AvisoBusqueda', () => {
    it('no renderiza nada sin resultado y diferencia IA local de búsqueda por texto', () => {
      const { container, rerender } = render(<AvisoBusqueda resultado={null} />);
      expect(container).toBeEmptyDOMElement();

      rerender(<AvisoBusqueda resultado={{ modo: 'significado', ids: [1] }} />);
      expect(screen.getByText(/Búsqueda inteligente \(IA local\)/)).toBeInTheDocument();

      rerender(<AvisoBusqueda resultado={{ modo: 'texto', ids: [1] }} />);
      expect(
        screen.getByText(/Búsqueda por texto \(la IA local está apagada\)/)
      ).toBeInTheDocument();
    });
  });
});
