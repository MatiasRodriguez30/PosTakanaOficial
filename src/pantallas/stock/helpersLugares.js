import { claveDiaArgentina, parsearFechaUTC } from '../../formato';
import { normalizarTexto } from '../../buscarLocal';

const TZ_AR = 'America/Argentina/Buenos_Aires';
const formatoHoraAR = new Intl.DateTimeFormat('es-AR', {
  timeZone: TZ_AR,
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

export const CLAVE_ULTIMO_LUGAR = 'TAKANA_ULTIMO_LUGAR';
export const DIAS_DATO_VIEJO = 7;

export function leerUltimoLugar() {
  try {
    const val = localStorage.getItem(CLAVE_ULTIMO_LUGAR);
    return val ? Number(val) : null;
  } catch {
    return null;
  }
}

export function guardarUltimoLugar(codLugar) {
  try {
    if (codLugar != null) localStorage.setItem(CLAVE_ULTIMO_LUGAR, String(codLugar));
  } catch {
    // modo privado
  }
}

export function esDatoViejo(iso, ahoraMs = Date.now()) {
  const fecha = parsearFechaUTC(iso);
  if (!fecha) return false;
  return ahoraMs - fecha.getTime() > DIAS_DATO_VIEJO * 24 * 60 * 60 * 1000;
}

// Devuelve texto relativo claro en hora argentina: "hoy 08:12", "ayer 19:30", "hace 5 días".
export function formatearVisto(iso, ahoraMs = Date.now()) {
  const fecha = parsearFechaUTC(iso);
  if (!fecha) return '';

  const hoy = new Date(ahoraMs);
  const ayer = new Date(ahoraMs - 24 * 60 * 60 * 1000);
  const clave = claveDiaArgentina(fecha);

  if (clave && clave === claveDiaArgentina(hoy)) {
    return `hoy ${formatoHoraAR.format(fecha)}`;
  }
  if (clave && clave === claveDiaArgentina(ayer)) {
    return `ayer ${formatoHoraAR.format(fecha)}`;
  }

  const dias = Math.max(1, Math.floor((ahoraMs - fecha.getTime()) / (24 * 60 * 60 * 1000)));
  return dias === 1 ? 'hace 1 día' : `hace ${dias} días`;
}

// Hay en algún lugar que NO vende (ej. Casa) y 0 (o sin dato) en el que vende (Negocio).
export function estaSoloEnOtroLugar(existencia) {
  if (!existencia?.lugares?.length) return false;
  const enVenta = existencia.lugares
    .filter((l) => l.vende)
    .reduce((acc, l) => acc + (Number(l.cantidad) || 0), 0);
  const enOtros = existencia.lugares
    .filter((l) => !l.vende)
    .reduce((acc, l) => acc + (Number(l.cantidad) || 0), 0);
  return enVenta <= 0 && enOtros > 0;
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
      if (!blob) return file;
      const nombreBase = (file.name || 'foto').replace(/\.[^.]+$/, '');
      return new File([blob], `${nombreBase}.webp`, { type: blob.type || 'image/webp' });
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    return file;
  }
}

// En qué parte de la foto está una caja [ymin, xmin, ymax, xmax] de 0 a 1000: "arriba, a la izquierda".
export function parteDeLaFoto([y0, x0, y1, x1]) {
  const y = (y0 + y1) / 2;
  const x = (x0 + x1) / 2;
  const alto = y < 340 ? 'arriba' : y > 660 ? 'abajo' : 'a media altura';
  const ancho = x < 340 ? 'a la izquierda' : x > 660 ? 'a la derecha' : 'en el centro';
  return `${alto}, ${ancho}`;
}

const kilosDe = (kg) => (kg ? `${String(kg).replace('.', ',')} kg` : '');

// Junta las bolsas iguales de una misma foto y deja las que coinciden con lo buscado, palabra por palabra.
export function buscarEnFotos(vistas, consulta) {
  const limpio = (t) => normalizarTexto(t).replace(/(\d)\s*kg\b/g, '$1kg');
  const palabras = limpio(consulta).split(/\s+/).filter(Boolean);
  const grupos = new Map();
  for (const v of vistas) {
    const titulo = v.producto || v.texto;
    const pajar = limpio(`${v.producto || ''} ${v.texto} ${kilosDe(v.kg)}`).split(/[^a-z0-9,]+/);
    // Un número busca los kilos exactos (15 no es 1,5 ni 150); una palabra, cómo empieza.
    if (!palabras.every((p) => pajar.some((t) => (/^\d/.test(p) ? t.replace('kg', '') === p.replace('kg', '') : t.startsWith(p.replace(/s$/, '')))))) continue;
    const clave = `${v.foto}|${v.idProducto || normalizarTexto(v.texto)}|${v.kg || ''}`;
    if (!grupos.has(clave)) grupos.set(clave, { ...v, clave, titulo, kilos: kilosDe(v.kg), cajas: [], seguro: false });
    const g = grupos.get(clave);
    g.cajas.push(v.caja);
    g.seguro = g.seguro || v.confianza >= 0.6;
  }
  return [...grupos.values()].sort((a, b) => Number(b.seguro) - Number(a.seguro) || b.fecha.localeCompare(a.fecha) || a.titulo.localeCompare(b.titulo, 'es'));
}
