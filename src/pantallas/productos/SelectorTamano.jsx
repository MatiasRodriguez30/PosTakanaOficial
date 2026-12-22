import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Plus } from 'lucide-react';
import { normalizarTexto } from '../../buscarLocal';
import { kilosDe } from '../../filtros';

const ES = new Intl.Collator('es', { sensitivity: 'base', numeric: true });
const limpio = (t) => normalizarTexto(t).replace(/\s+/g, '').replace(',', '.');

/** "20" encuentra primero el de 20 kg, después lo que empieza con 20 y al final lo que lo contiene. */
export function buscarTamanos(tamanos, texto) {
  const q = limpio(texto);
  const numero = /^\d+(\.\d+)?(k|kg)?$/.test(q) ? parseFloat(q) : null;
  const puntaje = (nombre) => {
    if (!q) return 0;
    const n = limpio(nombre);
    if (n === q || (numero !== null && kilosDe(nombre) === numero)) return 0;
    if (n.startsWith(q)) return 1;
    return n.includes(q) ? 2 : -1;
  };
  return tamanos
    .map((t) => ({ t, p: puntaje(t.nombreTipoPresentacion), k: kilosDe(t.nombreTipoPresentacion) ?? Infinity }))
    .filter((x) => x.p >= 0)
    .sort((a, b) => a.p - b.p || (a.k === b.k ? 0 : a.k - b.k) || ES.compare(a.t.nombreTipoPresentacion, b.t.nombreTipoPresentacion))
    .map((x) => x.t);
}

/** Campo para elegir el tamaño escribiendo. La lista está siempre a la vista mientras se elige. */
export default function SelectorTamano({ tamanos, valor, onElegir, onCrear, usados = [], etiqueta, error = false, disabled = false }) {
  const [texto, setTexto] = useState(null); // null = se muestra lo elegido
  const [abierta, setAbierta] = useState(false);
  const [marcada, setMarcada] = useState(0);
  const id = useId();
  const lista = useRef(null);
  const elegido = tamanos.find((t) => String(t.codTipoPresentacion) === String(valor));
  const hallados = useMemo(() => buscarTamanos(tamanos, texto || ''), [tamanos, texto]);
  const usado = (t) => usados.some((u) => String(u) === String(t.codTipoPresentacion)) && t !== elegido;
  const escrito = (texto || '').trim();
  const nuevo = /^\d+([.,]\d+)?$/.test(escrito) ? `${escrito}kg` : escrito;
  const ofreceCrear = !!onCrear && !!escrito && !tamanos.some((t) => limpio(t.nombreTipoPresentacion) === limpio(nuevo));
  const total = hallados.length + (ofreceCrear ? 1 : 0);

  const abrir = () => {
    if (abierta || disabled) return;
    setAbierta(true);
    setMarcada(Math.max(0, buscarTamanos(tamanos, '').indexOf(elegido)));
  };
  const cerrar = () => { setAbierta(false); setTexto(null); };
  const elegir = (i) => {
    if (i < hallados.length) {
      if (usado(hallados[i])) return;
      onElegir(String(hallados[i].codTipoPresentacion));
    } else if (ofreceCrear) onCrear(nuevo);
    else return;
    cerrar();
  };

  useEffect(() => { if (abierta) lista.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' }); }, [abierta, marcada, texto]);

  const alTeclear = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!abierta) abrir();
      else if (total) setMarcada((m) => (m + (e.key === 'ArrowDown' ? 1 : total - 1)) % total);
    } else if (e.key === 'Enter' && abierta) {
      e.preventDefault(); // que no guarde el producto a medio cargar
      elegir(marcada);
    } else if (e.key === 'Tab' && abierta && escrito && marcada < hallados.length) elegir(marcada);
    else if (e.key === 'Escape' && abierta) { e.preventDefault(); e.stopPropagation(); cerrar(); }
  };

  const opcion = (i, contenido, { bloqueada = false, clave }) => (
    <li key={clave} id={`${id}-${i}`} role="option" aria-selected={i === marcada} aria-disabled={bloqueada || undefined}
      onMouseDown={(e) => e.preventDefault()} onClick={() => elegir(i)}
      className={`min-h-[42px] px-3 flex items-center gap-2 ${bloqueada ? 'text-slate-600 dark:text-slate-400' : 'cursor-pointer'} ${i === marcada ? 'bg-brand-100 dark:bg-brand-900' : 'hover:bg-slate-100 dark:hover:bg-slate-700'}`}>{contenido}</li>
  );

  return (
    <div className="relative flex-1 min-w-0">
      <input type="text" role="combobox" aria-label={etiqueta} aria-expanded={abierta} aria-controls={`${id}-lista`} aria-autocomplete="list" aria-invalid={error || undefined}
        aria-activedescendant={abierta && total ? `${id}-${marcada}` : undefined}
        autoComplete="off" disabled={disabled} placeholder="Escribí 20 o elegí de la lista"
        value={texto ?? elegido?.nombreTipoPresentacion ?? ''}
        onFocus={(e) => { e.target.select(); abrir(); }} onClick={abrir} onBlur={cerrar} onKeyDown={alTeclear}
        onChange={(e) => { setTexto(/^\d{8,}$/.test(e.target.value) ? '' : e.target.value); /* un código escaneado no es un tamaño */ setAbierta(true); setMarcada(0); }}
        className={`input-base h-10 !pr-9 ${error ? '!border-red-700 dark:!border-red-400' : ''}`} />
      <ChevronDown size={17} aria-hidden="true" className="absolute right-2.5 top-3 pointer-events-none text-slate-600 dark:text-slate-400" />
      {abierta && (
        <ul ref={lista} id={`${id}-lista`} role="listbox" aria-label="Tamaños"
          className="absolute z-30 left-0 right-0 top-full mt-1 max-h-64 overflow-y-auto overscroll-contain rounded-md border border-slate-400 dark:border-slate-500 bg-white dark:bg-slate-800 shadow-lg divide-y divide-slate-200 dark:divide-slate-700">
          {hallados.map((t, i) => opcion(i, <>
            <span className="flex-1 min-w-0 truncate font-medium">{t.nombreTipoPresentacion}</span>
            {t === elegido && <Check size={16} aria-hidden="true" />}
            {usado(t) && <span className="text-xs">ya está en este producto</span>}
          </>, { bloqueada: usado(t), clave: t.codTipoPresentacion }))}
          {ofreceCrear && opcion(hallados.length, <><Plus size={16} aria-hidden="true" /><span className="font-semibold">Crear “{nuevo}”</span></>, { clave: 'nuevo' })}
          {!total && <li role="option" aria-selected="false" aria-disabled="true" className="px-3 py-2.5 text-slate-600 dark:text-slate-400">No hay tamaños cargados</li>}
        </ul>
      )}
    </div>
  );
}
