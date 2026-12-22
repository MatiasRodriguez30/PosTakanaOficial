import { expect, it } from 'vitest';
import { filtrar, opcionesCategorias } from './filtros';
import { vecino } from './teclado';

let id = 0;
const prod = (nombre, cats, ...pres) => ({ id: ++id, nombre, categorias_asociadas: cats.map((codCategoria) => ({ codCategoria })),
  presentaciones: pres.map(([t, precio]) => ({ id: ++id, precio, tipo_presentacion: { nombreTipoPresentacion: t } })) });
const [GATO, PERRO, URINARY] = [1, 2, 3];
const cats = [{ codCategoria: GATO, nombreCategoria: 'Gato' }, { codCategoria: PERRO, nombreCategoria: 'Perro' }, { codCategoria: URINARY, nombreCategoria: 'Urinary' }];
const lista = [
  prod('Caro', [GATO], ['1Kg', 9000], ['15kg', 90000]),
  prod('Barato', [GATO, URINARY], ['1Kg', 3000], ['10kg', 40000]),
  prod('Medio', [PERRO], ['20kg', 50000]),
  prod('Sin precio', [GATO], ['1Kg', 0]),
  prod('Escoba', [], ['1 unidad', 500]),
];
const nombres = (f, extra) => filtrar(lista, f, extra).map((p) => p.nombre);

it('algo para gato, del más barato al más caro; lo que no tiene precio va al final', () => {
  expect(nombres({ categorias: [GATO], orden: 'barato' })).toEqual(['Barato', 'Caro', 'Sin precio']);
  expect(nombres({ categorias: [GATO], orden: 'caro' })).toEqual(['Caro', 'Barato', 'Sin precio']);
});
it('el tamaño cambia qué precio se compara', () => {
  expect(nombres({ tamanos: 'bolsa', orden: 'barato' })).toEqual(['Barato', 'Medio', 'Caro']);
  expect(nombres({ tamanos: 'bolsa', orden: 'kilo' })).toEqual(['Medio', 'Barato', 'Caro']);
  expect(nombres({ tamanos: 'suelto' })).not.toContain('Escoba');
});
it('dos categorías achican y sólo se ofrecen las que todavía combinan', () => {
  expect(nombres({ categorias: [GATO, URINARY] })).toEqual(['Barato']);
  const o = opcionesCategorias(lista, cats, { categorias: [GATO], tamanos: 'todo' });
  expect(o.map((x) => [x.nombre, x.cuantos])).toEqual([['Gato', 3], ['Urinary', 1]]);
});
it('una búsqueda conserva su orden salvo que se pida otro', () => {
  expect(nombres({}, { conservarOrden: true })[0]).toBe('Caro');
  expect(nombres({ orden: 'barato' }, { conservarOrden: true })[0]).toBe('Escoba');
});
it('las flechas van a lo que se ve debajo, no al siguiente de la lista', () => {
  const r = (left, top) => ({ left, right: left + 90, top, bottom: top + 40 });
  const grilla = [r(0, 0), r(100, 0), r(300, 0), r(0, 60), r(300, 100)];
  expect(vecino(grilla, 2, 'abajo')).toBe(4);
  expect(vecino(grilla, 0, 'abajo')).toBe(3);
  expect(vecino(grilla, 3, 'arriba')).toBe(0);
  expect(vecino(grilla, 1, 'derecha')).toBe(2);
  expect(vecino(grilla, 0, 'arriba')).toBe(-1);
});
