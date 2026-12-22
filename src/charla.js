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
export const setPedido = (pedido) => poner({ pedido });
export const hayPedido = () => Boolean(estado.pedido);
export const empezarDeNuevo = () => {
  cancelar();
  estado.mensajes.forEach((m) => (m.archivos || []).forEach((a) => a.vista && URL.revokeObjectURL(a.vista)));
  poner(nueva());
};
window.addEventListener('auth-expired', empezarDeNuevo);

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
        const propuestas = (r.propuestas || (r.propuesta ? [r.propuesta] : [])).map((p) => ({ datos: p, estado: 'pendiente', resultado: null }));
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
