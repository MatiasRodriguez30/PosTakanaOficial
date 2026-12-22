import { useSyncExternalStore } from 'react';
import { api } from './api';
import { achicarImagenEnCliente } from './fotos';

// El chat del asistente vive afuera de la pantalla: un pedido puede tardar un minuto y mientras
// tanto se puede ir a Vender y volver. Se pierde al recargar la página o cerrar sesión.
export const MAX_ARCHIVOS = 8;
export const ACEPTA = 'image/*,.pdf,.xlsx,.docx,.csv,.txt,.md';
const CADA = 1500;
const MAX_FALLAS = 8;

const nueva = () => ({ id: crypto.randomUUID?.().replace(/-/g, '') ?? Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join(''), mensajes: [], pedido: null });
let estado = nueva();
const oyentes = new Set();
const poner = (cambios) => { estado = { ...estado, ...cambios }; oyentes.forEach((f) => f()); };
const suscribir = (f) => { oyentes.add(f); return () => oyentes.delete(f); };
export const useCharla = () => useSyncExternalStore(suscribir, () => estado);

export const agregar = (m) => poner({ mensajes: [...estado.mensajes, { id: `${Date.now()}-${Math.random()}`, ...m }] });
export const cambiar = (id, cambios) => poner({ mensajes: estado.mensajes.map((m) => (m.id === id ? { ...m, ...(typeof cambios === 'function' ? cambios(m) : cambios) } : m)) });
// Sin avisar a la pantalla: la tarjeta ya muestra lo que se escribió.
export const guardarBorrador = (id, n, borrador) => { const p = estado.mensajes.find((m) => m.id === id)?.propuestas?.[n]; if (p) p.borrador = borrador; };
export const setPedido = (pedido) => poner({ pedido });
export const hayPedido = () => Boolean(estado.pedido);
export const empezarDeNuevo = () => {
  cancelar();
  estado.mensajes.forEach((m) => (m.archivos || []).forEach((a) => a.vista && URL.revokeObjectURL(a.vista)));
  poner(nueva());
};
window.addEventListener('auth-expired', empezarDeNuevo);

// Lo que se le cuenta a la IA de las tarjetas sin confirmar, con lo que el usuario ya les cambió.
// De una ficha va sólo lo que se propuso: los datos guardados de un cliente no salen de acá.
const MAX_TARJETAS = 8;
export function tarjetasPendientes(mensajes) {
  const lista = mensajes.flatMap((m) => (m.propuestas || []).map((p, n) => ({ idMensaje: m.id, n, p }))).filter((x) => x.p.estado === 'pendiente').slice(-MAX_TARJETAS);
  return lista.map(({ idMensaje, n, p }) => {
    const d = { ...p.datos, ...p.borrador };
    if (d.tipo === 'ficha') return { idMensaje, n, resumen: { tipo: d.tipo, entidad: d.entidad, op: d.op, id: d.id, nombre: d.nombre, datos: Object.fromEntries((d.campos || []).filter((c) => c.valor !== c.antes && c.valor !== '').map((c) => [c.clave, c.valor])) } };
    const { tipo, idProducto, nombre, categorias, categoriasNuevas, presentaciones, foto, fotoCreada } = d;
    return { idMensaje, n, resumen: { tipo, idProducto, nombre, categorias, categoriasNuevas, foto, fotoCreada, presentaciones: (presentaciones || []).map(({ codTipoPresentacion, nombreTipo, nombreTipoNuevo, precio, sku, quitar, estado: e }) => ({ codTipoPresentacion, nombreTipo, nombreTipoNuevo, precio, sku, quitar: quitar ?? e === 'quitar' })) } };
  });
}

const dormir = (ms) => new Promise((r) => { setTimeout(r, ms); });

export async function cancelar() {
  const p = estado.pedido;
  if (!p) return;
  setPedido(null);
  if (p.nro) await api.delete(`/api/ai/charla/${p.nro}`).catch(() => {});
}

