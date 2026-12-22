// Piezas de interfaz de Takana. Las pantallas nuevas se arman con esto.
import React, { useEffect, useId, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, X } from 'lucide-react';
import { formatearPesos } from '../formato';

const VARIANTES = { primario: 'btn-brand', secundario: 'btn-secondary', peligro: 'btn-danger', cobrar: 'btn-cobrar',
  plano: 'rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700' };

// Si onClick devuelve una promesa, los toques que lleguen mientras dura se ignoran:
// el doble toque es más rápido que el redibujado y guardaría dos veces.
export function Boton({ variante = 'secundario', icono: Icono, ocupado, children, className = '', onClick, ...resto }) {
  const enCurso = useRef(false);
  const alTocar = onClick && ((e) => {
    if (enCurso.current) return;
    const r = onClick(e);
    if (typeof r?.finally !== 'function') return;
    enCurso.current = true;
    const soltar = () => { enCurso.current = false; };
    r.then(soltar, soltar);
  });
  return (
    <button type="button" {...resto} onClick={alTocar} disabled={resto.disabled || ocupado} aria-busy={ocupado || undefined} className={`boton ${VARIANTES[variante]} ${className}`}>
      {ocupado ? <span className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin" /> : Icono && <Icono size={18} aria-hidden="true" />}
      {children}
    </button>
  );
}

export function BotonIcono({ icono: Icono, etiqueta, className = '', tamano = 19, ...resto }) {
  return (
    <button type="button" aria-label={etiqueta} title={etiqueta} {...resto}
      className={`w-11 h-11 shrink-0 inline-flex items-center justify-center rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 transition-colors ${className}`}>
      <Icono size={tamano} aria-hidden="true" />
    </button>
  );
}

// <Campo etiqueta="Nombre" error={...} ayuda="..."><input .../></Campo>: enlaza etiqueta, ayuda y error.
export function Campo({ etiqueta, ayuda, error, children, className = '' }) {
  const id = useId();
  const nota = error || ayuda;
  return (
    <div className={className}>
      <label htmlFor={id} className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1">{etiqueta}</label>
      {React.cloneElement(children, {
        id, 'aria-invalid': error ? true : undefined, 'aria-describedby': nota ? `${id}-n` : undefined,
        className: `input-base h-11 ${error ? '!border-red-700 dark:!border-red-400' : ''} ${children.props.className || ''}`,
      })}
      {nota && <p id={`${id}-n`} className={`mt-1 text-sm ${error ? 'text-red-700 dark:text-red-300 font-medium' : 'text-slate-600 dark:text-slate-400'}`}>{nota}</p>}
    </div>
  );
}

export function Interruptor({ activo, onCambiar, etiqueta, ocupado }) {
  return (
    <button type="button" role="switch" aria-checked={activo} aria-label={etiqueta} disabled={ocupado} onClick={() => onCambiar(!activo)}
      className="w-14 h-11 shrink-0 flex items-center disabled:opacity-60">
      <span className={`relative w-14 h-8 rounded-full border-2 transition-colors ${activo ? 'bg-brand-700 border-brand-700 dark:bg-brand-500 dark:border-brand-500' : 'bg-white dark:bg-slate-900 border-slate-400 dark:border-slate-500'}`}>
        <span className={`absolute top-1 left-1 w-5 h-5 rounded-full transition-transform ${activo ? 'translate-x-6 bg-white' : 'bg-slate-500 dark:bg-slate-400'}`} />
      </span>
    </button>
  );
}

// Precio como etiqueta de góndola.
export const Precio = ({ valor, className = '' }) => <span className={`etiqueta ${className}`}>{formatearPesos(valor)}</span>;

// Ventana modal sobre <dialog>: atrapa el foco, cierra con Escape y con el botón Atrás de Android.
// `bloqueada` evita cerrarla mientras se guarda.
export function Hoja({ abierta, onCerrar, titulo, children, pie, ancho = '34rem', costado = false, bloqueada = false }) {
  const ref = useRef(null);
  const cerrar = useRef(onCerrar);
  cerrar.current = onCerrar;
  const idTitulo = useId();

  useEffect(() => {
    const d = ref.current;
    if (!abierta || !d) return undefined;
    if (d.showModal) { if (!d.open) d.showModal(); } else d.setAttribute('open', '');
    // <dialog> enfoca lo primero que encuentra (la X): se prefiere lo marcado con data-foco.
    d.querySelector('[data-foco]')?.focus();
    return () => { if (d.close && d.open) d.close(); else d.removeAttribute('open'); };
  }, [abierta]);

  if (!abierta) return null;
  const pedirCierre = () => { if (!bloqueada) cerrar.current?.(); };
  return (
    <dialog ref={ref} aria-labelledby={idTitulo} style={{ '--ancho': ancho }} className={`hoja ${costado ? 'costado' : ''}`}
      onKeyDown={(e) => { if (e.key === 'Enter' && e.repeat && e.target.closest?.('button')) e.preventDefault(); }} // Enter apretado no aprieta también el botón que aparece después
      onCancel={(e) => { e.preventDefault(); pedirCierre(); }} onMouseDown={(e) => { if (e.target === ref.current) pedirCierre(); }}>
      <header className="flex items-center justify-between gap-3 pl-5 pr-2 py-2 border-b border-slate-200 dark:border-slate-700 shrink-0">
        <h2 id={idTitulo} className="text-lg font-bold truncate">{titulo}</h2>
        <BotonIcono icono={X} etiqueta="Cerrar" onClick={pedirCierre} disabled={bloqueada} />
      </header>
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 py-4">{children}</div>
      {pie && <footer className="shrink-0 flex flex-wrap justify-end gap-2 px-5 pt-3 pb-[max(.75rem,env(safe-area-inset-bottom))] border-t border-slate-200 dark:border-slate-700">{pie}</footer>}
    </dialog>
  );
}

// Encabezado común de las pantallas.
export function Encabezado({ titulo, detalle, children }) {
  return (
    <header className="shrink-0 flex flex-wrap items-center gap-x-4 gap-y-2 px-4 md:px-6 py-3 bg-white dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
      <div className="flex-1 min-w-[9rem]">
        <h1 className="text-xl md:text-2xl font-bold leading-tight">{titulo}</h1>
        {detalle && <p className="text-sm text-slate-600 dark:text-slate-400 tabular-nums">{detalle}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}

export const Cargando = ({ texto = 'Cargando…' }) => (
  <div role="status" className="flex-1 flex items-center justify-center gap-3 p-10 text-slate-600 dark:text-slate-400">
    <span className="w-5 h-5 rounded-full border-2 border-brand-700 dark:border-etiqueta-400 border-t-transparent dark:border-t-transparent animate-spin" />{texto}
  </div>
);

export const Vacio = ({ icono: Icono, titulo, children, accion }) => (
  <div className="flex-1 flex flex-col items-center justify-center text-center gap-2 px-6 py-12">
    {Icono && <Icono size={34} strokeWidth={1.5} className="text-slate-400 dark:text-slate-500" aria-hidden="true" />}
    <p className="text-lg font-semibold">{titulo}</p>
    {children && <div className="max-w-sm text-slate-600 dark:text-slate-400">{children}</div>}
    {accion && <div className="mt-3">{accion}</div>}
  </div>
);

export const MensajeError = ({ children, onReintentar }) => (
  <div role="alert" className="flex items-center gap-3 rounded-md border border-red-700/60 dark:border-red-400/60 bg-red-50 dark:bg-red-950/40 px-3 py-2.5 text-red-900 dark:text-red-100">
    <AlertTriangle size={18} className="shrink-0" aria-hidden="true" /><p className="flex-1 font-medium">{children}</p>
    {onReintentar && <Boton variante="plano" onClick={onReintentar} className="!min-h-[36px] underline">Reintentar</Boton>}
  </div>
);

// Avisos breves abajo de todo: avisar('Producto borrado', { accion: 'Deshacer', onAccion }).
// avisar.error('...') queda hasta que lo cierren.
const oyentes = new Set();
let siguiente = 1;
export const avisar = (texto, opciones = {}) => oyentes.forEach((f) => f({ id: siguiente++, texto, ...opciones }));
avisar.error = (texto, opciones) => avisar(texto, { ...opciones, error: true });

export function Avisos() {
  const [lista, setLista] = useState([]);
  const caja = useRef(null);
  const quitar = (id) => setLista((l) => l.filter((a) => a.id !== id));
  useEffect(() => {
    const agregar = (a) => {
      setLista((l) => [...l.slice(-2), a]);
      if (!a.error && !a.fijo) setTimeout(() => quitar(a.id), a.accion ? 8000 : 3500);
    };
    oyentes.add(agregar);
    return () => oyentes.delete(agregar);
  }, []);
  // Como popover queda por encima de las ventanas <dialog> abiertas.
  useEffect(() => {
    const c = caja.current;
    if (!c?.showPopover) return;
    if (c.matches(':popover-open')) c.hidePopover();
    if (lista.length) c.showPopover();
  }, [lista]);
  return (
    <div ref={caja} popover="manual" aria-live="polite" className="fixed inset-x-0 top-auto bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-6 mx-auto my-0 w-fit max-w-[calc(100vw-1.5rem)] bg-transparent p-0 space-y-2 overflow-visible">
      {lista.map((a) => (
        <div key={a.id} role={a.error ? 'alert' : undefined} className={`flex items-center gap-2.5 rounded-md pl-3.5 pr-1 min-h-[48px] shadow-hoja font-medium ${a.error ? 'bg-red-800 text-white' : 'bg-tinta text-white dark:bg-slate-100 dark:text-tinta'}`}>
          {a.error ? <AlertTriangle size={18} className="shrink-0" /> : <CheckCircle2 size={18} className="shrink-0" />}
          <span className="py-2 pr-2">{a.texto}</span>
          {a.accion && <button type="button" onClick={() => { quitar(a.id); a.onAccion(); }} className="min-h-[44px] px-3 rounded font-bold underline underline-offset-4">{a.accion}</button>}
          {a.error && <button type="button" aria-label="Cerrar aviso" onClick={() => quitar(a.id)} className="w-11 h-11 flex items-center justify-center"><X size={17} /></button>}
        </div>
      ))}
    </div>
  );
}
