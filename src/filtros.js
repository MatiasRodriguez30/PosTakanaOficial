// Filtrar y ordenar el catálogo, sin React: lo usan Vender, Precios y Productos.
const ES = new Intl.Collator('es', { sensitivity: 'base', numeric: true });

// "15kg" → 15; "1 unidad" → null.
export const kilosDe = (nombre) => {
  const m = /(\d+(?:[.,]\d+)?)\s*kg/i.exec(nombre || '');
  return m ? parseFloat(m[1].replace(',', '.')) : null;
};
const kilosPtp = (p) => kilosDe(p.tipo_presentacion?.nombreTipoPresentacion);

/** Lo que se puede vender: saca los tamaños sin precio, y el producto que no tiene ninguno. */
export const tienePrecio = (p) => Number(p?.precio) > 0;
export const conPrecio = (productos) => productos.flatMap((p) => {
  const pres = (p.presentaciones || []).filter(tienePrecio);
  if (!pres.length) return [];
  return pres.length === p.presentaciones.length ? [p] : [{ ...p, presentaciones: pres }];
});

export const SIN_FILTROS = { categorias: [], tamanos: 'todo', orden: 'nombre' };
export const TAMANOS = [['todo', 'Todo'], ['suelto', 'Por kilo'], ['bolsa', 'Bolsas']];
export const ORDENES = [
  ['nombre', 'Por nombre'],
  ['barato', 'Más barato primero'],
  ['caro', 'Más caro primero'],
  ['kilo', 'Mejor precio por kilo'],
  ['vendidos', 'Más vendidos'],
];

export const entraEnTamano = (p, tamanos) => {
  if (tamanos === 'todo') return true;
  const kilos = kilosPtp(p);
  return kilos !== null && (tamanos === 'bolsa' ? kilos > 1 : kilos <= 1);
};
export const precioPorKilo = (p) => {
  const kilos = kilosPtp(p);
  return kilos > 0 && p.precio > 0 ? p.precio / kilos : null;
};

const codigosDe = (producto) => (producto.categorias_asociadas || []).map((c) => c.codCategoria);
const tieneTodas = (producto, categorias) => {
  const suyas = codigosDe(producto);
  return categorias.every((c) => suyas.includes(c));
};

/** Elegir varias categorías achica: Gato + Urinary = lo que es de las dos. */
export function filtrar(productos, { categorias = [], tamanos = 'todo', orden = 'nombre' } = {}, { uso = {}, costos = null, conservarOrden = false } = {}) {
  const lista = productos.filter((p) => tieneTodas(p, categorias) && (tamanos === 'todo' || (p.presentaciones || []).some((x) => entraEnTamano(x, tamanos))));
  if (orden === 'nombre' && conservarOrden) return lista; // resultados de búsqueda: manda el parecido
  const valor = (p) => {
    const pres = (p.presentaciones || []).filter((x) => entraEnTamano(x, tamanos));
    let v = [];
    if (orden === 'barato' || orden === 'caro') v = pres.map((x) => x.precio).filter((x) => x > 0);
    else if (orden === 'kilo') v = pres.map(precioPorKilo).filter((x) => x !== null);
    else if (orden === 'recargo') v = pres.filter((x) => costos?.get(x.id) > 0).map((x) => x.precio / costos.get(x.id));
    else if (orden === 'vendidos') return -(uso[p.id] || 0);
    if (!v.length) return Infinity; // sin dato: al final, sea cual sea el orden
    return orden === 'caro' ? -Math.max(...v) : Math.min(...v);
  };
  const valores = orden === 'nombre' ? null : new Map(lista.map((p) => [p, valor(p)]));
  return [...lista].sort((a, b) => {
    const [x, y] = valores ? [valores.get(a), valores.get(b)] : [0, 0];
    return (x === y ? 0 : x - y) || ES.compare(a.nombre || '', b.nombre || '');
  });
}

/** Las categorías que todavía sirven para seguir achicando, con cuántos productos quedarían. */
export function opcionesCategorias(productos, categorias, { categorias: elegidas = [], tamanos = 'todo' } = {}) {
  const cuenta = new Map();
  for (const p of filtrar(productos, { categorias: elegidas, tamanos }, { conservarOrden: true })) for (const c of new Set(codigosDe(p))) cuenta.set(c, (cuenta.get(c) || 0) + 1);
  return categorias
    .map((c) => ({ cod: c.codCategoria, nombre: c.nombreCategoria, cuantos: cuenta.get(c.codCategoria) || 0, elegida: elegidas.includes(c.codCategoria) }))
    .filter((c) => c.elegida || c.cuantos > 0)
    .sort((a, b) => b.elegida - a.elegida || b.cuantos - a.cuantos || ES.compare(a.nombre, b.nombre));
}

export const cuantosFiltros = (f) => f.categorias.length + (f.tamanos !== 'todo') + (f.orden !== 'nombre');
