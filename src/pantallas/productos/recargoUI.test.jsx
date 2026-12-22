import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { api } from '../../api';
import { Avisos } from '../../ui';
import FichaProducto from './FichaProducto';
import ModalAumento from './ModalAumento';
import PlanillaProductos from './PlanillaProductos';
import { guardarPasoRedondeo } from './recargo';

const categoriasDemo = [{ codCategoria: 1, nombreCategoria: 'Perro' }];
const presentacionesDemo = [
  { codTipoPresentacion: 1, nombreTipoPresentacion: '15kg', requiereCodigoInterno: false },
];

const productoDemo = {
  id: 10,
  nombre: 'Dogui Adulto',
  imgUrlProducto: null,
  categorias_asociadas: [{ codCategoria: 1, categoria: { nombreCategoria: 'Perro' } }],
  presentaciones: [
    {
      id: 101,
      codTipoPresentacion: 1,
      precio: 31750,
      sku: '7790001',
      tipo_presentacion: { nombreTipoPresentacion: '15kg', codTipoPresentacion: 1 },
    },
  ],
};

const productoSinCosto = {
  id: 11,
  nombre: 'Sabrosito Gato',
  imgUrlProducto: null,
  categorias_asociadas: [],
  presentaciones: [
    {
      id: 201,
      codTipoPresentacion: 1,
      precio: 1800,
      sku: '',
      tipo_presentacion: { nombreTipoPresentacion: '15kg', codTipoPresentacion: 1 },
    },
  ],
};

