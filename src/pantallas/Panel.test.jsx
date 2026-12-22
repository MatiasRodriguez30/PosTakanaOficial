import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import Panel, { completarDias, completarHoras } from './Panel';
import { api } from '../api';

vi.mock('../api', () => ({
  api: { get: vi.fn() },
}));

describe('Pantalla Panel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('completa con 0 los días y las 24 horas sin ventas', () => {
    const dias = completarDias([{ dia: '2026-12-22', ventas: 3, total: 15000 }], 7, '2026-12-22');
    expect(dias).toHaveLength(7);
    expect(dias[0].valor).toBe(0);
    expect(dias[6].valor).toBe(15000);

    const horas = completarHoras([{ hora: 10, ventas: 2, total: 8000 }]);
    expect(horas).toHaveLength(24);
    expect(horas[9].valor).toBe(0);
    expect(horas[10].valor).toBe(8000);
    expect(horas[23].etiqueta).toBe('23h');
  });

  it('muestra hoy vs semana pasada, gráficos SVG, ganancia con renglonesSinCosto y sin ventas', async () => {
    api.get.mockResolvedValue({
      hoy: { ventas: 5, total: 50000 },
      mismoDiaSemanaPasada: { ventas: 4, total: 40000 },
      periodo: {
        ventas: 40,
        total: 420000,
        ticketPromedio: 10500,
        descuentos: 2500,
        anuladas: 2,
        ganancia: 120000,
        renglonesSinCosto: 3,
      },
      porDia: [{ dia: '2026-12-22', ventas: 5, total: 50000 }],
      porHora: [{ hora: 11, ventas: 3, total: 30000 }],
      porMedio: [{ medio: 'Efectivo', ventas: 30, total: 300000 }],
      masVendidos: [{ producto: 'Voraz Perro', presentacion: '15kg', cantidad: 12, total: 240000 }],
      sinVentas: [{ idProducto: 9, producto: 'Correa Azul' }],
    });

    render(<Panel />);

    await waitFor(() => expect(screen.getByText(/\+25% contra hace 7 días/)).toBeInTheDocument());
    expect(screen.getByText(/3 renglones sin costo afuera/)).toBeInTheDocument();
    expect(screen.getByText('Voraz Perro')).toBeInTheDocument();
    expect(screen.getByText('Correa Azul')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: /Ventas por día/i })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: /Ventas por hora/i })).toBeInTheDocument();

    // Cambiar período a 7 días dispara nuevo pedido
    fireEvent.click(screen.getByRole('button', { name: '7 d' }));
    await waitFor(() => expect(api.get).toHaveBeenCalledWith('/api/panel?dias=7'));
  });
});
