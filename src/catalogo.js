import { useEffect, useSyncExternalStore } from 'react';
import { api } from './api';
import { guardarCatalogo, leerCatalogo } from './sinConexion';

export const EVENTO_CATALOGO = 'takana-catalogo-actualizado';
const UMBRAL_REFRESCO_MS = 2 * 60 * 1000;

const normalizarDesdeCache = (guardado) => {
  if (!guardado || typeof guardado !== 'object') return null;
  const productos = Array.isArray(guardado.productos)
    ? guardado.productos
    : Array.isArray(guardado.prods)
      ? guardado.prods
      : [];
  const categorias = Array.isArray(guardado.categorias)
    ? guardado.categorias
    : Array.isArray(guardado.cats)
      ? guardado.cats
      : [];
  const presentaciones = Array.isArray(guardado.presentaciones)
    ? guardado.presentaciones
    : Array.isArray(guardado.pres)
      ? guardado.pres
      : [];
  const mediosPago = Array.isArray(guardado.mediosPago)
    ? guardado.mediosPago
    : Array.isArray(guardado.pagos)
      ? guardado.pagos
      : [];
  return {
    productos,
    categorias,
    presentaciones,
    mediosPago,
    guardadoEn: guardado.guardadoEn || null,
  };
};

let estado = null;
let otraVuelta = null;
let promesaEnVuelo = null;
let iniciado = false;
let ultimaActualizacionMs = 0;
let listenersGlobalesActivos = false;
let suscriptoresActivos = 0;
const listenersEstado = new Set();
const listenersActualizacion = new Set();

const crearEstadoInicial = () => {
  const cache = normalizarDesdeCache(leerCatalogo());
  if (cache) {
    const fechaCacheMs = cache.guardadoEn ? Date.parse(cache.guardadoEn) : 0;
    ultimaActualizacionMs = Number.isFinite(fechaCacheMs) ? fechaCacheMs : 0;
    return {
      productos: cache.productos,
      categorias: cache.categorias,
      presentaciones: cache.presentaciones,
      mediosPago: cache.mediosPago,
      cargando: false,
      desactualizado: true,
    };
  }
  ultimaActualizacionMs = 0;
  return {
    productos: [],
    categorias: [],
    presentaciones: [],
    mediosPago: [],
    cargando: true,
    desactualizado: false,
  };
};

const asegurarEstado = () => {
  if (!estado) estado = crearEstadoInicial();
  return estado;
};

const emitir = () => {
  for (const fn of listenersEstado) fn();
};

const actualizarEstado = (parcial) => {
  estado = { ...asegurarEstado(), ...parcial };
  emitir();
};

export const suscribirActualizacionCatalogo = (callback) => {
  listenersActualizacion.add(callback);
  return () => listenersActualizacion.delete(callback);
};

export const obtenerCatalogoEnMemoria = () => asegurarEstado();