/** Manda un mensaje y espera la respuesta. `archivos`: [{ file, nombre, vista }]. `con: 'gemini'` repite con Gemini. */
export async function mandar({ texto, archivos = [], esVoz = false, esfuerzo, con, repetir = false }) {
  if (estado.pedido?.mandando) return;
  const historial = estado.mensajes.filter((m) => !m.error && m.texto?.trim()).slice(-4).map((m) => ({ rol: m.rol, texto: m.texto.trim().slice(0, 500) }));
  const tarjetas = tarjetasPendientes(estado.mensajes);
  if (!repetir) agregar({ rol: 'user', texto, archivos, esVoz });
  const pedido = { mandando: true, paso: archivos.length ? 'Subiendo los archivos…' : 'Pensando…' };
  const charla = estado.id;
  setPedido(pedido);
  const sigue = () => estado.id === charla && estado.pedido?.mandando && (!pedido.nro || estado.pedido.nro === pedido.nro);
  try {
    const fd = new FormData();
    fd.append('texto', texto); fd.append('charla', charla); fd.append('historial', JSON.stringify(historial));
    if (esfuerzo) fd.append('esfuerzo', esfuerzo);
    if (con) fd.append('con', con);
    const resumen = JSON.stringify(tarjetas.map((t) => t.resumen));
    fd.append('tarjetas', resumen.length <= 20000 ? resumen : '[]');
    for (const a of archivos) fd.append('archivos', a.file.type.startsWith('image/') ? await achicarImagenEnCliente(a.file, 1600) : a.file, a.nombre);
    const { id: nro } = await api.upload('/api/ai/charla', fd, false, 180000);
    if (!sigue()) { api.delete(`/api/ai/charla/${nro}`).catch(() => {}); return; }
    pedido.nro = nro;
    setPedido({ ...pedido, paso: 'Pensando…' });
    let fallas = 0;
    for (;;) {
      await dormir(CADA);
      if (!sigue()) return;
      let d;
      try { d = await api.get(`/api/ai/charla/${nro}`); fallas = 0; } catch (e) {
        fallas += 1;
        if (!e.sinConexion || fallas >= MAX_FALLAS) throw e; // un corte de señal no pierde el pedido
        continue;
      }
      if (!sigue()) return;
      if (d.estado === 'error') throw new Error(d.error);
      if (d.estado === 'listo') {
        const r = d.respuesta;
        const propuestas = (r.propuestas || (r.propuesta ? [r.propuesta] : [])).map((p) => {
          const vieja = p.reemplaza && tarjetas[p.reemplaza - 1];
          const antes = vieja && estado.mensajes.find((m) => m.id === vieja.idMensaje)?.propuestas[vieja.n];
          if (antes?.estado === 'confirmada' && (p.tipo === 'crear' || p.op === 'crear')) {
            return { datos: p, estado: 'cancelada', resultado: { mensaje: `Ya habías confirmado «${p.nombre}» mientras tanto: no se crea otra vez. Pedime el cambio de nuevo.` } };
          }
          if (antes?.estado === 'pendiente') {
            cambiar(vieja.idMensaje, (m) => ({ propuestas: m.propuestas.map((x, i) => (i === vieja.n ? { ...x, estado: 'cancelada', resultado: { mensaje: 'Reemplazada por la tarjeta de más abajo.' } } : x)) }));
          }
          return { datos: p, estado: 'pendiente', resultado: null };
        });
        agregar({ rol: 'ia', texto: r.respuesta, sql: r.sql || null, productos: r.productos || [], imagenes: r.imagenes || [], propuestas });
        break;
      }
      if (d.paso !== estado.pedido.paso) setPedido({ ...pedido, paso: d.paso });
    }
  } catch (e) {
    if (!sigue()) return;
    agregar({ rol: 'ia', texto: e.message || 'Ocurrió un error al consultar el asistente.', error: true, reintento: { texto, archivos, esfuerzo } });
  }
  setPedido(null);
}
