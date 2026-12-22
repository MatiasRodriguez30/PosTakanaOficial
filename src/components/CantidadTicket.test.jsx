import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import CantidadTicket, { aNumero } from './CantidadTicket';

const normEspacios = (str) => str.replace(/\u00a0/g, ' ');

describe('CantidadTicket', () => {
  it('suma y resta de a 0,5 redondeando a 2 decimales y sin bajar de 0,01', () => {
    const onCambiar = vi.fn();
    const { rerender } = render(
      <CantidadTicket cantidad={1} precio={1500} presentacion="1Kg" onCambiar={onCambiar} />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Sumar media unidad' }));
    expect(onCambiar).toHaveBeenLastCalledWith(1.5);

    fireEvent.click(screen.getByRole('button', { name: 'Restar media unidad' }));
    expect(onCambiar).toHaveBeenLastCalledWith(0.5);

    // Piso mínimo de 0,01 al restar desde 0,5 o 0,2
    rerender(
      <CantidadTicket cantidad={0.5} precio={1500} presentacion="1Kg" onCambiar={onCambiar} />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Restar media unidad' }));
    expect(onCambiar).toHaveBeenLastCalledWith(0.01);

    // Evita imprecisiones binarias como 0.1 + 0.5 = 0.6000000000000001
    rerender(
      <CantidadTicket cantidad={0.1} precio={1500} presentacion="1Kg" onCambiar={onCambiar} />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Sumar media unidad' }));
    expect(onCambiar).toHaveBeenLastCalledWith(0.6);
  });

  it('permite escribir cantidad con coma o punto y descarta entradas inválidas al salir', () => {
    const onCambiar = vi.fn();
    render(<CantidadTicket cantidad={1} precio={1500} presentacion="1Kg" onCambiar={onCambiar} />);

    const input = screen.getByLabelText('Cantidad');
    fireEvent.focus(input);

    fireEvent.change(input, { target: { value: '1,25' } });
    expect(onCambiar).toHaveBeenLastCalledWith(1.25);

    fireEvent.change(input, { target: { value: '2.5' } });
    expect(onCambiar).toHaveBeenLastCalledWith(2.5);

    onCambiar.mockClear();
    fireEvent.change(input, { target: { value: '0' } });
    fireEvent.change(input, { target: { value: '-2' } });
    fireEvent.change(input, { target: { value: 'abc' } });
    expect(onCambiar).not.toHaveBeenCalled();

    // Al hacer blur vuelve a mostrar la cantidad vigente formateada
    fireEvent.blur(input);
    expect(input).toHaveValue('1');
  });

  it('calcula cantidad exacta por importe ("dame $500") sin redondear para que dé justo el importe', () => {
    const onCambiar = vi.fn();
    render(<CantidadTicket cantidad={1} precio={1500} presentacion="1Kg" onCambiar={onCambiar} />);

    fireEvent.click(screen.getByRole('button', { name: '$ Por importe' }));
    const campoImporte = screen.getByLabelText('Importe en pesos');

    fireEvent.change(campoImporte, { target: { value: '500' } });
    fireEvent.keyDown(campoImporte, { key: 'Enter' });

    expect(onCambiar).toHaveBeenCalledTimes(1);
    const nuevaCantidad = onCambiar.mock.calls[0][0];
    expect(nuevaCantidad).toBe(500 / 1500);
    expect(nuevaCantidad * 1500).toBe(500);
  });

  it('acepta miles con punto y centavos con coma en el importe (formato argentino)', () => {
    const onCambiar = vi.fn();
    render(<CantidadTicket cantidad={1} precio={1000} presentacion="1Kg" onCambiar={onCambiar} />);

    fireEvent.click(screen.getByRole('button', { name: '$ Por importe' }));
    const campoImporte = screen.getByLabelText('Importe en pesos');

    fireEvent.change(campoImporte, { target: { value: '1.250,50' } });
    fireEvent.blur(campoImporte);

    expect(onCambiar).toHaveBeenCalledWith(1.2505);
  });

  it('cancela el modo importe con Escape y no cambia si el importe o el precio son <= 0', () => {
    const onCambiar = vi.fn();
    const { rerender } = render(
      <CantidadTicket cantidad={1} precio={1500} presentacion="1Kg" onCambiar={onCambiar} />
    );

    fireEvent.click(screen.getByRole('button', { name: '$ Por importe' }));
    const campoImporte = screen.getByLabelText('Importe en pesos');
    fireEvent.change(campoImporte, { target: { value: '500' } });
    fireEvent.keyDown(campoImporte, { key: 'Escape' });

    expect(onCambiar).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: '$ Por importe' })).toBeInTheDocument();

    // Importe vacío o 0 no dispara onCambiar
    fireEvent.click(screen.getByRole('button', { name: '$ Por importe' }));
    fireEvent.change(screen.getByLabelText('Importe en pesos'), { target: { value: '0' } });
    fireEvent.keyDown(screen.getByLabelText('Importe en pesos'), { key: 'Enter' });
    expect(onCambiar).not.toHaveBeenCalled();

    // Precio 0 no divide por cero ni dispara onCambiar
    rerender(<CantidadTicket cantidad={1} precio={0} presentacion="1Kg" onCambiar={onCambiar} />);
    fireEvent.click(screen.getByRole('button', { name: '$ Por importe' }));
    fireEvent.change(screen.getByLabelText('Importe en pesos'), { target: { value: '500' } });
    fireEvent.keyDown(screen.getByLabelText('Importe en pesos'), { key: 'Enter' });
    expect(onCambiar).not.toHaveBeenCalled();
  });

  it('aNumero interpreta miles y decimales correctamente en todos los casos límite', () => {
    expect(aNumero('1.250,50')).toBe(1250.5);
    expect(aNumero('500.50')).toBe(500.5);
    expect(aNumero('1.250')).toBe(1250);
    expect(aNumero('1.5')).toBe(1.5);
    expect(aNumero('12.500')).toBe(12500);
    expect(aNumero('1.250.000')).toBe(1250000);
    expect(aNumero('0.500')).toBe(0.5);
    expect(aNumero('500')).toBe(500);
    expect(Number.isNaN(aNumero(''))).toBe(true);
  });

  it('interpreta "500.50" en importe como quinientos con cincuenta centavos y no $50.050', () => {
    const onCambiar = vi.fn();
    render(<CantidadTicket cantidad={1} precio={1000} presentacion="1Kg" onCambiar={onCambiar} />);

    fireEvent.click(screen.getByRole('button', { name: '$ Por importe' }));
    const campoImporte = screen.getByLabelText('Importe en pesos');
    fireEvent.change(campoImporte, { target: { value: '500.50' } });
    fireEvent.keyDown(campoImporte, { key: 'Enter' });

    expect(onCambiar).toHaveBeenCalledWith(0.5005);
  });

  it('muestra equivalencia en gramos o kilos cuando la presentación está en kg y corresponde', () => {
    const { rerender, container } = render(
      <CantidadTicket
        cantidad={500 / 1500}
        precio={1500}
        presentacion="1Kg"
        onCambiar={vi.fn()}
      />
    );
    expect(normEspacios(container.textContent)).toContain('Equivale a 333 g · $ 500,00');

    // 1,5 unidades de bolsa de 1Kg -> muestra kg
    rerender(
      <CantidadTicket cantidad={1.5} precio={1500} presentacion="1 kg" onCambiar={vi.fn()} />
    );
    expect(normEspacios(container.textContent)).toContain('Equivale a 1,5 kg · $ 2.250,00');

    // Entero >= 1 kg -> no muestra equivalencia redundante
    rerender(
      <CantidadTicket cantidad={1} precio={1500} presentacion="1Kg" onCambiar={vi.fn()} />
    );
    expect(container.textContent).not.toContain('Equivale a');

    // Presentación fraccionaria menor a 1kg ("0,5 kg") con cantidad 1 -> 500 g
    rerender(
      <CantidadTicket cantidad={1} precio={800} presentacion="0,5 kg" onCambiar={vi.fn()} />
    );
    expect(normEspacios(container.textContent)).toContain('Equivale a 500 g · $ 800,00');

    // Presentación sin kg ("Unidad") -> nunca muestra equivalencia
    rerender(
      <CantidadTicket cantidad={0.5} precio={800} presentacion="Unidad" onCambiar={vi.fn()} />
    );
    expect(container.textContent).not.toContain('Equivale a');
  });
});
