import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import Clientes, { esDniValido } from './Clientes';
import { AuthContext } from '../context/AuthContext';
import { api } from '../api';

vi.mock('../api', () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));

function renderClientes(rol = 'admin') {
  return render(
    <AuthContext.Provider value={{ user: { username: 'prueba', rol } }}>
      <Clientes />
    </AuthContext.Provider>
  );
}

describe('Pantalla Clientes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('valida DNI de 7 u 8 dígitos con o sin puntos', () => {
    expect(esDniValido('30.111.222')).toBe(true);
    expect(esDniValido('8765432')).toBe(true);
    expect(esDniValido('123456')).toBe(false);
    expect(esDniValido('Ana Pérez')).toBe(false);
  });

  it('ofrece "Dar de alta 30.111.222" cuando se busca un DNI inexistente', async () => {
    api.get.mockResolvedValue([]);
    renderClientes();

    const buscador = screen.getByLabelText(/Buscar cliente por DNI o nombre/i);
    fireEvent.change(buscador, { target: { value: '30.111.222' } });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Dar de alta 30\.111\.222/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Dar de alta 30\.111\.222/i }));
    expect(screen.getByLabelText(/^DNI$/i)).toHaveValue('30.111.222');
  });

  it('muestra la ficha completa con botón WhatsApp sólo cuando el teléfono es válido', async () => {
    api.get.mockImplementation((url) => {
      if (url.startsWith('/api/clientes?')) {
        return Promise.resolve([
          { codCliente: 1, dni: '30111222', nombre: 'María Gómez', telefono: '351 555-1234', compras: 4, totalComprado: 80000, ultimaCompra: '2026-12-20T15:00:00' },
          { codCliente: 2, dni: '30222333', nombre: 'Pedro Sin Tel', telefono: '123', compras: 0, totalComprado: 0, ultimaCompra: null },
        ]);
      }
      if (url === '/api/clientes/1/estadisticas') {
        return Promise.resolve({
          cliente: { codCliente: 1, dni: '30111222', nombre: 'María Gómez', telefono: '351 555-1234', nota: '2 gatos', fechaAlta: '2026-01-10T12:00:00' },
          compras: 4,
          totalComprado: 80000,
          ticketPromedio: 20000,
          primeraCompra: '2026-09-01T12:00:00',
          ultimaCompra: '2026-12-20T15:00:00',
          diasEntreCompras: 15,
          proximaCompraEstimada: '2027-01-04T15:00:00',
          productos: [
            { idProductoTipoPresentacion: 10, producto: 'Voraz Gato', presentacion: '15kg', veces: 4, cantidad: 4, total: 80000, ultimaVez: '2026-12-20T15:00:00', cadaCuantosDias: 15 },
          ],
          porMes: [{ mes: '2026-12', compras: 2, total: 40000 }],
          ultimas: [{ nroRegistro: 55, fecha: '2026-12-20T15:00:00', total: 20000 }],
        });
      }
      if (url === '/api/clientes/2/estadisticas') {
        return Promise.resolve({
          cliente: { codCliente: 2, dni: '30222333', nombre: 'Pedro Sin Tel', telefono: '123', nota: null, fechaAlta: '2026-12-01T12:00:00' },
          compras: 0, totalComprado: 0, ticketPromedio: 0,
          primeraCompra: null, ultimaCompra: null, diasEntreCompras: null, proximaCompraEstimada: null,
          productos: [], porMes: [], ultimas: [],
        });
      }
      return Promise.resolve([]);
    });

    renderClientes('vendedor');

    await waitFor(() => expect(screen.getByText('María Gómez')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /María Gómez/i }));

    await waitFor(() => expect(screen.getByText('Voraz Gato')).toBeInTheDocument());
    const linkWa = screen.getByRole('link', { name: /WhatsApp/i });
    expect(linkWa).toHaveAttribute('href', expect.stringContaining('https://wa.me/5493515551234?text='));
    expect(screen.getByText('15 días')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Mis últimas ventas' })).toBeInTheDocument();
    // Vendedor no ve el botón de baja
    expect(screen.queryByRole('button', { name: /Dar de baja cliente/i })).not.toBeInTheDocument();

    // Cliente con teléfono inválido no muestra botón de WhatsApp
    fireEvent.click(screen.getByRole('button', { name: /Pedro Sin Tel/i }));
    await waitFor(() => expect(screen.getByText(/Sin datos suficientes/i)).toBeInTheDocument());
    expect(screen.getByText('Todavía no le vendiste nada.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /WhatsApp/i })).not.toBeInTheDocument();
  });
});
