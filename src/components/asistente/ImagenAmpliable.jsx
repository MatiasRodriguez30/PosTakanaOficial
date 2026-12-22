import React, { useLayoutEffect, useRef, useState } from 'react';
import { X, ZoomIn, ZoomOut } from 'lucide-react';

const MAX = 6;
const ENTERA = { e: 1, x: 0, y: 0 };
const boton = 'w-12 h-12 rounded-full flex items-center justify-center bg-slate-800 text-white hover:bg-slate-700 disabled:opacity-40';

/** Pantalla completa: clic, rueda, dos dedos o +/− para ampliar; se arrastra para moverse. */
function Visor({ src, alt, onCerrar }) {
  const dialogo = useRef(null);
  const img = useRef(null);
  const dedos = useRef(new Map());
  const movio = useRef(false);
  const [v, setV] = useState(ENTERA);

  // De diseño y no común: se cierra antes de salir de la página, y así el foco vuelve a la miniatura.
  useLayoutEffect(() => {
    const d = dialogo.current;
    if (d.showModal) d.showModal(); else d.setAttribute('open', '');
    return () => { if (d.close && d.open) d.close(); };
  }, []);

  // No deja que la imagen se vaya de la pantalla.
  const limitar = ({ e, x, y }) => {
    if (e <= 1) return ENTERA;
    const tope = (lado, ventana) => Math.max(0, (lado * e - ventana) / 2);
    const tx = tope(img.current.offsetWidth, window.innerWidth);
    const ty = tope(img.current.offsetHeight, window.innerHeight);
    return { e, x: Math.min(tx, Math.max(-tx, x)), y: Math.min(ty, Math.max(-ty, y)) };
  };
  // Amplía dejando quieto el punto que se está mirando.
  const escalar = (factor, cx = window.innerWidth / 2, cy = window.innerHeight / 2) => setV((a) => {
    const e = Math.min(MAX, Math.max(1, a.e * factor));
    const px = cx - window.innerWidth / 2; const py = cy - window.innerHeight / 2;
    return limitar({ e, x: px - (px - a.x) * (e / a.e), y: py - (py - a.y) * (e / a.e) });
  });

  const bajar = (ev) => {
    if (ev.target.closest('button')) return;
    if (dedos.current.size === 0) movio.current = false;
    dedos.current.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    ev.currentTarget.setPointerCapture?.(ev.pointerId);
  };
  const mover = (ev) => {
    const antes = dedos.current.get(ev.pointerId);
    if (!antes) return;
    const ahora = { x: ev.clientX, y: ev.clientY };
    const otro = [...dedos.current].find(([id]) => id !== ev.pointerId)?.[1];
    if (!otro && !movio.current && Math.hypot(ahora.x - antes.x, ahora.y - antes.y) < 6) return; // temblor del dedo
    movio.current = true;
    dedos.current.set(ev.pointerId, ahora);
    if (otro) {
      const largo = (p) => Math.max(1, Math.hypot(p.x - otro.x, p.y - otro.y));
      escalar(largo(ahora) / largo(antes), (ahora.x + otro.x) / 2, (ahora.y + otro.y) / 2);
    } else setV((a) => limitar({ e: a.e, x: a.x + ahora.x - antes.x, y: a.y + ahora.y - antes.y }));
  };
  const soltar = (ev) => {
    if (!dedos.current.delete(ev.pointerId) || dedos.current.size || movio.current || ev.type === 'pointercancel') return;
    const r = img.current.getBoundingClientRect();
    const adentro = ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom;
    if (!adentro) onCerrar();
    else if (v.e > 1) setV(ENTERA);
    else escalar(2.5, ev.clientX, ev.clientY);
  };

  return (
    <dialog
      ref={dialogo} aria-label={alt}
      className="dark fixed inset-0 m-0 p-0 w-screen h-dvh max-w-none max-h-none overflow-hidden bg-slate-950/95 text-white touch-none select-none"
      onCancel={(e) => { e.preventDefault(); onCerrar(); }}
      onKeyDown={(e) => { if (e.key === '+' || e.key === '=') escalar(1.5); if (e.key === '-') escalar(1 / 1.5); }}
      onWheel={(e) => escalar(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX, e.clientY)}
      onPointerDown={bajar} onPointerMove={mover} onPointerUp={soltar} onPointerCancel={soltar}
    >
      <div className="w-full h-full flex items-center justify-center">
        <img
          ref={img} src={src} alt={alt} draggable={false}
          style={{ transform: `translate(${v.x}px, ${v.y}px) scale(${v.e})` }}
          className={`max-w-full max-h-full object-contain ${v.e > 1 ? 'cursor-grab' : 'cursor-zoom-in'}`}
        />
      </div>
      <button type="button" onClick={onCerrar} aria-label="Cerrar" className={`${boton} absolute top-3 right-3`}><X size={24} /></button>
      <div className="absolute left-1/2 -translate-x-1/2 bottom-[max(1rem,env(safe-area-inset-bottom))] flex gap-2">
        <button type="button" onClick={() => escalar(1 / 1.5)} disabled={v.e <= 1} aria-label="Alejar" className={boton}><ZoomOut size={22} /></button>
        <button type="button" onClick={() => escalar(1.5)} disabled={v.e >= MAX} aria-label="Acercar" className={boton}><ZoomIn size={22} /></button>
      </div>
    </dialog>
  );
}

/** Miniatura que se abre en grande al tocarla. */
export default function ImagenAmpliable({ src, alt, className = '' }) {
  const [abierta, setAbierta] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setAbierta(true)} aria-label={`Ampliar ${alt}`} className="block w-fit rounded-lg cursor-zoom-in"><img src={src} alt="" className={className} /></button>
      {abierta && <Visor src={src} alt={alt} onCerrar={() => setAbierta(false)} />}
    </>
  );
}
