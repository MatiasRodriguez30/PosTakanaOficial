import { expect, it } from 'vitest';
import { leerPlata } from './Caja';
import { leerCosto } from './Compras';

it('lee los montos como se escriben acá', () => {
  for (const leer of [leerPlata, leerCosto]) {
    expect(leer('15.000')).toBe(15000);
    expect(leer('$ 1.234.567,50')).toBe(1234567.5);
    expect(leer('1500,5')).toBe(1500.5);
    expect(leer('1500.50')).toBe(1500.5);
    expect(leer('0')).toBe(0);
    expect(leer('hola')).toBeNaN();
  }
  expect(leerPlata('')).toBe(0);
  expect(leerCosto('')).toBeNaN();
});
