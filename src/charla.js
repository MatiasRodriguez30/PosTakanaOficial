import { useSyncExternalStore } from 'react';
import { api } from './api';
import { borrarCharla, fijarActual, guardarCharla, leerActual, leerCharla, listarCharlas, tituloDe } from './charlaGuardada';
import { achicarImagenEnCliente } from './fotos';

// El chat del asistente vive afuera de la pantalla: un pedido puede tardar un minuto y mientras
// tanto se puede ir a Vender y volver. Los chats quedan guardados en el equipo (charlaGuardada.js):
// se retoman al recargar o desde «Chats», y cambiar de chat no frena el pedido en marcha.
export const MAX_ARCHIVOS = 8;
export const ACEPTA = 'image/*,.pdf,.xlsx,.docx,.csv,.txt,.md';
const CADA = 1500;
const MAX_FALLAS = 8;

const nueva = () => ({ id: crypto.randomUUID?.().replace(/-/g, '') ?? Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join(''), mensajes: [], pedido: null, titulo: null });
let estado = nueva();
const oyentes = new Set();
const poner = (cambios, guardar = true) => { estado = { ...estado, ...cambios }; oyentes.forEach((f) => f()); if (guardar) programarGuardado(); };

const MAX_GUARDADOS = 80;
let reloj = null;
const usuario = () => { try { return localStorage.getItem('TAKANA_USERNAME'); } catch { return null; } };
// Los archivos se guardan por su contenido: un File guardado como tal a veces no se puede volver a abrir.
const contenidos = new WeakMap();
const aGuardar = async ({ file, nombre }) => {
  if (!contenidos.has(file)) contenidos.set(file, await file.arrayBuffer());
  return { nombre, tipo: file.type, datos: contenidos.get(file) };
};
const deGuardado = ({ nombre, tipo, datos }) => {
  const file = new File([datos], nombre, { type: tipo });
  contenidos.set(file, datos);
  return { file, nombre, vista: tipo.startsWith('image/') ? URL.createObjectURL(file) : null };
};
const vueltas = new Map(); // por chat: si mientras se guarda uno se cambia a otro, valen los dos
const otraVuelta = (id) => { const n = (vueltas.get(id) || 0) + 1; vueltas.set(id, n); return n; };
let guardando = Promise.resolve();
const guardarYa = () => { guardando = guardar(); return guardando; };
const guardar = async () => {
  clearTimeout(reloj); reloj = null;
  if (!usuario()) return;
  estado.titulo ??= tituloDe(estado.mensajes);
  if (!estado.titulo) return; // todavía no se pidió nada
  const { id, mensajes, pedido, titulo } = estado;
  const esta = otraVuelta(id);
  fijarActual(id);
  const de = usuario();
  const listo = async (m) => ({ ...m, ...(m.archivos && { archivos: await Promise.all(m.archivos.map(aGuardar)) }), ...(m.reintento && { reintento: await listo(m.reintento) }) });
  try {
    const c = { id, usuario: de, titulo, fecha: Date.now(), mensajes: await Promise.all(mensajes.slice(-MAX_GUARDADOS).map(listo)), pedido: pedido?.mandando ? await listo(pedido) : null };
    if (esta === vueltas.get(id)) await guardarCharla(c); // si mientras tanto cambió o se borró, vale lo último
  } catch { /* un archivo que ya no se puede leer: queda lo guardado antes */ }
};
const programarGuardado = () => { clearTimeout(reloj); reloj = setTimeout(guardarYa, 150); };
window.addEventListener('pagehide', () => { if (reloj) guardarYa(); });

const mostrar = (c) => {
  const abrir = (m) => ({ ...m, ...(m.archivos && { archivos: m.archivos.map(deGuardado) }), ...(m.reintento && { reintento: abrir(m.reintento) }) });
  const pedido = c.pedido && abrir(c.pedido);
  poner({ id: c.id, titulo: c.titulo, mensajes: c.mensajes.map(abrir), pedido: pedido?.nro ? pedido : null }, false);
  fijarActual(c.id);
  if (pedido?.nro) esperar(pedido);
  else if (pedido) agregar({ rol: 'ia', texto: 'El pedido se cortó antes de terminar de salir. Mandalo de nuevo.', error: true, reintento: pedido.reintento });
};
// Deja el chat abierto guardado como está. Su pedido sigue en el servidor y se retoma al volver a abrirlo.
const soltar = () => {
  guardarYa();
  estado.mensajes.forEach((m) => (m.archivos || []).forEach((a) => a.vista && URL.revokeObjectURL(a.vista)));
};

