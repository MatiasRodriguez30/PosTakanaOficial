import { describe, expect, it } from 'vitest';
import { conPrecio } from '../../filtros';
import { buscarEnFotos, cambiosDeEstante, loQueHabia, parteDeLaFoto } from './helpersLugares';

const v = (texto, producto, kg, caja, foto = 'a', confianza = 0.9) => ({ texto, producto, idProducto: producto ? producto.length : null, kg, caja, foto, confianza, fecha: '2026-12-20T10:00:00' });
const vistas = [
  v('Vagoneta Gatos Gourmet', 'Vagoneta Adulto Gato', 20, [0, 0, 300, 300]),
  v('Vagoneta Gatos Gourmet', 'Vagoneta Adulto Gato', 20, [310, 0, 600, 300]),
  v('Vagoneta Cachorros', 'Vagoneta Cachorro Perro', 1.5, [700, 700, 900, 900], 'b'),
  v('Agility Perros', null, 15, [400, 400, 600, 600], 'b', 0.4),
];

describe('buscar en las fotos', () => {
  it('junta las bolsas iguales de una foto y busca por marca, animal y kilos exactos', () => {
    expect(buscarEnFotos(vistas, 'vagoneta gatos 20')).toMatchObject([{ titulo: 'Vagoneta Adulto Gato', kilos: '20 kg', cajas: [[0, 0, 300, 300], [310, 0, 600, 300]] }]);
    expect(buscarEnFotos(vistas, 'VAGONETA 20kg')).toHaveLength(1);
    expect(buscarEnFotos(vistas, '15 kg').map((g) => g.titulo)).toEqual(['Agility Perros']); // 1,5 no es 15
    expect(buscarEnFotos(vistas, 'whiskas')).toEqual([]);
    expect(buscarEnFotos(vistas, '').at(-1)).toMatchObject({ titulo: 'Agility Perros', seguro: false });
  });

  it('dice la parte de la foto con palabras', () => {
    expect([[0, 0, 300, 300], [400, 400, 600, 600], [700, 700, 900, 900]].map(parteDeLaFoto)).toEqual(['arriba, a la izquierda', 'a media altura, en el centro', 'abajo, a la derecha']);
  });
});

it('conPrecio saca los tamaños sin precio y el producto que se queda sin ninguno', () => {
  const entero = { id: 1, presentaciones: [{ id: 1, precio: 100 }] };
  const r = conPrecio([entero, { id: 2, presentaciones: [{ id: 2, precio: 0 }, { id: 3, precio: 5 }] }, { id: 3, presentaciones: [{ id: 4, precio: 0 }] }, { id: 4 }]);
  expect(r[0]).toBe(entero);
  expect(r).toEqual([entero, { id: 2, presentaciones: [{ id: 3, precio: 5 }] }]);
});

it('cuenta qué cambió en un estante sin prometer de cuál de los dos salió', () => {
  const c = (extra) => ({ producto: 'Voraz', presentacion: '15kg', habia: 4, vendidas: 0, entraron: 0, quedan: 4, seMovio: true, tambienEn: [], ...extra });
  expect(cambiosDeEstante({ contenido: [c({ vendidas: 1, quedan: 3 }), c({ vendidas: 2, tambienEn: ['Fondo'] }), c({ entraron: 5 }), c(), c({ seMovio: false })] })).toEqual([
    'vendiste 1 Voraz 15kg (quedan 3)', 'vendiste 2 Voraz 15kg (también está en Fondo)', 'entraron 5 Voraz 15kg', 'se movió Voraz 15kg',
  ]);
  expect(loQueHabia({ contenido: [c({ idProductoTipoPresentacion: 7, quedan: 3 }), c({ quedan: 0 })] })).toMatchObject([{ idProductoTipoPresentacion: 7, cantidad: 3 }]);
  expect(loQueHabia(null)).toEqual([]);
});
