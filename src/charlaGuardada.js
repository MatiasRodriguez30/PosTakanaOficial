// Copia de la charla del asistente en este navegador, para que recargar no la pierda.
// Va en IndexedDB porque lleva fotos. Es de un solo usuario y se borra al cerrar sesión.
const CLAVE = 'charla';
const hay = () => typeof indexedDB !== 'undefined';

const conTienda = (modo, hacer) => new Promise((ok, mal) => {
  const abrir = indexedDB.open('takana-asistente', 1);
  abrir.onupgradeneeded = () => abrir.result.createObjectStore('charlas');
  abrir.onerror = () => mal(abrir.error);
  abrir.onsuccess = () => {
    const db = abrir.result;
    const tx = db.transaction('charlas', modo);
    const pedido = hacer(tx.objectStore('charlas'));
    tx.oncomplete = () => { db.close(); ok(pedido.result); };
    tx.onabort = () => { db.close(); mal(tx.error); };
  };
});

// Sin lugar o en modo privado se sigue igual que antes: la charla queda sólo en memoria.
export const guardarCharla = (c) => (hay() ? conTienda('readwrite', (t) => t.put(c, CLAVE)).catch(() => {}) : Promise.resolve());
export const leerCharla = () => (hay() ? conTienda('readonly', (t) => t.get(CLAVE)).catch(() => null) : Promise.resolve(null));
export const borrarCharla = () => (hay() ? conTienda('readwrite', (t) => t.delete(CLAVE)).catch(() => {}) : Promise.resolve());
