import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { api } from '../api';
import { ModulosProvider, useModulos } from './ModulosContext';

const wrapper = ({ children }) => <ModulosProvider>{children}</ModulosProvider>;

const listaInicial = [
  { clave: 'clientes', nombre: 'Clientes', activo: true, requiere: [] },
  { clave: 'descuentos', nombre: 'Descuentos', activo: false, requiere: [] },
  { clave: 'caja', nombre: 'Caja', activo: true, requiere: [] },
];

describe('ModulosContext', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('carga los módulos desde /api/modulos, responde activo(clave) y los guarda en localStorage', async () => {
    vi.spyOn(api, 'get').mockResolvedValueOnce(listaInicial);

    const { result } = renderHook(() => useModulos(), { wrapper });

    await waitFor(() => {
      expect(result.current.cargando).toBe(false);
    });

    expect(result.current.modulos).toEqual(listaInicial);
    expect(result.current.activo('clientes')).toBe(true);
    expect(result.current.activo('descuentos')).toBe(false);
    expect(result.current.activo('inexistente')).toBe(false);

    expect(JSON.parse(localStorage.getItem('TAKANA_MODULOS'))).toEqual(listaInicial);
  });

  it('funciona sin conexión usando el último estado guardado en el equipo', async () => {
    localStorage.setItem('TAKANA_MODULOS', JSON.stringify(listaInicial));
    const err = new Error('Sin conexión');
    err.sinConexion = true;
    vi.spyOn(api, 'get').mockRejectedValueOnce(err);

    const { result } = renderHook(() => useModulos(), { wrapper });

    // Disponible de inmediato desde caché
    expect(result.current.cargando).toBe(false);
    expect(result.current.activo('clientes')).toBe(true);
    expect(result.current.activo('descuentos')).toBe(false);

    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith('/api/modulos');
    });
    expect(result.current.activo('clientes')).toBe(true);
  });

  it('cambiar(clave, bool) hace PUT /api/modulos/{clave} y actualiza el estado con la lista devuelta', async () => {
    vi.spyOn(api, 'get').mockResolvedValueOnce(listaInicial);
    const listaActualizada = listaInicial.map((m) =>
      m.clave === 'descuentos' ? { ...m, activo: true } : m
    );
    const putSpy = vi.spyOn(api, 'put').mockResolvedValueOnce(listaActualizada);

    const { result } = renderHook(() => useModulos(), { wrapper });
    await waitFor(() => expect(result.current.cargando).toBe(false));

    await act(async () => {
      await result.current.cambiar('descuentos', true);
    });

    expect(putSpy).toHaveBeenCalledWith('/api/modulos/descuentos', { activo: true });
    expect(result.current.activo('descuentos')).toBe(true);
    expect(JSON.parse(localStorage.getItem('TAKANA_MODULOS'))).toEqual(listaActualizada);
  });

  it('lanza error claro si useModulos() se invoca fuera de ModulosProvider', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(() => renderHook(() => useModulos())).toThrow(/ModulosProvider/);
    } finally {
      errSpy.mockRestore();
    }
  });
});
