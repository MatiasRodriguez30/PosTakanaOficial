import React, { useState, useSyncExternalStore } from 'react';
import { getApiUrl } from './api';

// Mostrar o no las fotos de productos. Vive en ESTE equipo, no en el usuario: apagarlas en el
// celular no las apaga en la PC. Si nunca se eligió, se respeta el ahorro de datos del navegador.
const CLAVE = 'TAKANA_AHORRO_DATOS';
const oyentes = new Set();

export const leerAhorro = () => {
  let v = null;
  try { v = localStorage.getItem(CLAVE); } catch { /* modo privado */ }
  return v === null ? Boolean(navigator.connection?.saveData) : v === 'si';
};
export const guardarAhorro = (si) => {
  try { localStorage.setItem(CLAVE, si ? 'si' : 'no'); } catch { /* modo privado: vale hasta recargar */ }
  oyentes.forEach((f) => f());
};
const suscribir = (f) => { oyentes.add(f); return () => oyentes.delete(f); };
export const useAhorro = () => useSyncExternalStore(suscribir, leerAhorro);

export const rutaMini = (url) => url.replace(/^\/static\/uploads\/([^/]+)\.\w+$/, '/static/uploads/mini/$1.webp');

/** Foto de un producto en una lista: la miniatura; si no está, la grande; con el ahorro prendido, nada. */
export function FotoProducto({ url, alt = '', children = null, ...resto }) {
  const ahorro = useAhorro();
  const [fallas, setFallas] = useState({ url, n: 0 });
  const n = fallas.url === url ? fallas.n : 0;
  const mini = url ? rutaMini(url) : '';
  const intentos = mini === url ? [url] : [mini, url];
  if (!url || ahorro || n >= intentos.length) return children;
  const ruta = intentos[n];
  return <img {...resto} src={ruta.startsWith('http') ? ruta : `${getApiUrl()}${ruta}`} alt={alt} loading="lazy" decoding="async" onError={() => setFallas({ url, n: n + 1 })} />;
}

// Achica una foto en el navegador a maxLado px antes de subirla (ahorra datos móviles).
// En entornos sin canvas funcional (p. ej. jsdom), devuelve el File original sin fallar.
export async function achicarImagenEnCliente(file, maxLado = 1600) {
  if (!file || typeof document === 'undefined') return file;
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || '')) return file;
  try {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext?.('2d');
    if (!ctx) return file;

    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        const timer = setTimeout(() => reject(new Error('timeout')), 5000);
        el.onload = () => {
          clearTimeout(timer);
          resolve(el);
        };
        el.onerror = (err) => {
          clearTimeout(timer);
          reject(err);
        };
        el.src = url;
      });
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      if (!w || !h) return file;
      const escala = Math.min(1, maxLado / Math.max(w, h));
      const nw = Math.max(1, Math.round(w * escala));
      const nh = Math.max(1, Math.round(h * escala));

      canvas.width = nw;
      canvas.height = nh;
      ctx.drawImage(img, 0, 0, nw, nh);

      const blob = await new Promise((resolve) => {
        canvas.toBlob((b) => resolve(b), 'image/webp', 0.82);
      });
      if (!blob || blob.size >= file.size) return file;
      const nombreBase = (file.name || 'foto').replace(/\.[^.]+$/, '');
      return new File([blob], `${nombreBase}.webp`, { type: blob.type || 'image/webp' });
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    return file;
  }
}
