import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

// Tab ya recorre lo de adentro: la flecha es sólo para el mouse o el dedo.
function Flecha({ lado, onMover }) {
  const izquierda = lado < 0;
  const Icono = izquierda ? ChevronLeft : ChevronRight;
  return (
    <div className={`absolute inset-y-0 flex items-center ${izquierda ? 'left-0' : 'right-0'}`}>
      <button type="button" tabIndex={-1} onClick={() => onMover(lado)} aria-label={izquierda ? 'Categorías anteriores' : 'Más categorías'} title={izquierda ? 'Anteriores' : 'Ver más'}
        className="w-9 h-10 inline-flex items-center justify-center rounded-md border border-slate-400 dark:border-slate-500 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700">
        <Icono size={20} aria-hidden="true" />
      </button>
    </div>
  );
}

/** Fila que no entra entera: muestra una flecha en cada punta donde queda algo por ver. También va con la rueda del mouse. */
export default function FilaDeslizable({ etiqueta, volverAlInicio, children }) {
  const fila = useRef(null);
  const [falta, setFalta] = useState({ izq: false, der: false });

  const medir = useCallback(() => {
    const f = fila.current;
    if (!f) return;
    const izq = f.scrollLeft > 4;
    const der = f.scrollLeft + f.clientWidth < f.scrollWidth - 4;
    setFalta((a) => (a.izq === izq && a.der === der ? a : { izq, der }));
  }, []);

  useEffect(() => { fila.current.scrollLeft = 0; }, [volverAlInicio]);
  useEffect(medir); // cambió lo de adentro
  useEffect(() => {
    const f = fila.current;
    const rueda = (e) => {
      if (e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      const antes = f.scrollLeft;
      f.scrollLeft += e.deltaMode ? e.deltaY * 30 : e.deltaY;
      if (f.scrollLeft !== antes) e.preventDefault(); // en la punta, la página sigue de largo
    };
    f.addEventListener('wheel', rueda, { passive: false });
    const tamano = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(medir);
    tamano?.observe(f);
    return () => { f.removeEventListener('wheel', rueda); tamano?.disconnect(); };
  }, [medir]);

  const mover = (lado) => {
    const quieto = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    fila.current.scrollBy({ left: lado * Math.max(120, fila.current.clientWidth - 140), behavior: quieto ? 'auto' : 'smooth' });
  };

  // Lo que pasa por debajo de la flecha se desvanece, sea cual sea el fondo.
  const mascara = falta.izq || falta.der
    ? `linear-gradient(to right, ${falta.izq ? 'transparent 38px, #000 58px' : '#000 0'}, ${falta.der ? '#000 calc(100% - 58px), transparent calc(100% - 38px)' : '#000 100%'})`
    : undefined;

  return (
    <div className="relative flex-1 min-w-0">
      <div ref={fila} style={{ maskImage: mascara, WebkitMaskImage: mascara }} role="group" aria-label={etiqueta} onScroll={medir} className="flex gap-1 overflow-x-auto scroll-px-14 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">{children}</div>
      {falta.izq && <Flecha lado={-1} onMover={mover} />}
      {falta.der && <Flecha lado={1} onMover={mover} />}
    </div>
  );
}
