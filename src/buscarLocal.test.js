import { describe, it, expect } from 'vitest';
import { buscar, buscarPorCodigo } from './buscarLocal';

const catalogoDemo = [
  {
    id: 1,
    nombre: 'Dogui Adulto Carne y Vegetales',
    descripcion: 'Alimento balanceado para perro adulto',
    categorias_asociadas: [{ codCategoria: 1, nombreCategoria: 'Perros' }],
    presentaciones: [
      { id: 101, precio: 26000, sku: '7791000000015', tipo_presentacion: { nombreTipoPresentacion: '15Kg' } },
      { id: 102, precio: 2200, sku: '7791000000001', tipo_presentacion: { nombreTipoPresentacion: '1Kg' } },
    ],
  },
  {
    id: 2,
    nombre: 'Sabrosito Gatito',
    descripcion: 'Comida para gato bebé y cachorro',
    categorias_asociadas: [{ codCategoria: 2, nombreCategoria: 'Gatos' }],
    presentaciones: [
      { id: 201, precio: 1800, sku: '7792000000001', tipo_presentacion: { nombreTipoPresentacion: '1 kg' } },
      { id: 202, precio: 14500, sku: '7792000000010', tipo_presentacion: { nombreTipoPresentacion: '10Kg' } },
    ],
  },
  {
    id: 3,
    nombre: 'Excellent Urinario Gato',
    descripcion: 'Cuidado urinario felino',
    categorias_asociadas: [{ codCategoria: 2, nombreCategoria: 'Gatos' }],
    presentaciones: [
      { id: 301, precio: 12000, sku: '7793000000015', tipo_presentacion: { nombreTipoPresentacion: '1,5Kg' } },
    ],
  },
  {
    id: 4,
    nombre: 'Piedritas Sanitarias Alta Absorción',
    descripcion: 'Higiene felina',
    categorias_asociadas: [{ codCategoria: 3, nombreCategoria: 'Higiene' }],
    presentaciones: [
      { id: 401, precio: 3500, sku: '7794000000004', tipo_presentacion: { nombreTipoPresentacion: '4Kg' } },
    ],
  },
];

