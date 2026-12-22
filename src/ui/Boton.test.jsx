import React from 'react';
import { expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { Boton } from './index';

it('ignora el doble toque mientras la acción sigue en curso, y después vuelve a andar', async () => {
  let terminar;
  const guardar = vi.fn(() => new Promise((r) => { terminar = r; }));
  render(<Boton onClick={() => guardar()}>Guardar</Boton>);
  const b = screen.getByText('Guardar');
  fireEvent.click(b); fireEvent.click(b);
  expect(guardar).toHaveBeenCalledTimes(1);
  await act(async () => terminar());
  fireEvent.click(b);
  expect(guardar).toHaveBeenCalledTimes(2);
});
