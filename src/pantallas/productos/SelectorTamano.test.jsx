import React from 'react';
import { expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import SelectorTamano, { buscarTamanos } from './SelectorTamano';

const tamanos = ['1 unidad', '120 g', '20kg', '1Kg', '2kg', '1,5kg', '200 g'].map((nombreTipoPresentacion, i) => ({ codTipoPresentacion: i + 1, nombreTipoPresentacion }));
const nombres = (q) => buscarTamanos(tamanos, q).map((t) => t.nombreTipoPresentacion);

it('20 trae primero el de 20 kg; coma y punto valen lo mismo', () => {
  expect(nombres('20')).toEqual(['20kg', '200 g', '120 g']);
  expect(nombres('1.5')).toEqual(['1,5kg']);
  expect(nombres('').slice(0, 4)).toEqual(['1Kg', '1,5kg', '2kg', '20kg']);
});
it('escribir 20 y Enter elige, con la lista a la vista y sin enviar el formulario', () => {
  const onElegir = vi.fn(); const onSubmit = vi.fn();
  render(<form onSubmit={onSubmit}><SelectorTamano etiqueta="Tamaño" tamanos={tamanos} valor="" onElegir={onElegir} /></form>);
  const campo = screen.getByRole('combobox', { name: 'Tamaño' });
  fireEvent.focus(campo);
  expect(screen.getAllByRole('option')).toHaveLength(7);
  fireEvent.change(campo, { target: { value: '20' } });
  expect(screen.getAllByRole('option')).toHaveLength(3);
  expect(fireEvent.keyDown(campo, { key: 'Enter' })).toBe(false);
  expect(onElegir).toHaveBeenCalledWith('3');
  expect(screen.queryByRole('listbox')).toBeNull();
});
it('no deja repetir un tamaño y ofrece crear el que falta', () => {
  const onElegir = vi.fn(); const onCrear = vi.fn();
  render(<SelectorTamano etiqueta="Tamaño" tamanos={tamanos} valor="" usados={['3']} onElegir={onElegir} onCrear={onCrear} />);
  const campo = screen.getByRole('combobox');
  fireEvent.change(campo, { target: { value: '20kg' } });
  fireEvent.keyDown(campo, { key: 'Enter' });
  expect(onElegir).not.toHaveBeenCalled();
  fireEvent.change(campo, { target: { value: '22' } });
  fireEvent.click(screen.getByRole('option', { name: /Crear “22kg”/ }));
  expect(onCrear).toHaveBeenCalledWith('22kg');
});
