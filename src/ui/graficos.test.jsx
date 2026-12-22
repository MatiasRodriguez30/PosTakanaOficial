import React from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { BarrasProporcionales, BarrasVerticales } from './graficos';

describe('graficos SVG', () => {
  it('renderiza barras verticales con SVG accesible y tabla oculta', () => {
    render(
      <BarrasVerticales
        titulo="Ventas por día"
        datos={[
          { etiqueta: '20/12', etiquetaLarga: '2026-12-20', valor: 10000, detalle: '2 ventas' },
          { etiqueta: '21/12', etiquetaLarga: '2026-12-21', valor: 0, detalle: '0 ventas' },
          { etiqueta: '22/12', etiquetaLarga: '2026-12-22', valor: 25000, detalle: '5 ventas' },
        ]}
      />
    );

    const img = screen.getByRole('list', { name: /Ventas por día/i });
    expect(img.tagName.toLowerCase()).toBe('svg');
    // Tabla sr-only accesible con los valores
    expect(screen.getByText('2026-12-22')).toBeInTheDocument();

    // Foco por teclado actualiza la lectura activa
    const barras = screen.getAllByRole('listitem');
    fireEvent.focus(barras[2]);
    expect(screen.getAllByText(/5 ventas/).length).toBeGreaterThanOrEqual(2);
  });

  it('muestra mensaje vacío cuando no hay datos', () => {
    render(<BarrasVerticales titulo="Vacío" datos={[]} vacio="Sin movimiento aún" />);
    expect(screen.getByText('Sin movimiento aún')).toBeInTheDocument();
  });

  it('renderiza barras proporcionales horizontales en SVG', () => {
    render(
      <BarrasProporcionales
        titulo="Medios"
        filas={[
          { clave: 'ef', etiqueta: 'Efectivo', valor: 30000, detalle: '60%' },
          { clave: 'tj', etiqueta: 'Tarjeta', valor: 20000, detalle: '40%' },
        ]}
      />
    );
    expect(screen.getByText('Efectivo')).toBeInTheDocument();
    expect(screen.getByText('Tarjeta')).toBeInTheDocument();
    expect(screen.getAllByRole('img')).toHaveLength(2);
  });
});
