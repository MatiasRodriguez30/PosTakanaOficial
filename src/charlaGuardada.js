// Los chats del asistente en este navegador, para que recargar no los pierda y se puedan volver a abrir.
// Van en IndexedDB porque llevan fotos: «charlas» tiene el contenido y «lista» sólo lo que se muestra
// para elegir. Cada uno es de quien lo escribió: a otra persona no se le muestran.
const ACTUAL = 'TAKANA_CHARLA';
export const MAX_CHARLAS = 40;
const hay = () => typeof indexedDB !== 'undefined';
const clave = (usuario, id) => `${usuario}|${id}`;
const rango = (usuario) => IDBKeyRange.bound(`${usuario}|`, `${usuario}|\uffff`);

export const leerActual = () => { try { return localStorage.getItem(ACTUAL); } catch { return null; } };
export const fijarActual = (id) => { try { if (id) localStorage.setItem(ACTUAL, id); else localStorage.removeItem(ACTUAL); } catch { /* modo privado */ } };

export const resumir = ({ id, usuario, titulo, fecha, mensajes, pedido }) => ({
  id, usuario, titulo, fecha, enMarcha: Boolean(pedido),
  pendientes: mensajes.flatMap((m) => m.propuestas || []).filter((p) => p.estado === 'pendiente').length,
});
export const tituloDe = (mensajes) => {
  const m = mensajes.find((x) => x.rol === 'user');
  return m ? (m.texto?.trim().replace(/\s+/g, ' ').slice(0, 90) || m.archivos?.map((a) => a.nombre).join(', ').slice(0, 90) || 'Sin texto') : null;
};

const conTienda = (modo, hacer) => new Promise((ok, mal) => {
  const abrir = indexedDB.open('takana-asistente', 2);
  abrir.onupgradeneeded = (e) => {
    const db = abrir.result;
    if (e.oldVersion < 1) db.createObjectStore('charlas');
    const lista = db.createObjectStore('lista');
    if (e.oldVersion !== 1) return;
    // La versión anterior guardaba uno solo: pasa a ser el primero de la lista.
    const charlas = abrir.transaction.objectStore('charlas');
    const vieja = charlas.get('charla');
    vieja.onsuccess = () => {
      const c = vieja.result;
      charlas.delete('charla');
      if (!c?.usuario || !tituloDe(c.mensajes)) return;
      const nueva = { ...c, titulo: tituloDe(c.mensajes), fecha: Date.now() };
      charlas.put(nueva, clave(c.usuario, c.id));
      lista.put(resumir(nueva), clave(c.usuario, c.id));
      fijarActual(c.id);
    };
  };
  abrir.onerror = () => mal(abrir.error);
  abrir.onsuccess = () => {
    const db = abrir.result;
    const tx = db.transaction(['charlas', 'lista'], modo);
    const pedido = hacer(tx.objectStore('charlas'), tx.objectStore('lista'));
    tx.oncomplete = () => { db.close(); ok(pedido?.result); };
    tx.onabort = () => { db.close(); mal(tx.error); };
  };
});

// Sin lugar o en modo privado se sigue igual: el chat queda sólo en memoria.
export const guardarCharla = (c) => (hay() ? conTienda('readwrite', (charlas, lista) => {
  charlas.put(c, clave(c.usuario, c.id));
  lista.put(resumir(c), clave(c.usuario, c.id));
  const todas = lista.getAll(rango(c.usuario));
  todas.onsuccess = () => todas.result.sort((a, b) => b.fecha - a.fecha).slice(MAX_CHARLAS).forEach((v) => {
    charlas.delete(clave(v.usuario, v.id)); lista.delete(clave(v.usuario, v.id));
  });
}).catch(() => {}) : Promise.resolve());
export const leerCharla = (usuario, id) => (hay() ? conTienda('readonly', (charlas) => charlas.get(clave(usuario, id))).then((c) => c ?? null).catch(() => null) : Promise.resolve(null));
export const listarCharlas = (usuario) => (hay() ? conTienda('readonly', (_, lista) => lista.getAll(rango(usuario))).then((l) => l.sort((a, b) => b.fecha - a.fecha)) : Promise.resolve([]));
export const borrarCharla = (usuario, id) => (hay() ? conTienda('readwrite', (charlas, lista) => { charlas.delete(clave(usuario, id)); lista.delete(clave(usuario, id)); }) : Promise.resolve());
