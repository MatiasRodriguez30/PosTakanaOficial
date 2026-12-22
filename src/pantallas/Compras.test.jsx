import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import Compras from './Compras';
import { api } from '../api';

vi.mock('../api', () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));

vi.mock('../catalogo', () => ({
  useCatalogo: () => ({
    productos: [
      {
        id: 1,
        nombre: 'Sieger Adulto',
        presentaciones: [
          { id: 20, precio: 30000, sku: '7799000111222', tipo_presentacion: { nombreTipoPresentacion: '15kg' } },
        ],
      },
    ],
  }),
}));

describe('Pantalla Compras', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('muestra costo anterior, avisa cuando subió y registra la compra', async () => {
    api.get.mockImplementation((url) => {
      if (url === '/api/proveedores') return Promise.resolve([{ codProveedor: 5, nombre: 'Distribuidora Sur', telefono: '11-2222-3333' }]);
      if (url === '/api/costos') return Promise.resolve({ '20': 18000 });
      return Promise.resolve([]);
    });
    api.post.mockResolvedValue({ codCompra: 12, total: 40000, proveedor: 'Distribuidora Sur', detalles: [] });

    render(<Compras />);
    await waitFor(() => expect(screen.getByLabelText(/Buscar producto o escanear/i)).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText(/Buscar producto o escanear/i), { target: { value: 'sieger' } });
    fireEvent.click(screen.getByRole('button', { name: /Sieger Adulto/i }));

    // Muestra costo anterior ($18.000)
    expect(screen.getByText(/Costo anterior: \$ 18\.000,00/)).toBeInTheDocument();

    // Cambiar cantidad a 2 y costo a 20.000 -> avisa que subió (+11%)
    fireEvent.change(screen.getByLabelText(/Cantidad de Sieger Adulto/i), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText(/Costo unitario de Sieger Adulto/i), { target: { value: '20000' } });
    expect(screen.getByText(/Subió \+11%/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Registrar compra/i }));
    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/api/compras', {
        codProveedor: 5,
        nota: null,
        detalles: [{ idProductoTipoPresentacion: 20, cantidad: 2, costoUnitario: 20000 }],
      });
    });
  });
});
