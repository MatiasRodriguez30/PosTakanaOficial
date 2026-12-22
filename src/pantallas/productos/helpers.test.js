import { describe, it, expect } from 'vitest';
import {
  calcularRecargo,
  construirFilasPlanilla,
  contarFiltros,
  filtrarProductos,
  nombreCategoriaDe,
  ordenarPresentaciones,
} from './helpers';

const productosDemo = [
  {
    id: 1,
    nombre: 'Dogui Adulto',
    imgUrlProducto: '/static/dogui.jpg',
    categorias_asociadas: [{ codCategoria: 1, categoria: { nombreCategoria: 'Perro' } }],
    presentaciones: [
      { id: 10, codTipoPresentacion: 4, precio: 25000, sku: '7790001', tipo_presentacion: { nombreTipoPresentacion: '15kg' } },
      { id: 11, codTipoPresentacion: 1, precio: 2000, sku: '', tipo_presentacion: { nombreTipoPresentacion: '1Kg' } },
    ],
  },
  {
    id: 2,
    nombre: 'Sabrosito Gatito',
    imgUrlProducto: null,
    categorias_asociadas: [],
    presentaciones: [
      { id: 20, codTipoPresentacion: 1, precio: 0, sku: '7790002', tipo_presentacion: { nombreTipoPresentacion: '1Kg' } },
    ],
  },
];

describe('pantallas/productos/helpers', () => {
  it('ordena presentaciones de menor a mayor kilo y construye filas de planilla', () => {
    const ord = ordenarPresentaciones(productosDemo[0].presentaciones);
    expect(ord.map((p) => p.id)).toEqual([11, 10]);

    const filas = construirFilasPlanilla(productosDemo);
    expect(filas).toHaveLength(3);
    expect(filas[0].esPrimeraDelProducto).toBe(true);
    expect(filas[1].esPrimeraDelProducto).toBe(false);
    expect(filas[2].esPrimeraDelProducto).toBe(true);
  });

  it('cuenta los filtros rápidos incluyendo sinCosto cuando el módulo está activo', () => {
    const costos = new Map([[10, 18000]]);
    const c = contarFiltros(productosDemo, costos, true);
    expect(c).toEqual({
      todos: 2,
      sinCodigo: 1,
      sinFoto: 1,
      sinCategoria: 1,
      sinPrecio: 1,
      sinCosto: 2,
    });
  });

  it('filtra con búsqueda local sin acentos y filtros rápidos combinados', () => {
    expect(filtrarProductos(productosDemo, { texto: 'sabrsito' }).map((p) => p.id)).toEqual([2]);
    expect(filtrarProductos(productosDemo, { filtroRapido: 'sinCodigo' }).map((p) => p.id)).toEqual([1]);
    expect(filtrarProductos(productosDemo, { filtroRapido: 'sinCategoria' }).map((p) => p.id)).toEqual([2]);
    expect(filtrarProductos(productosDemo, { codCategoria: 1 }).map((p) => p.id)).toEqual([1]);
  });

  it('calcula el recargo sobre el costo en pesos y porcentaje y resuelve nombres de categorías', () => {
    expect(calcularRecargo(2500, 2000)).toEqual({ pesos: 500, porcentaje: 25 });
    expect(calcularRecargo(2000, 0)).toBeNull();
    expect(calcularRecargo(0, 1000)).toBeNull();
    expect(nombreCategoriaDe({ codCategoria: 1 }, [{ codCategoria: 1, nombreCategoria: 'Perro' }])).toBe('Perro');
  });
});
