import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { api } from '../api';
import { resetearCatalogo } from '../catalogo';
import { ModulosContext } from '../context/ModulosContext';
import { Avisos } from '../ui';
import Productos from './Productos';

const categoriasDemo = [
  { codCategoria: 1, nombreCategoria: 'Perro' },
  { codCategoria: 2, nombreCategoria: 'Gato' },
];

const presentacionesDemo = [
  { codTipoPresentacion: 1, nombreTipoPresentacion: '1Kg', requiereCodigoInterno: true },
  { codTipoPresentacion: 4, nombreTipoPresentacion: '15kg', requiereCodigoInterno: false },
];

const crearProductosDemo = () => [
  {
    id: 1,
    nombre: 'Dogui Adulto',
    imgUrlProducto: null,
    categorias_asociadas: [{ codCategoria: 1, categoria: { nombreCategoria: 'Perro' } }],
    presentaciones: [
      {
        id: 101,
        codTipoPresentacion: 1,
        precio: 2000,
        sku: '7790001',
        tipo_presentacion: { nombreTipoPresentacion: '1Kg', codTipoPresentacion: 1 },
      },
      {
        id: 102,
        codTipoPresentacion: 4,
        precio: 24000,
        sku: '',
        tipo_presentacion: { nombreTipoPresentacion: '15kg', codTipoPresentacion: 4 },
      },
    ],
  },
  {
    id: 2,
    nombre: 'Sabrosito Gatito',
    imgUrlProducto: null,
    categorias_asociadas: [],
    presentaciones: [
      {
        id: 201,
        codTipoPresentacion: 1,
        precio: 1800,
        sku: '',
        tipo_presentacion: { nombreTipoPresentacion: '1Kg', codTipoPresentacion: 1 },
      },
    ],
  },
];

const renderProductos = ({ activos = [] } = {}) => {
  const modSet = new Set(activos);
  return render(
    <ModulosContext.Provider
      value={{
        activo: (clave) => modSet.has(clave),
        modulos: [],
        cambiar: vi.fn(),
        cargando: false,
      }}
    >
      <Productos />
      <Avisos />
    </ModulosContext.Provider>
  );
};