// Refresca el catálogo desde el servidor. Si ya hay un pedido en vuelo,
// devuelve la misma promesa para que múltiples componentes compartan un único request.
// Después de guardar un cambio va { trasCambio: true }: el pedido en vuelo pudo salir
// antes del cambio, así que se hace otro apenas termine en vez de reusar ese.
export const refrescarCatalogo = ({ trasCambio = false } = {}) => {
  if (promesaEnVuelo && trasCambio === true) {
    otraVuelta ??= promesaEnVuelo.then(() => { otraVuelta = null; return refrescarCatalogo(); });
    return otraVuelta;
  }
  if (promesaEnVuelo) return promesaEnVuelo;

  const actual = asegurarEstado();
  const tieneDatos =
    actual.productos.length > 0 ||
    actual.categorias.length > 0 ||
    actual.presentaciones.length > 0 ||
    actual.mediosPago.length > 0;

  if (!tieneDatos && !actual.cargando) {
    actualizarEstado({ cargando: true });
  }

  promesaEnVuelo = (async () => {
    try {
      const [productos, categorias, presentaciones, mediosPago] = await Promise.all([
        api.get('/api/productos'),
        api.get('/api/categorias'),
        api.get('/api/presentaciones'),
        api.get('/api/medios-pago'),
      ]);

      const prodsSeguros = Array.isArray(productos) ? productos : [];
      const catsSeguros = Array.isArray(categorias) ? categorias : [];
      const presSeguros = Array.isArray(presentaciones) ? presentaciones : [];
      const pagosSeguros = Array.isArray(mediosPago) ? mediosPago : [];

      ultimaActualizacionMs = Date.now();

      // Guardamos en ambos formatos (nuevo y prods/cats/pagos) para mantener
      // 100% de compatibilidad con guardarCatalogo/leerCatalogo existentes.
      guardarCatalogo({
        productos: prodsSeguros,
        categorias: catsSeguros,
        presentaciones: presSeguros,
        mediosPago: pagosSeguros,
        prods: prodsSeguros,
        cats: catsSeguros,
        pagos: pagosSeguros,
      });

      actualizarEstado({
        productos: prodsSeguros,
        categorias: catsSeguros,
        presentaciones: presSeguros,
        mediosPago: pagosSeguros,
        cargando: false,
        desactualizado: false,
      });

      for (const fn of listenersActualizacion) {
        try {
          fn(prodsSeguros);
        } catch {
          // No cortar la notificación si un suscriptor falla
        }
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(EVENTO_CATALOGO, { detail: { productos: prodsSeguros } }));
      }

      return asegurarEstado();
    } catch {
      actualizarEstado({
        cargando: false,
        desactualizado: true,
      });
      return asegurarEstado();
    } finally {
      promesaEnVuelo = null;
    }
  })();

  return promesaEnVuelo;
};

const alVolverConexion = () => {
  refrescarCatalogo();
};

const alCambiarVisibilidad = () => {
  if (document.visibilityState !== 'visible') return;
  if (Date.now() - ultimaActualizacionMs > UMBRAL_REFRESCO_MS) {
    refrescarCatalogo();
  }
};

const activarListenersGlobales = () => {
  if (listenersGlobalesActivos || typeof window === 'undefined') return;
  listenersGlobalesActivos = true;
  window.addEventListener('online', alVolverConexion);
  document.addEventListener('visibilitychange', alCambiarVisibilidad);
};

const desactivarListenersGlobales = () => {
  if (!listenersGlobalesActivos || typeof window === 'undefined') return;
  listenersGlobalesActivos = false;
  window.removeEventListener('online', alVolverConexion);
  document.removeEventListener('visibilitychange', alCambiarVisibilidad);
};

const suscribir = (callback) => {
  listenersEstado.add(callback);
  return () => listenersEstado.delete(callback);
};

export function useCatalogo() {
  const snapshot = useSyncExternalStore(suscribir, asegurarEstado, asegurarEstado);

  useEffect(() => {
    suscriptoresActivos += 1;
    activarListenersGlobales();

    if (!iniciado) {
      iniciado = true;
      refrescarCatalogo();
    }

    return () => {
      suscriptoresActivos -= 1;
      if (suscriptoresActivos <= 0) {
        suscriptoresActivos = 0;
        desactivarListenersGlobales();
      }
    };
  }, []);

  return {
    productos: snapshot.productos,
    categorias: snapshot.categorias,
    presentaciones: snapshot.presentaciones,
    mediosPago: snapshot.mediosPago,
    cargando: snapshot.cargando,
    desactualizado: snapshot.desactualizado,
    refrescar: refrescarCatalogo,
  };
}

// Utilidad interna para limpiar el estado singleton entre tests
export const resetearCatalogo = () => {
  desactivarListenersGlobales();
  estado = null;
  promesaEnVuelo = null;
  otraVuelta = null;
  iniciado = false;
  ultimaActualizacionMs = 0;
  suscriptoresActivos = 0;
  listenersEstado.clear();
};
