import { buscar } from '../../buscarLocal';
import { aNumero } from '../../components/CantidadTicket';

const COMPARADOR_ES = new Intl.Collator('es', { sensitivity: 'base', numeric: true });

export const kilosDe = (nombre) => {
  const m = /(\d+(?:[.,]\d+)?)\s*kg/i.exec(nombre || '');
  return m ? parseFloat(m[1].replace(',', '.')) : null;
};

export const nombrePresentacion = (ptp) =>
  ptp?.tipo_presentacion?.nombreTipoPresentacion ||
  ptp?.nombreTipoPresentacion ||
  ptp?.presentacion ||
  'Sin tamaño';

export const ordenarPresentaciones = (presentaciones) =>
  [...(presentaciones || [])].sort(
    (a, b) =>
      (kilosDe(nombrePresentacion(a)) ?? Number.MAX_SAFE_INTEGER) -
        (kilosDe(nombrePresentacion(b)) ?? Number.MAX_SAFE_INTEGER) ||
      COMPARADOR_ES.compare(nombrePresentacion(a), nombrePresentacion(b))
  );

export const nombreCategoriaDe = (catAsociada, categorias = []) => {
  if (catAsociada?.categoria?.nombreCategoria) return catAsociada.categoria.nombreCategoria;
  if (catAsociada?.nombreCategoria) return catAsociada.nombreCategoria;
  const encontrada = categorias.find((c) => c.codCategoria === catAsociada?.codCategoria);
  return encontrada?.nombreCategoria || '';
};

// Recargo sobre el costo (no margen sobre el precio): así lo pidió el dueño.
export const calcularRecargo = (precio, costo) => {
  const p = Number(precio);
  const c = Number(costo);
  if (!Number.isFinite(p) || !Number.isFinite(c) || c <= 0 || p <= 0) return null;
  const pesos = p - c;
  const porcentaje = Math.round((pesos / c) * 100);
  return { pesos, porcentaje };
};

export const parsearNumeroEntrada = (texto) => {
  const limpio = String(texto ?? '').trim();
  if (!limpio) return null;
  const n = aNumero(limpio);
  return Number.isFinite(n) ? n : NaN;
};

// Un lector apuntado a la celda equivocada escribe "7790001234567" como precio.
export const PRECIO_MAXIMO = 9_999_999;
export const errorDeNumero = (n) => {
  if (!Number.isFinite(n) || n < 0) return 'Número inválido';
  return n > PRECIO_MAXIMO ? 'Demasiado grande: ¿no será un código?' : '';
};

export const cumpleFiltroRapido = (producto, filtro, costosMap) => {
  const pres = producto.presentaciones || [];
  switch (filtro) {
    case 'sinCodigo':
      return pres.length === 0 || pres.some((p) => !String(p.sku || '').trim());
    case 'sinFoto':
      return !producto.imgUrlProducto;
    case 'sinCategoria':
      return !producto.categorias_asociadas?.length;
    case 'sinPrecio':
      return pres.length === 0 || pres.some((p) => !(Number(p.precio) > 0));
    case 'sinCosto':
      return pres.length === 0 || pres.some((p) => !(Number(costosMap?.get(p.id)) > 0));
    default:
      return true;
  }
};

export const contarFiltros = (productos, costosMap, moduloCostos) => {
  const conteos = {
    todos: productos.length,
    sinCodigo: 0,
    sinFoto: 0,
    sinCategoria: 0,
    sinPrecio: 0,
    sinCosto: 0,
  };
  for (const p of productos) {
    if (cumpleFiltroRapido(p, 'sinCodigo', costosMap)) conteos.sinCodigo += 1;
    if (cumpleFiltroRapido(p, 'sinFoto', costosMap)) conteos.sinFoto += 1;
    if (cumpleFiltroRapido(p, 'sinCategoria', costosMap)) conteos.sinCategoria += 1;
    if (cumpleFiltroRapido(p, 'sinPrecio', costosMap)) conteos.sinPrecio += 1;
    if (moduloCostos && cumpleFiltroRapido(p, 'sinCosto', costosMap)) conteos.sinCosto += 1;
  }
  return conteos;
};

export const filtrarProductos = (
  productos,
  { texto = '', filtroRapido = null, codCategoria = null, costosMap = null } = {}
) => {
  const q = texto.trim();
  let lista;
  if (q) {
    lista = buscar(productos, q, { categoria: codCategoria }).map((r) => r.producto);
  } else {
    lista = codCategoria
      ? productos.filter((p) =>
          (p.categorias_asociadas || []).some((c) => String(c.codCategoria) === String(codCategoria))
        )
      : productos;
    lista = [...lista].sort((a, b) => COMPARADOR_ES.compare(a.nombre || '', b.nombre || ''));
  }

  if (filtroRapido) {
    lista = lista.filter((p) => cumpleFiltroRapido(p, filtroRapido, costosMap));
  }
  return lista;
};

export const construirFilasPlanilla = (productos) => {
  const filas = [];
  for (const producto of productos) {
    const pres = ordenarPresentaciones(producto.presentaciones);
    if (pres.length === 0) {
      filas.push({
        key: `prod-${producto.id}-vacio`,
        producto,
        presentacion: null,
        esPrimeraDelProducto: true,
        totalPresentaciones: 1,
      });
    } else {
      pres.forEach((presentacion, idx) => {
        filas.push({
          key: `ptp-${presentacion.id ?? `${producto.id}-${presentacion.codTipoPresentacion}`}`,
          producto,
          presentacion,
          esPrimeraDelProducto: idx === 0,
          totalPresentaciones: pres.length,
        });
      });
    }
  }
  return filas;
};
