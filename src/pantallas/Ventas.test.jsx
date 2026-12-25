import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import Ventas from './Ventas';
import { AuthContext } from '../context/AuthContext';
import { api } from '../api';
import * as formato from '../formato';

vi.mock('../api', () => ({
  api: { get: vi.fn(), post: vi.fn() },
}));

vi.mock('../context/ModulosContext', () => ({
  useModulos: () => ({ activo: () => true }),
}));

function renderVentas(user = { username: 'prueba', rol: 'admin' }) {
  return render(
    <AuthContext.Provider value={{ user }}>
      <Ventas />
    </AuthContext.Provider>
  );
}

describe('Pantalla Ventas', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('agrupa por día, excluye anuladas del total y permite ver detalle y anular mostrando aviso', async () => {
    const ahora = new Date().toISOString().replace('Z', '');
    api.get.mockImplementation((url) => {
      if (url.startsWith('/api/registros?')) {
        return Promise.resolve([
          {
            nroRegistro: 101,
            fechaRegistro: ahora,
            montoTotalRegistro: 5000,
            descuento: 500,
            usuario: { username: 'prueba' },
            medio_pago: { nombreMedioPago: 'Efectivo' },
            cliente: { codCliente: 1, nombre: 'Ana Pérez' },
            fechaAnulacion: null,
          },
          {
            nroRegistro: 100,
            fechaRegistro: ahora,
            montoTotalRegistro: 9000,
            descuento: 0,
            usuario: { username: 'prueba' },
            medio_pago: { nombreMedioPago: 'Tarjeta' },
            fechaAnulacion: ahora,
            motivoAnulacion: 'se equivocó',
          },
        ]);
      }
      if (url === '/api/registros/101') {
        return Promise.resolve({
          nroRegistro: 101,
          fechaRegistro: ahora,
          montoTotalRegistro: 5000,
          descuento: 500,
          usuario: { username: 'prueba' },
          medio_pago: { nombreMedioPago: 'Efectivo' },
          cliente: { codCliente: 1, nombre: 'Ana Pérez' },
          detalles: [
            {
              id: 1,
              nombreProducto: 'Dogui Adulto',
              nombrePresentacion: '15kg',
              cantidadRegistroPedido: 1,
              precioUnitarioPedidoProducto: 5500,
              subTotalPedidoProducto: 5500,
            },
          ],
        });
      }
      return Promise.resolve([]);
    });

    api.post.mockResolvedValue({
      registro: {
        nroRegistro: 101,
        fechaRegistro: ahora,
        montoTotalRegistro: 5000,
        fechaAnulacion: ahora,
        motivoAnulacion: 'devolución del cliente',
        detalles: [],
      },
      aviso: 'No hay caja abierta: la devolución no quedó anotada.',
    });

    const spyPrint = vi.spyOn(formato, 'imprimirTicket').mockImplementation(() => {});
    const spyWa = vi.spyOn(formato, 'compartirWhatsApp').mockImplementation(() => {});

    renderVentas();

    // Total del encabezado cuenta sólo la vigente ($5.000), no la anulada ($9.000)
    await waitFor(() => {
      expect(screen.getByText(/1 venta · \$ 5\.000,00 · 1 anulada/)).toBeInTheDocument();
    });
    expect(screen.getByText('Anulada')).toBeInTheDocument();

    // Abrir detalle de #101
    fireEvent.click(screen.getByRole('button', { name: /#101/i }));
    await waitFor(() => expect(screen.getByText('Dogui Adulto')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /Reimprimir/i }));
    await waitFor(() => expect(spyPrint).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('button', { name: /WhatsApp/i }));
    await waitFor(() => expect(spyWa).toHaveBeenCalledTimes(1));

    // Anular con motivo y verificar aviso
    fireEvent.click(screen.getByRole('button', { name: /Anular venta/i }));
    const inputMotivo = screen.getByLabelText(/Motivo de la anulación/i);
    fireEvent.change(inputMotivo, { target: { value: 'devolución del cliente' } });
    fireEvent.click(screen.getByRole('button', { name: /Confirmar anulación/i }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/api/registros/101/anular', { motivo: 'devolución del cliente' });
      expect(screen.getByText(/No hay caja abierta/i)).toBeInTheDocument();
    });

    spyPrint.mockRestore();
    spyWa.mockRestore();
  });

  it.each([['admin', 'Ventas', true], ['vendedor', 'Mis ventas', false]])('el título y el filtro del %s dicen de quién son las ventas', async (rol, titulo, filtraVendedor) => {
    api.get.mockResolvedValue([]);
    renderVentas({ username: 'prueba', rol });
    await waitFor(() => expect(screen.getByText('No hay ventas en este rango')).toBeInTheDocument());
    expect(screen.getByRole('heading', { name: titulo, exact: true })).toBeInTheDocument();
    expect(!!screen.queryByLabelText(/Filtrar ventas por .*vendedor/)).toBe(filtraVendedor);
    expect(screen.getByLabelText(/Filtrar ventas por número, cliente/)).toBeInTheDocument();
  });

  it('muestra error de conexión y botón reintentar', async () => {
    const err = new Error('Sin conexión');
    err.sinConexion = true;
    api.get.mockRejectedValue(err);
    renderVentas();
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: /Reintentar/i })).toBeInTheDocument();
  });
});
