import { api } from '../../api';

const CADA = 2000;
const MAX_FALLAS = 8;
const dormir = (ms) => new Promise((r) => { setTimeout(r, ms); });

/** Manda las fotos y espera lo reconocido. Tarda minutos: se pregunta cómo va, así un corte de señal no lo pierde. */
export async function reconocerFotos(codLugar, fotos, { signal, alAvanzar, cada = CADA }) {
  const fd = new FormData();
  fotos.forEach((f) => fd.append('fotos', f, f.name || 'foto.webp'));
  fd.append('aparte', '1');
  const cortado = () => { if (signal.aborted) throw new DOMException('Cancelado', 'AbortError'); };
  const r = await api.upload(`/api/lugares/${codLugar}/analizar`, fd, false, 180000);
  if (!r?.id) { cortado(); return r; } // un servidor anterior contesta directo
  const ruta = `/api/lugares/analisis/${r.id}`;
  let fallas = 0;
  for (;;) {
    if (signal.aborted) { api.delete(ruta).catch(() => {}); cortado(); }
    let d = null;
    try { d = await api.get(ruta); fallas = 0; } catch (e) {
      fallas += 1;
      if (!e.sinConexion || fallas >= MAX_FALLAS) throw e;
    }
    if (d && !signal.aborted) {
      if (d.estado === 'error') throw new Error(d.error);
      if (d.estado === 'listo') return d.respuesta;
      alAvanzar(d.leidas);
    }
    await dormir(cada);
  }
}