describe('Recargo editable en FichaProducto, PlanillaProductos y ModalAumento', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('FichaProducto con costos: orden Costo -> Recargo % -> Precio, cálculo con redondeo, "daba $" y sin tocar precio si no se tocó recargo', async () => {
    const uploadSpy = vi.spyOn(api, 'upload').mockResolvedValue({ id: 10 });
    const onGuardado = vi.fn().mockResolvedValue();
    const onCerrar = vi.fn();

    render(
      <FichaProducto
        abierta
        producto={productoDemo}
        productos={[productoDemo]}
        categorias={categoriasDemo}
        presentaciones={presentacionesDemo}
        costosMap={new Map([[101, 24400]])}
        stockMap={new Map()}
        verCostos
        verStock={false}
        onCerrar={onCerrar}
        onGuardado={onGuardado}
        onAbrirExistente={vi.fn()}
        onDuplicar={vi.fn()}
        onBaja={vi.fn()}
        onRefrescarCatalogo={vi.fn()}
      />
    );

    const dialog = screen.getByRole('dialog');
    const inputCosto = within(dialog).getByLabelText('Costo renglón 1');
    const inputRecargo = within(dialog).getByLabelText('Recargo renglón 1');
    const inputPrecio = within(dialog).getByLabelText('Precio renglón 1');

    // Orden en DOM: Costo antes de Recargo, Recargo antes de Precio
    expect(
      inputCosto.compareDocumentPosition(inputRecargo) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(
      inputRecargo.compareDocumentPosition(inputPrecio) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();

    // Inicial: costo 24400, precio 31750 -> recargo 30,1 y resumen visible
    expect(inputCosto).toHaveValue('24400');
    expect(inputRecargo).toHaveValue('30,1');
    expect(inputPrecio).toHaveValue('31750');
    expect(within(dialog).getByText(/Ganás/)).toHaveTextContent(
      /Ganás \$\s*7\.350 · recargo real 30,1 %/
    );

    // SIN haber tocado recargo, cambiar el costo NUNCA cambia el precio solo
    fireEvent.change(inputCosto, { target: { value: '25000' } });
    expect(inputPrecio).toHaveValue('31750');
    expect(inputRecargo).toHaveValue('27');

    // Ahora escribir recargo "25%" sobre costo 25405 -> bruto 31756,25, redondeado a $50 = 31750
    fireEvent.change(inputCosto, { target: { value: '25405' } });
    expect(inputPrecio).toHaveValue('31750'); // sigue sin tocarse recargo
    fireEvent.change(inputRecargo, { target: { value: '25%' } });
    expect(inputPrecio).toHaveValue('31750');
    expect(within(dialog).getByText(/daba \$\s*31\.756,25/)).toBeInTheDocument();

    // Cambiar el costo DESPUÉS de haber escrito recargo sí recalcula el precio
    fireEvent.change(inputCosto, { target: { value: '20.000' } });
    expect(inputPrecio).toHaveValue('25000');

    // Selector de redondeo recordado en el equipo y recalcula cuando recargo fue tocado
    fireEvent.change(inputCosto, { target: { value: '25405' } });
    fireEvent.change(within(dialog).getByLabelText('Redondeo'), { target: { value: '100' } });
    expect(localStorage.getItem('TAKANA_REDONDEO_RECARGO')).toBe('100');
    expect(inputPrecio).toHaveValue('31800');
    expect(within(dialog).getByText(/daba \$\s*31\.756,25/)).toBeInTheDocument();

    // Escribir precio manualmente recalcula el recargo y suelta el recargo para futuros cambios de costo
    fireEvent.change(inputPrecio, { target: { value: '30000' } });
    expect(inputRecargo).toHaveValue('18,1');
    fireEvent.change(inputCosto, { target: { value: '25000' } });
    expect(inputPrecio).toHaveValue('30000');
    expect(inputRecargo).toHaveValue('20');

    // Guardar NO manda recargo al servidor
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(uploadSpy).toHaveBeenCalledTimes(1));
    const formDataEnviado = uploadSpy.mock.calls[0][1];
    const presEnviadas = JSON.parse(formDataEnviado.get('presentaciones'));
    expect(presEnviadas[0]).toEqual({
      codTipoPresentacion: 1,
      precio: 30000,
      sku: '7790001',
      costo: 25000,
    });
    expect('recargo' in presEnviadas[0]).toBe(false);
  });

  it('FichaProducto maneja bordes: recargo negativo (bajo costo en rojo), costo 0, vacío, PRECIO_MAXIMO y módulo costos apagado', () => {
    const { rerender } = render(
      <FichaProducto
        abierta
        producto={null}
        productos={[]}
        categorias={categoriasDemo}
        presentaciones={presentacionesDemo}
        costosMap={new Map()}
        stockMap={new Map()}
        verCostos
        verStock={false}
        onCerrar={vi.fn()}
        onGuardado={vi.fn()}
        onAbrirExistente={vi.fn()}
        onDuplicar={vi.fn()}
        onBaja={vi.fn()}
        onRefrescarCatalogo={vi.fn()}
      />
    );

    const dialog = screen.getByRole('dialog');
    const inputCosto = within(dialog).getByLabelText('Costo renglón 1');
    const inputRecargo = within(dialog).getByLabelText('Recargo renglón 1');
    const inputPrecio = within(dialog).getByLabelText('Precio renglón 1');

    // Costo 0
    fireEvent.change(inputCosto, { target: { value: '0' } });
    expect(within(dialog).getByText(/Con costo \$ 0 no se puede calcular/)).toBeInTheDocument();

    // Negativo (vender bajo costo): permitido y avisado en rojo
    fireEvent.change(inputCosto, { target: { value: '1000' } });
    fireEvent.change(inputRecargo, { target: { value: '-15' } });
    expect(inputPrecio).toHaveValue('850');
    const avisoBajo = within(dialog).getByText(/Vendés bajo costo/);
    expect(avisoBajo).toHaveTextContent(/perdés \$\s*150 · recargo real -15 %/);
    expect(avisoBajo.className).toContain('text-red-700');

    // Tope PRECIO_MAXIMO
    fireEvent.change(inputCosto, { target: { value: '5000000' } });
    fireEvent.change(inputRecargo, { target: { value: '200' } });
    expect(within(dialog).getByText(/supera el máximo permitido/i)).toBeInTheDocument();

    // Recargo vacío no borra el precio
    fireEvent.change(inputRecargo, { target: { value: '' } });
    expect(inputPrecio).toHaveValue('15000000');

    // Con módulo costos apagado no aparece nada de esto
    rerender(
      <FichaProducto
        abierta
        producto={null}
        productos={[]}
        categorias={categoriasDemo}
        presentaciones={presentacionesDemo}
        costosMap={new Map()}
        stockMap={new Map()}
        verCostos={false}
        verStock={false}
        onCerrar={vi.fn()}
        onGuardado={vi.fn()}
        onAbrirExistente={vi.fn()}
        onDuplicar={vi.fn()}
        onBaja={vi.fn()}
        onRefrescarCatalogo={vi.fn()}
      />
    );

    expect(within(dialog).queryByLabelText('Costo renglón 1')).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText('Recargo renglón 1')).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText('Redondeo')).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/Ganás|recargo real|Cargá el costo/i)).not.toBeInTheDocument();
  });

  it('PlanillaProductos permite editar Recargo, guarda el PRECIO redondeado, avisa "Precio: $ ...", explica falta de costo y conserva la navegación', async () => {
    guardarPasoRedondeo(50);
    const onEditarCelda = vi.fn().mockResolvedValue();
    const productoPlanilla = {
      ...productoDemo,
      presentaciones: [{ ...productoDemo.presentaciones[0], precio: 28000 }],
    };

    render(
      <>
        <PlanillaProductos
          productos={[productoPlanilla, productoSinCosto]}
          categorias={categoriasDemo}
          costosMap={new Map([[101, 24425]])}
          stockMap={new Map([[101, { stockMinimo: 2 }]])}
          verCostos
          verStock
          seleccionados={new Set()}
          onToggleSeleccion={vi.fn()}
          onToggleTodos={vi.fn()}
          onEditarCelda={onEditarCelda}
          onAbrirFicha={vi.fn()}
          onDuplicar={vi.fn()}
          onBaja={vi.fn()}
        />
        <Avisos />
      </>
    );

    // Índices de navegación preservados: precio=0, código=1, costo=2, recargo=4, stock=3
    expect(document.querySelector('[data-celda="0:0"]')).toBeInTheDocument();
    expect(document.querySelector('[data-celda="0:1"]')).toBeInTheDocument();
    expect(document.querySelector('[data-celda="0:2"]')).toBeInTheDocument();
    expect(document.querySelector('[data-celda="0:4"]')).toBeInTheDocument();
    expect(document.querySelector('[data-celda="0:3"]')).toBeInTheDocument();

    // Navegación con flecha derecha desde costo (2) -> recargo (4) -> stock mín. (3)
    const btnCosto = document.querySelector('[data-celda="0:2"]');
    btnCosto.focus();
    fireEvent.keyDown(btnCosto, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(document.querySelector('[data-celda="0:4"]'));
    fireEvent.keyDown(document.activeElement, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(document.querySelector('[data-celda="0:3"]'));

    // Editar recargo en fila 0: costo 24425 + 30% = 31752,5 -> a $50 = 31750
    const celdaRecargo = screen.getByRole('button', { name: /Recargo de Dogui Adulto 15kg/ });
    fireEvent.click(celdaRecargo);
    const inputRec = screen.getByLabelText('Recargo de Dogui Adulto 15kg');
    fireEvent.change(inputRec, { target: { value: '30' } });
    fireEvent.keyDown(inputRec, { key: 'Enter' });

    await waitFor(() => {
      expect(onEditarCelda).toHaveBeenCalledWith(productoPlanilla, productoPlanilla.presentaciones[0], {
        precio: 31750,
      });
    });

    // Avisa "Precio: $ 31.750"
    expect(await screen.findByText(/Precio: \$\s*31\.750/)).toBeInTheDocument();

    // Tope PRECIO_MAXIMO: no manda PATCH y muestra error
    fireEvent.click(screen.getByRole('button', { name: /Recargo de Dogui Adulto 15kg/ }));
    const inputMax = screen.getByLabelText('Recargo de Dogui Adulto 15kg');
    fireEvent.change(inputMax, { target: { value: '50000' } });
    fireEvent.keyDown(inputMax, { key: 'Enter' });
    expect(screen.getByRole('alert')).toHaveTextContent(/Demasiado grande/i);
    expect(onEditarCelda).toHaveBeenCalledTimes(1);

    // Escape cancela sin guardar
    fireEvent.keyDown(inputMax, { key: 'Escape' });
    expect(onEditarCelda).toHaveBeenCalledTimes(1);

    // Recargo negativo (bajo costo): permitido y avisa
    fireEvent.click(screen.getByRole('button', { name: /Recargo de Dogui Adulto 15kg/ }));
    const inputNeg = screen.getByLabelText('Recargo de Dogui Adulto 15kg');
    fireEvent.change(inputNeg, { target: { value: '-10%' } });
    fireEvent.keyDown(inputNeg, { key: 'Enter' });
    await waitFor(() => {
      expect(onEditarCelda).toHaveBeenCalledWith(productoPlanilla, productoPlanilla.presentaciones[0], {
        precio: 22000,
      });
    });
    expect(await screen.findByText(/Precio: \$\s*22\.000 \(bajo costo\)/)).toBeInTheDocument();

    // Fila sin costo explica que falta el costo y no abre input
    const celdaSinCosto = screen.getByRole('button', { name: /Recargo de Sabrosito Gato 15kg/ });
    expect(celdaSinCosto).toHaveTextContent('Falta costo');
    fireEvent.click(celdaSinCosto);
    expect(screen.getByText('Cargá el costo primero')).toBeInTheDocument();
    expect(screen.queryByLabelText('Recargo de Sabrosito Gato 15kg')).not.toBeInTheDocument();
  });

  it('ModalAumento usa los mismos nombres de redondeo y no incluye pasos que el back no acepta (500, 1000)', () => {
    render(
      <ModalAumento
        abierta
        onCerrar={vi.fn()}
        productosFiltrados={[productoDemo]}
        seleccionados={new Set()}
        totalProductos={1}
        onAplicado={vi.fn()}
      />
    );

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('button', { name: 'Sin redondeo' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'A $10' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'A $50' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'A $100' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /500/ })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /1\.000/ })).not.toBeInTheDocument();
  });
});
