import { api } from './api';

// Lo que dice el comprobante. Se guarda en el equipo para poder imprimir sin conexión.
const CLAVE = 'TAKANA_COMPROBANTE';
export const COMPROBANTE_DE_FABRICA = { nombre: 'TAKANA MASCOTA', direccion: '', telefono: '', redes: '', mensaje: '¡Gracias por su compra!', vendedores: {} };

export function leerComprobante() {
  try {
    return { ...COMPROBANTE_DE_FABRICA, ...JSON.parse(localStorage.getItem(CLAVE) || '{}') };
  } catch {
    return COMPROBANTE_DE_FABRICA;
  }
}

function recordar(datos) {
  if (typeof datos?.nombre !== 'string') throw new Error('El servidor todavía no permite editar el comprobante.');
  try { localStorage.setItem(CLAVE, JSON.stringify(datos)); } catch { /* modo privado */ }
  return datos;
}

export const traerComprobante = async () => recordar(await api.get('/api/comprobante'));
export const guardarComprobante = async (datos) => recordar(await api.put('/api/comprobante', datos));