let restaurando = null;
/** Al abrir el asistente: trae el chat que había y, si quedó un pedido en marcha, lo sigue esperando. */
export const restaurar = () => {
  if (estado.mensajes.length || estado.pedido) return Promise.resolve();
  restaurando ??= (async () => {
    if (!leerActual()) await listarCharlas(usuario()).catch(() => {}); // pasa a la lista el que haya dejado la versión anterior
    const id = leerActual();
    const c = id && await leerCharla(usuario(), id);
    restaurando = null;
    if (c && !estado.mensajes.length && !estado.pedido) mostrar(c);
  })();
  return restaurando;
};

export const listar = async () => { if (reloj) guardarYa(); await guardando; return listarCharlas(usuario()); };
export const abrirCharla = async (id) => {
  if (id === estado.id) return true;
  await guardando;
  const c = await leerCharla(usuario(), id);
  if (!c) return false;
  soltar();
  mostrar(c);
  return true;
};
export const borrarDeLista = async (id) => {
  otraVuelta(id);
  if (id === estado.id) { cancelar(); clearTimeout(reloj); reloj = null; fijarActual(null); poner(nueva(), false); }
  await guardando;
  await borrarCharla(usuario(), id);
};

const suscribir = (f) => { oyentes.add(f); return () => oyentes.delete(f); };
export const useCharla = () => useSyncExternalStore(suscribir, () => estado);

export const agregar = (m) => poner({ mensajes: [...estado.mensajes, { id: `${Date.now()}-${Math.random()}`, ...m }] });
export const cambiar = (id, cambios) => poner({ mensajes: estado.mensajes.map((m) => (m.id === id ? { ...m, ...(typeof cambios === 'function' ? cambios(m) : cambios) } : m)) });
// Sin avisar a la pantalla: la tarjeta ya muestra lo que se escribió.
export const guardarBorrador = (id, n, borrador) => { const p = estado.mensajes.find((m) => m.id === id)?.propuestas?.[n]; if (p) { p.borrador = borrador; programarGuardado(); } };
export const setPedido = (pedido) => poner({ pedido });
export const hayPedido = () => Boolean(estado.pedido);
export const empezarDeNuevo = () => {
  soltar();
  fijarActual(null);
  poner(nueva(), false);
};
// Al cerrar sesión queda guardado para la misma persona, pero no a la vista.
window.addEventListener('cerrar-sesion', empezarDeNuevo);
// Venció la sesión: se saca de la vista, y si vuelve a entrar la misma persona la recupera.
window.addEventListener('auth-expired', () => { clearTimeout(reloj); reloj = null; poner(nueva(), false); });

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
  const pedido = { mandando: true, paso: archivos.length ? 'Subiendo los archivos…' : 'Pensando…', tarjetas: tarjetas.map(({ idMensaje, n }) => ({ idMensaje, n })), reintento: { texto, archivos, esfuerzo } };
  const charla = estado.id;
  setPedido(pedido);
  const sigue = sigueEn(charla, pedido);
  try {
    const fd = new FormData();
    fd.append('texto', texto); fd.append('charla', charla); fd.append('historial', JSON.stringify(historial));
    if (esfuerzo) fd.append('esfuerzo', esfuerzo);
    if (con) fd.append('con', con);
    const resumen = JSON.stringify(tarjetas.map((t) => t.resumen));
    fd.append('tarjetas', resumen.length <= 20000 ? resumen : '[]');
    for (const a of archivos) {
      if (a.file.type.startsWith('image/')) a.file = await achicarImagenEnCliente(a.file, 1600); // la achicada es la que se guarda
      fd.append('archivos', a.file, a.nombre);
    }
    const { id: nro } = await api.upload('/api/ai/charla', fd, false, 180000);
    if (!sigue()) { api.delete(`/api/ai/charla/${nro}`).catch(() => {}); return; }
    pedido.nro = nro;
    setPedido({ ...pedido, paso: 'Pensando…' });
  } catch (e) {
    if (sigue()) terminar(error(e, pedido));
    return;
  }
  await esperar(pedido);
}

const sigueEn = (charla, pedido) => () => estado.id === charla && estado.pedido?.mandando && (!pedido.nro || estado.pedido.nro === pedido.nro);
const error = (e, pedido) => ({ rol: 'ia', texto: e.message || 'Ocurrió un error al consultar el asistente.', error: true, reintento: pedido.reintento });
// Todo en un paso: si se recarga justo ahí, no queda la respuesta y el pedido a la vez.
const terminar = (m) => poner({ mensajes: [...estado.mensajes, { id: `${Date.now()}-${Math.random()}`, ...m }], pedido: null });

async function esperar(pedido) {
  const { nro, tarjetas } = pedido;
  const sigue = sigueEn(estado.id, pedido);
  try {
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
        terminar({ rol: 'ia', texto: r.respuesta, sql: r.sql || null, productos: r.productos || [], imagenes: r.imagenes || [], propuestas });
        return;
      }
      if (d.paso !== estado.pedido.paso) setPedido({ ...pedido, paso: d.paso });
    }
  } catch (e) {
    if (sigue()) terminar(error(e, pedido));
  }
}