describe('Productos (C1)', () => {
  let productosActuales;

  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    resetearCatalogo();
    productosActuales = crearProductosDemo();
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });

    vi.spyOn(api, 'get').mockImplementation(async (url) => {
      if (url === '/api/productos') return productosActuales;
      if (url === '/api/categorias') return categoriasDemo;
      if (url === '/api/presentaciones') return presentacionesDemo;
      if (url === '/api/medios-pago') return [];
      if (url === '/api/costos') return { 101: 1500 };
      if (url === '/api/stock') return [{ idProductoTipoPresentacion: 101, stock: 5, stockMinimo: 2 }];
      if (url === '/api/productos/bajas') {
        return [{ id: 99, nombre: 'Producto Borrado Viejo', fechaBajaProducto: '2026-12-20T12:00:00' }];
      }
      return [];
    });
  });

  afterEach(() => {
    resetearCatalogo();
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
  });

  it('muestra la planilla con productos, precios, filtros con contador y búsqueda instantánea', async () => {
    renderProductos({ activos: ['costos', 'stock'] });

    await screen.findByRole('button', { name: 'Dogui Adulto' });
    expect(screen.getByRole('button', { name: 'Sabrosito Gatito' })).toBeInTheDocument();

    // Filtros con contador
    const filtros = screen.getByRole('group', { name: 'Filtros rápidos' });
    expect(within(filtros).getByRole('button', { name: /Sin código/ })).toHaveTextContent('2');
    expect(within(filtros).getByRole('button', { name: /Sin categoría/ })).toHaveTextContent('1');
    expect(within(filtros).getByRole('button', { name: /Sin foto/ })).toHaveTextContent('2');
    expect(within(filtros).getByRole('button', { name: /Sin costo/ })).toHaveTextContent('2');

    // Filtro rápido Sin categoría deja sólo Sabrosito
    fireEvent.click(within(filtros).getByRole('button', { name: /Sin categoría/ }));
    expect(screen.queryByRole('button', { name: 'Dogui Adulto' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sabrosito Gatito' })).toBeInTheDocument();

    // Quita filtro rápido y busca por texto con tipeo
    fireEvent.click(within(filtros).getByRole('button', { name: /Sin categoría/ }));
    const buscador = screen.getByLabelText('Buscar producto por nombre, tamaño o código');
    fireEvent.change(buscador, { target: { value: 'dgoui' } });
    expect(screen.getByRole('button', { name: 'Dogui Adulto' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sabrosito Gatito' })).not.toBeInTheDocument();
  });

  it('edita en celda con PATCH, cancela con Escape y conserva lo escrito ante error (código repetido)', async () => {
    const patchSpy = vi.spyOn(api, 'patch').mockImplementation(async (_url, body) => {
      if (body.sku === '7790001') {
        const err = new Error('Ese código ya está usado por Dogui Adulto (1Kg)');
        err.status = 409;
        throw err;
      }
      if (body.precio) {
        productosActuales = productosActuales.map((p) =>
          p.id === 1
            ? {
                ...p,
                presentaciones: p.presentaciones.map((ptp) =>
                  ptp.codTipoPresentacion === 1 ? { ...ptp, precio: body.precio } : ptp
                ),
              }
            : p
        );
      }
      return { ok: true };
    });

    renderProductos();
    const celdaPrecio = await screen.findByRole('button', { name: /Precio de Dogui Adulto 1Kg/ });

    // Clic -> edita precio -> Enter -> PATCH
    fireEvent.click(celdaPrecio);
    const inputPrecio = screen.getByLabelText('Precio de Dogui Adulto 1Kg');
    fireEvent.change(inputPrecio, { target: { value: '2.350' } });
    fireEvent.keyDown(inputPrecio, { key: 'Enter' });

    await waitFor(() => {
      expect(patchSpy).toHaveBeenCalledWith('/api/productos/1/presentaciones/1', { precio: 2350 });
    });

    // Escape cancela sin mandar PATCH
    const celdaCodigo = screen.getByRole('button', { name: /Código de Dogui Adulto 15kg/ });
    fireEvent.click(celdaCodigo);
    const inputCod = screen.getByLabelText('Código de Dogui Adulto 15kg');
    fireEvent.change(inputCod, { target: { value: '999999' } });
    fireEvent.keyDown(inputCod, { key: 'Escape' });
    expect(patchSpy).toHaveBeenCalledTimes(1);

    // Código repetido -> muestra error claro en la celda SIN perder lo escrito
    fireEvent.click(screen.getByRole('button', { name: /Código de Dogui Adulto 15kg/ }));
    const inputCodDup = screen.getByLabelText('Código de Dogui Adulto 15kg');
    fireEvent.change(inputCodDup, { target: { value: '7790001' } });
    fireEvent.keyDown(inputCodDup, { key: 'Enter' });

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Ese código ya está usado por Dogui Adulto (1Kg)'
      );
    });
    expect(screen.getByLabelText('Código de Dogui Adulto 15kg')).toHaveValue('7790001');
  });

  it('da de baja sin confirmación, permite Deshacer y también restaurar desde la papelera', async () => {
    const deleteSpy = vi.spyOn(api, 'delete').mockImplementation(async () => {
      productosActuales = productosActuales.filter((p) => p.id !== 2);
      return { ok: true };
    });
    const postSpy = vi.spyOn(api, 'post').mockImplementation(async (url) => {
      if (url === '/api/productos/2/restaurar') {
        productosActuales = crearProductosDemo();
      }
      return { ok: true };
    });

    renderProductos();
    await screen.findByRole('button', { name: 'Sabrosito Gatito' });

    fireEvent.click(screen.getByRole('button', { name: 'Dar de baja Sabrosito Gatito' }));

    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith('/api/productos/2');
    });

    // Aviso con Deshacer
    const btnDeshacer = await screen.findByRole('button', { name: 'Deshacer' });
    fireEvent.click(btnDeshacer);

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith('/api/productos/2/restaurar', {});
    });

    // Papelera
    fireEvent.click(screen.getByRole('button', { name: 'Papelera' }));
    await screen.findByText('Producto Borrado Viejo');
    fireEvent.click(screen.getByRole('button', { name: 'Restaurar' }));
    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith('/api/productos/99/restaurar', {});
    });
  });

  it('ficha de alta: avisa producto parecido, valida campos, soporta Guardar y cargar otro y cambios sin guardar', async () => {
    const uploadSpy = vi.spyOn(api, 'upload').mockResolvedValue({ id: 50 });

    renderProductos();
    await screen.findByRole('button', { name: 'Dogui Adulto' });

    fireEvent.click(screen.getByRole('button', { name: 'Nuevo' }));
    const dialog = screen.getByRole('dialog');

    // Validación al lado del campo si intenta guardar vacío
    fireEvent.change(within(dialog).getByLabelText('Precio renglón 1'), { target: { value: 'abc' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(within(dialog).getByText('Escribí el nombre del producto.')).toBeInTheDocument();
    expect(within(dialog).getByText('Ingresá un precio válido.')).toBeInTheDocument();

    // Aviso de producto parecido
    const inputNombre = within(dialog).getByLabelText('Nombre');
    fireEvent.change(inputNombre, { target: { value: 'Dogui Cachorro' } });
    expect(within(dialog).getByText(/Ya existe uno parecido/)).toBeInTheDocument();

    // Guardar y cargar otro
    fireEvent.change(within(dialog).getByLabelText('Precio renglón 1'), {
      target: { value: '2500' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar y cargar otro' }));

    await waitFor(() => {
      expect(uploadSpy).toHaveBeenCalledTimes(1);
    });
    // El nombre quedó vacío listo para el siguiente producto
    await waitFor(() => {
      expect(within(dialog).getByLabelText('Nombre')).toHaveValue('');
    });

    // Modifica algo y cierra -> avisa cambios sin guardar
    fireEvent.change(within(dialog).getByLabelText('Nombre'), { target: { value: 'Sin guardar' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cerrar' }));
    expect(screen.getByText('Cambios sin guardar')).toBeInTheDocument();
  });

  it('aumento masivo exige vista previa antes de aplicar y aplica al confirmar', async () => {
    const postSpy = vi.spyOn(api, 'post').mockImplementation(async (_url, body) => ({
      aplicado: body.aplicar,
      cambios: [
        {
          idProductoTipoPresentacion: 101,
          producto: 'Dogui Adulto',
          presentacion: '1Kg',
          antes: 2000,
          despues: 2200,
        },
      ],
    }));

    renderProductos();
    await screen.findByRole('button', { name: 'Dogui Adulto' });

    fireEvent.click(screen.getByRole('button', { name: /Aumento/ }));
    const dialog = screen.getByRole('dialog');

    // Antes de previsualizar no aparece el botón Aplicar
    expect(within(dialog).queryByRole('button', { name: /Aplicar a/ })).not.toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Ver cómo queda' }));

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith(
        '/api/precios/aumento',
        expect.objectContaining({ porcentaje: 10, redondeo: 50, aplicar: false })
      );
    });

    expect(within(dialog).getByText(/Vista previa \(1 cambio\)/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: /Aplicar a 1 precio/ }));

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith(
        '/api/precios/aumento',
        expect.objectContaining({ porcentaje: 10, redondeo: 50, aplicar: true })
      );
    });
  });

  it('modo Completar códigos guarda con Enter y pasa automáticamente al siguiente', async () => {
    const patchSpy = vi.spyOn(api, 'patch').mockResolvedValue({ ok: true });

    renderProductos();
    await screen.findByRole('button', { name: 'Dogui Adulto' });

    fireEvent.click(screen.getByRole('button', { name: /Completar códigos/i }));
    const dialog = screen.getByRole('dialog');

    expect(within(dialog).getByText('Dogui Adulto')).toBeInTheDocument();
    const input = within(dialog).getByPlaceholderText('Esperando código…');
    fireEvent.change(input, { target: { value: '7798888888888' } });
    fireEvent.submit(input.closest('form'));

    await waitFor(() => {
      expect(patchSpy).toHaveBeenCalledWith('/api/productos/1/presentaciones/4', {
        sku: '7798888888888',
      });
    });

    // Pasó solo al siguiente sin código: Sabrosito Gatito
    await waitFor(() => {
      expect(within(dialog).getByText('Sabrosito Gatito')).toBeInTheDocument();
    });
  });

  it('en modo sin conexión permite consultar pero deshabilita crear y editar con explicación clara', async () => {
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });

    renderProductos();
    await screen.findByRole('button', { name: 'Dogui Adulto' });

    expect(screen.getByText(/Sin conexión: podés consultar todos los productos/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nuevo' })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Precio de Dogui Adulto 1Kg/ })).toBeDisabled();
  });
});
