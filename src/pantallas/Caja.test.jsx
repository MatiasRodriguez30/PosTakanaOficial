import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import Caja from './Caja';
import { AuthContext } from '../context/AuthContext';
import { api } from '../api';

vi.mock('../api', () => ({
  api: { get: vi.fn(), post: vi.fn() },
}));

function renderCaja(rol = 'admin') {
  return render(
    <AuthContext.Provider value={{ user: { username: 'prueba', rol } }}>
      <Caja />
    </AuthContext.Provider>
  );
}

describe('Pantalla Caja', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('permite abrir la caja cuando está cerrada', async () => {
    api.get.mockResolvedValue(null);
    api.post.mockResolvedValue({
      codCaja: 1,
      fechaApertura: '2026-12-22T12:00:00',
      abrio: 'prueba',
      montoInicial: 5000,
      medios: [],
      totalVentas: 0,
      ventasEfectivo: 0,
      ingresos: 0,
      retiros: 0,
      efectivoEsperado: 5000,
      movimientos: [],
    });

    renderCaja();
    await waitFor(() => expect(screen.getByText(/La caja está cerrada/i)).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText(/Efectivo inicial/i), { target: { value: '5000' } });
    fireEvent.click(screen.getByRole('button', { name: /Abrir caja/i }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/api/caja/abrir', { montoInicial: 5000 });
      expect(screen.getByText(/Efectivo esperado en caja/i)).toBeInTheDocument();
    });
  });

  it('calcula el total por billetes y muestra sobrante/faltante antes de confirmar el cierre', async () => {
    api.get.mockResolvedValue({
      codCaja: 7,
      fechaApertura: '2026-12-22T12:00:00',
      abrio: 'prueba',
      montoInicial: 5000,
      medios: [{ medio: 'Efectivo', esEfectivo: true, ventas: 2, total: 10000 }],
      totalVentas: 10000,
      ventasEfectivo: 10000,
      ingresos: 0,
      retiros: 0,
      efectivoEsperado: 15000,
      movimientos: [],
    });
    api.post.mockResolvedValue({ codCaja: 7, diferencia: -1000 });

    renderCaja();
    await waitFor(() => expect(screen.getByRole('button', { name: /Cerrar caja/i })).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /Cerrar caja/i }));

    // 1 billete de 10.000 + 2 billetes de 2.000 = 14.000 -> Falta $1.000
    fireEvent.change(screen.getByLabelText(/billetes de 10000 pesos/i), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText(/billetes de 2000 pesos/i), { target: { value: '2' } });
    expect(screen.getByText(/Falta \$ 1\.000,00/)).toBeInTheDocument();

    // Sumar 1 billete de 1.000 -> 15.000 -> Caja cuadrada
    fireEvent.change(screen.getByLabelText(/billetes de 1000 pesos/i), { target: { value: '1' } });
    expect(screen.getByText(/Caja cuadrada/i)).toBeInTheDocument();

    // Confirmar cierre
    fireEvent.click(screen.getByRole('button', { name: /Confirmar cierre/i }));
    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/api/caja/cerrar', {
        codCaja: 7,
        efectivoContado: 15000,
        nota: null,
      });
    });
  });

  it('oculta la solapa Historial al vendedor', async () => {
    api.get.mockResolvedValue(null);
    renderCaja('vendedor');
    await waitFor(() => expect(screen.getByText(/La caja está cerrada/i)).toBeInTheDocument());
    expect(screen.queryByRole('tab', { name: /Historial/i })).not.toBeInTheDocument();
  });
});
