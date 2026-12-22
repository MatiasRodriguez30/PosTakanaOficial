import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import Stock, { sugerirRinde } from './Stock';
import { api } from '../api';

vi.mock('../api', () => ({
  api: { get: vi.fn(), post: vi.fn() },
}));

describe('Pantalla Stock', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('sugiere rinde automáticamente desde el tamaño de la bolsa', () => {
    expect(sugerirRinde('Bolsa 15kg', '1kg suelto')).toBe('15');
    expect(sugerirRinde('20 kg', 'Suelto')).toBe('20');
    expect(sugerirRinde('7,5kg', '1Kg')).toBe('7.5');
    expect(sugerirRinde('15kg', '3kg')).toBe('5');
  });

  it('muestra faltantes primero y permite conteo revisando diferencias antes de guardar', async () => {
    api.get.mockResolvedValue([
      { idProductoTipoPresentacion: 1, idProducto: 10, producto: 'Alpha', presentacion: '1kg', sku: '111', stock: 10, stockMinimo: 2, falta: false },
      { idProductoTipoPresentacion: 2, idProducto: 10, producto: 'Zeta', presentacion: '15kg', sku: '222', stock: 0, stockMinimo: 2, falta: true },
    ]);
    api.post.mockResolvedValue([]);

    render(<Stock />);
    await waitFor(() => expect(screen.getByText('Zeta')).toBeInTheDocument());

    // Zeta (falta: true) debe aparecer antes que Alpha aunque alfabéticamente esté después
    const textos = screen.getAllByText(/Alpha|Zeta/).map((el) => el.textContent);
    expect(textos[0]).toBe('Zeta');

    // Entrar en modo conteo y editar Zeta a 5
    fireEvent.click(screen.getByRole('button', { name: /Contar stock/i }));
    const campoZeta = screen.getByLabelText(/Contado para Zeta 15kg/i);
    fireEvent.change(campoZeta, { target: { value: '5' } });

    fireEvent.click(screen.getByRole('button', { name: /Revisar \(1\)/i }));
    expect(screen.getByText(/Revisar diferencias del conteo/i)).toBeInTheDocument();
    expect(screen.getByText('+5')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Guardar conteo/i }));
    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/api/stock/conteo', {
        items: [{ idProductoTipoPresentacion: 2, contado: 5 }],
        nota: null,
      });
    });
  });

  it('abre bolsa sugiriendo el rinde por nombre y consulta movimientos', async () => {
    api.get.mockImplementation((url) => {
      if (url === '/api/stock') {
        return Promise.resolve([
          { idProductoTipoPresentacion: 11, idProducto: 1, producto: 'Voraz', presentacion: '15kg', sku: '7791', stock: 3, stockMinimo: 1, falta: false },
          { idProductoTipoPresentacion: 12, idProducto: 1, producto: 'Voraz', presentacion: '1kg', sku: '2001', stock: 2, stockMinimo: 5, falta: true },
        ]);
      }
      if (url.startsWith('/api/stock/11/movimientos')) {
        return Promise.resolve([
          { fecha: '2026-12-22T12:00:00', cantidad: 3, motivo: 'compra', usuario: 'prueba', nota: 'Remito 1' },
        ]);
      }
      return Promise.resolve([]);
    });
    api.post.mockResolvedValue({ origen: {}, destino: {} });

    render(<Stock />);
    await waitFor(() => expect(screen.getByRole('button', { name: /Abrir bolsa/i })).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /Abrir bolsa/i }));
    expect(screen.getByLabelText(/Rinde por bolsa/i)).toHaveValue('15');
    fireEvent.click(screen.getByRole('button', { name: /^Confirmar$/i }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/api/stock/abrir-bolsa', {
        origen: 11,
        destino: 12,
        bolsas: 1,
        rinde: 15,
      });
    });

    fireEvent.click(screen.getByRole('button', { name: /Movimientos de Voraz 15kg/i }));
    await waitFor(() => expect(screen.getByText('Remito 1')).toBeInTheDocument());
  });
});
