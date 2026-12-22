import React from 'react';
import { afterEach, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { FotoProducto, guardarAhorro, leerAhorro, rutaMini } from './fotos';

const URL_FOTO = '/static/uploads/abc.webp';
afterEach(() => { cleanup(); localStorage.clear(); delete navigator.connection; });

it('en las listas baja la miniatura, y si falta, la grande', () => {
  expect(rutaMini('/static/uploads/vieja.jpg')).toBe('/static/uploads/mini/vieja.webp');
  render(<FotoProducto url={URL_FOTO} alt="Voraz"><span>sin foto</span></FotoProducto>);
  expect(screen.getByAltText('Voraz').src).toContain('/static/uploads/mini/abc.webp');
  fireEvent.error(screen.getByAltText('Voraz'));
  expect(screen.getByAltText('Voraz').src).toMatch(/uploads\/abc\.webp$/);
  fireEvent.error(screen.getByAltText('Voraz'));
  expect(screen.getByText('sin foto')).toBeInTheDocument();
});

it('con el ahorro prendido no pide ninguna foto, y respeta el del navegador si nunca se eligió', () => {
  render(<FotoProducto url={URL_FOTO} alt="Voraz" />);
  act(() => guardarAhorro(true));
  expect(screen.queryByAltText('Voraz')).toBeNull();
  act(() => guardarAhorro(false));
  expect(screen.getByAltText('Voraz')).toBeInTheDocument();
  Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true });
  expect(leerAhorro()).toBe(false); // lo elegido a mano manda
  localStorage.clear();
  expect(leerAhorro()).toBe(true);
});