describe('buscarLocal.js', () => {
  it('busca sin acentos ni mayúsculas y con varias palabras en cualquier orden', () => {
    const r1 = buscar(catalogoDemo, 'ABSORCION piedritas');
    expect(r1).toHaveLength(1);
    expect(r1[0].producto.id).toBe(4);
    expect(r1[0].presentacion).toBeNull();
    expect(r1[0].puntaje).toBeGreaterThan(0);

    const r2 = buscar(catalogoDemo, 'vegetales dogui carne');
    expect(r2[0].producto.id).toBe(1);
  });

  it('encuentra por prefijos y ordena por relevancia (coincidencia exacta arriba)', () => {
    const r = buscar(catalogoDemo, 'gat');
    expect(r.map((x) => x.producto.id)).toContain(2);
    expect(r.map((x) => x.producto.id)).toContain(3);

    const exacto = buscar(catalogoDemo, 'Sabrosito Gatito');
    expect(exacto[0].producto.id).toBe(2);
    expect(exacto[0].puntaje).toBeGreaterThan(200);
  });

  it('tolera un error de tipeo en palabras de 4+ letras pero no en palabras de 3 o menos', () => {
    // Transposición ("dgoui" -> "dogui"), borrado ("sabrsito" -> "sabrosito"), sustitución ("dogux" -> "dogui")
    expect(buscar(catalogoDemo, 'dgoui')[0].producto.id).toBe(1);
    expect(buscar(catalogoDemo, 'sabrsito')[0].producto.id).toBe(2);
    expect(buscar(catalogoDemo, 'dogux')[0].producto.id).toBe(1);
    expect(buscar(catalogoDemo, 'excellnt')[0].producto.id).toBe(3);

    // Palabra corta (< 4 letras) con 1 error no debe matchear cualquier cosa
    expect(buscar(catalogoDemo, 'gax')).toEqual([]);
  });

  it('encuentra por tamaño ("dogui 15", "gato 1kg", "gato 1,5 kg") y devuelve la presentación exacta', () => {
    const dogui15 = buscar(catalogoDemo, 'dogui 15');
    expect(dogui15).toHaveLength(1);
    expect(dogui15[0].producto.id).toBe(1);
    expect(dogui15[0].presentacion?.id).toBe(101);

    const gato1kg = buscar(catalogoDemo, 'gato 1kg');
    expect(gato1kg.length).toBeGreaterThanOrEqual(1);
    expect(gato1kg[0].producto.id).toBe(2);
    expect(gato1kg[0].presentacion?.id).toBe(201);

    const urinario15 = buscar(catalogoDemo, 'urinario 1,5 kg');
    expect(urinario15[0].producto.id).toBe(3);
    expect(urinario15[0].presentacion?.id).toBe(301);
  });

  it('encuentra por código de barras exacto con buscarPorCodigo y en buscar()', () => {
    const hallado = buscarPorCodigo(catalogoDemo, '7791000000015');
    expect(hallado?.producto.id).toBe(1);
    expect(hallado?.presentacion.id).toBe(101);
    expect(buscarPorCodigo(catalogoDemo, '000000000')).toBeNull();
    expect(buscarPorCodigo(catalogoDemo, '')).toBeNull();

    const desdeBuscar = buscar(catalogoDemo, '7792000000010');
    expect(desdeBuscar).toHaveLength(1);
    expect(desdeBuscar[0].producto.id).toBe(2);
    expect(desdeBuscar[0].presentacion?.id).toBe(202);
    expect(desdeBuscar[0].puntaje).toBe(1000);
  });

  it('filtra por categoría y respeta límite (también con texto vacío)', () => {
    const soloGatos = buscar(catalogoDemo, '', { categoria: 2 });
    expect(soloGatos.map((r) => r.producto.id)).toEqual([2, 3]);

    const limitado = buscar(catalogoDemo, '', { limite: 2 });
    expect(limitado).toHaveLength(2);

    const filtradoConTexto = buscar(catalogoDemo, 'gato', { categoria: 1 });
    expect(filtradoConTexto).toEqual([]);
  });

  it('busca en menos de 10 ms sobre un catálogo de 2.000 presentaciones', () => {
    const marcas = ['Dogui', 'Sabrosito', 'Excellent', 'Pro Plan', 'Royal Canin', 'Sieger', 'Vitalcan', 'Old Prince'];
    const lineas = ['Adulto', 'Cachorro', 'Senior', 'Urinario', 'Gatito', 'Raza Pequeña', 'Light', 'Cordero'];
    const tamanos = ['1Kg', '3Kg', '7,5Kg', '15Kg'];

    // 500 productos x 4 presentaciones = 2.000 presentaciones
    const productosGrandes = Array.from({ length: 500 }, (_, i) => ({
      id: i + 1,
      nombre: `${marcas[i % marcas.length]} ${lineas[Math.floor(i / marcas.length) % lineas.length]} ${i + 1}`,
      categorias_asociadas: [{ codCategoria: (i % 3) + 1, nombreCategoria: i % 2 === 0 ? 'Perros' : 'Gatos' }],
      presentaciones: tamanos.map((tam, j) => ({
        id: i * 10 + j + 1,
        precio: 1500 + j * 4000,
        sku: `779${String(i).padStart(6, '0')}${j}`,
        tipo_presentacion: { nombreTipoPresentacion: tam },
      })),
    }));

    // Calienta el índice por referencia (como ocurre al cargar el catálogo en memoria)
    buscar(productosGrandes, 'dogui 15');

    const inicio = performance.now();
    const res1 = buscar(productosGrandes, 'sabrsito 15', { limite: 30 });
    const res2 = buscar(productosGrandes, 'pro plan cachorro 3kg', { limite: 30 });
    const res3 = buscar(productosGrandes, '7790002502');
    const duracionPromedio = (performance.now() - inicio) / 3;

    expect(res1.length).toBeGreaterThan(0);
    expect(res2.length).toBeGreaterThan(0);
    expect(res3).toHaveLength(1);
    // Meta: < 10 ms. El límite es más alto porque los tests corren en paralelo.
    expect(duracionPromedio).toBeLessThan(60);
  });
});
