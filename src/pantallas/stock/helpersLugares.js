import { claveDiaArgentina, parsearFechaUTC } from '../../formato';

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
