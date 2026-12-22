import React, { useEffect, useMemo, useRef, useState } from 'react';
import { SlidersHorizontal, X } from 'lucide-react';
import { normalizarTexto } from '../buscarLocal';
import { cuantosFiltros, opcionesCategorias, ORDENES, SIN_FILTROS, TAMANOS } from '../filtros';
import { Boton, Hoja } from './index';

const chip = (activo) => `shrink-0 min-h-[40px] px-3.5 rounded-full font-medium text-sm whitespace-nowrap inline-flex items-center gap-1.5 ${activo
  ? 'bg-brand-700 text-white dark:bg-brand-300 dark:text-tinta'
  : 'text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'}`;

function Tamanos({ valor, onCambiar }) {
  return (
    <div role="group" aria-label="Tamaño" className="flex rounded-md border border-slate-400 dark:border-slate-500 overflow-hidden shrink-0">
      {TAMANOS.map(([id, nombre], i) => (
        <button key={id} type="button" aria-pressed={valor === id} onClick={() => onCambiar(id)}
          className={`min-h-[40px] flex-1 px-3 text-sm font-medium whitespace-nowrap ${i ? 'border-l border-slate-300 dark:border-slate-600' : ''} ${valor === id ? 'bg-brand-700 text-white' : 'bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700'}`}>{nombre}</button>
      ))}
    </div>
  );
}

function Orden({ valor, onCambiar, ordenes, className = '' }) {
  return (
    <select aria-label="Ordenar" value={valor} onChange={(e) => onCambiar(e.target.value)} className={`input-base h-[42px] text-sm font-medium ${className}`}>
      {ordenes.map(([id, nombre]) => <option key={id} value={id}>{nombre}</option>)}
    </select>
  );
}

/**
 * Categorías, tamaño y orden. Con pocas categorías alcanza con los chips; con
 * muchas, "Filtros" abre todas con buscador. Los chips sólo muestran lo que
 * todavía combina con lo elegido, así nunca se llega a una lista vacía.
 */
export default function BarraFiltros({ productos, categorias, valor, onCambiar, conTamanos = true, ordenes = ORDENES, className = '' }) {
  const [abierta, setAbierta] = useState(false);
  const [texto, setTexto] = useState('');
  const opciones = useMemo(() => opcionesCategorias(productos, categorias, valor), [productos, categorias, valor]);
  const fila = useRef(null);
  useEffect(() => { if (fila.current) fila.current.scrollLeft = 0; }, [valor.categorias]); // lo elegido pasa adelante
  const cambiar = (parte) => onCambiar({ ...valor, ...parte });
  const alternar = (cod) => cambiar({ categorias: valor.categorias.includes(cod) ? valor.categorias.filter((c) => c !== cod) : [...valor.categorias, cod] });
  const cuantos = cuantosFiltros(valor);
  const q = normalizarTexto(texto);
  const enHoja = q ? opciones.filter((o) => normalizarTexto(o.nombre).includes(q)) : opciones;
  const cerrar = () => { setAbierta(false); setTexto(''); };

  return (
    <div className={`flex items-center gap-2 min-w-0 ${className}`}>
      <button type="button" onClick={() => setAbierta(true)} aria-haspopup="dialog"
        className="shrink-0 min-h-[42px] px-3 rounded-md border border-slate-400 dark:border-slate-500 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 font-semibold text-sm inline-flex items-center gap-2">
        <SlidersHorizontal size={17} aria-hidden="true" />Filtros
        {cuantos > 0 && <span className="min-w-[1.35rem] px-1 rounded-full bg-brand-700 text-white dark:bg-brand-300 dark:text-tinta text-xs leading-[1.35rem] text-center tabular-nums">{cuantos}</span>}
      </button>
      <div ref={fila} role="group" aria-label="Categorías" className="flex-1 min-w-0 flex gap-1 overflow-x-auto [scrollbar-width:none]">
        {cuantos > 0 && <button type="button" onClick={() => onCambiar(SIN_FILTROS)} className={chip(false)}><X size={15} aria-hidden="true" />Limpiar</button>}
        {opciones.slice(0, 14).map((o) => (
          <button key={o.cod} type="button" aria-pressed={o.elegida} onClick={() => alternar(o.cod)} className={chip(o.elegida)}>
            {o.nombre}{!o.elegida && <span className="text-xs font-normal text-slate-600 dark:text-slate-400 tabular-nums">{o.cuantos}</span>}
          </button>
        ))}
        {opciones.length > 14 && <button type="button" onClick={() => setAbierta(true)} className={`${chip(false)} underline underline-offset-4`}>Ver las {opciones.length}</button>}
      </div>
      {conTamanos && <div className="hidden 2xl:block"><Tamanos valor={valor.tamanos} onCambiar={(tamanos) => cambiar({ tamanos })} /></div>}
      <Orden valor={valor.orden} onCambiar={(orden) => cambiar({ orden })} ordenes={ordenes} className="hidden xl:block !w-[12.5rem] shrink-0" />

      <Hoja abierta={abierta} onCerrar={cerrar} titulo="Filtros y orden"
        pie={<>{cuantos > 0 && <Boton onClick={() => onCambiar(SIN_FILTROS)}>Limpiar</Boton>}<Boton variante="primario" onClick={cerrar}>Ver productos</Boton></>}>
        <div className="space-y-5">
          <div><p className="font-semibold mb-1.5">Ordenar</p><Orden valor={valor.orden} onCambiar={(orden) => cambiar({ orden })} ordenes={ordenes} /></div>
          {conTamanos && <div><p className="font-semibold mb-1.5">Tamaño</p><Tamanos valor={valor.tamanos} onCambiar={(tamanos) => cambiar({ tamanos })} /></div>}
          <div>
            <p className="font-semibold mb-1.5">Categorías</p>
            {(opciones.length > 8 || texto) && <input type="search" aria-label="Buscar categoría" placeholder="Buscar categoría…" value={texto} onChange={(e) => setTexto(e.target.value)} className="input-base h-11 mb-2" />}
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-4">
              {enHoja.map((o) => (
                <li key={o.cod}>
                  <label className="min-h-[46px] flex items-center gap-3 border-b border-slate-200 dark:border-slate-700 cursor-pointer">
                    <input type="checkbox" checked={o.elegida} onChange={() => alternar(o.cod)} className="w-5 h-5 accent-brand-700 dark:accent-brand-400" />
                    <span className="flex-1 min-w-0 truncate">{o.nombre}</span>
                    <span className="text-sm text-slate-600 dark:text-slate-400 tabular-nums">{o.cuantos}</span>
                  </label>
                </li>
              ))}
            </ul>
            {!enHoja.length && <p className="text-slate-600 dark:text-slate-400 py-3">Ninguna categoría con ese nombre.</p>}
          </div>
        </div>
      </Hoja>
    </div>
  );
}
