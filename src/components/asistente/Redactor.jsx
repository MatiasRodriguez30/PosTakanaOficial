import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, Camera, FileText, Mic, Paperclip, Plus, Square, X } from 'lucide-react';
import { ACEPTA, MAX_ARCHIVOS } from '../../charla';
import { avisar } from '../../ui';
import ImagenAmpliable from './ImagenAmpliable';

const ESFUERZOS = [['low', 'Rápido'], ['medium', 'Equilibrado'], ['high', 'A fondo']];
const minutos = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const redondo = 'shrink-0 w-11 h-11 rounded-full flex items-center justify-center disabled:opacity-50';
const suave = `${redondo} text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700`;

/** Donde se escribe: texto, archivos (con el botón, pegando o arrastrando) y voz. */
export default function Redactor({ ocupado, conEsfuerzo, esfuerzo, onEsfuerzo, onMandar, onFrenar, grabacion, archivos, setArchivos }) {
  const [texto, setTexto] = useState('');
  const [menu, setMenu] = useState(false);
  const area = useRef(null);
  const elegir = useRef(null);
  const camara = useRef(null);
  const cajaMenu = useRef(null);

  useEffect(() => {
    const t = area.current;
    if (!t) return;
    t.style.height = 'auto';
    t.style.height = `${Math.min(t.scrollHeight, 180)}px`;
  }, [texto, grabacion.grabando]);

  useEffect(() => {
    if (!menu) return undefined;
    const cerrar = (e) => { if (e.type === 'keydown' ? e.key === 'Escape' : !cajaMenu.current?.contains(e.target)) setMenu(false); };
    document.addEventListener('pointerdown', cerrar); document.addEventListener('keydown', cerrar);
    return () => { document.removeEventListener('pointerdown', cerrar); document.removeEventListener('keydown', cerrar); };
  }, [menu]);

  const sumar = (lista) => {
    const nuevos = [...lista].map((file, i) => ({ file, nombre: file.name || `pegado-${i + 1}.png`, vista: file.type.startsWith('image/') ? URL.createObjectURL(file) : null }));
    if (!nuevos.length) return;
    if (archivos.length + nuevos.length > MAX_ARCHIVOS) avisar.error(`Mandá hasta ${MAX_ARCHIVOS} archivos por vez`);
    setArchivos([...archivos, ...nuevos].slice(0, MAX_ARCHIVOS));
    area.current?.focus();
  };
  const quitar = (a) => { if (a.vista) URL.revokeObjectURL(a.vista); setArchivos(archivos.filter((x) => x !== a)); };
  const alElegir = (e) => { sumar(e.target.files); e.target.value = ''; };
  const puede = !ocupado && (texto.trim() || archivos.length > 0);
  const mandar = () => { if (!puede) return; onMandar(texto.trim(), archivos); setTexto(''); setArchivos([]); };

  if (grabacion.grabando) {
    return (
      <div className="flex items-center justify-between gap-2 min-h-[60px] px-4 rounded-2xl border-2 border-red-700 dark:border-red-400">
        <span className="flex items-center gap-2.5 font-medium"><span className="w-2.5 h-2.5 rounded-full bg-red-600 motion-safe:animate-pulse" />Grabando <span className="tabular-nums">{minutos(grabacion.segundos)}</span></span>
        <span className="flex gap-2">
          <button type="button" onClick={() => grabacion.detener(true)} className="btn-secondary min-h-[44px] px-3">Cancelar</button>
          <button type="button" onClick={() => grabacion.detener(false)} className="btn-brand min-h-[44px] px-4">Enviar audio</button>
        </span>
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => { e.preventDefault(); mandar(); }}
      className="rounded-2xl border border-slate-400 dark:border-slate-500 bg-white dark:bg-slate-900 has-[textarea:focus]:border-brand-700 dark:has-[textarea:focus]:border-brand-300 has-[textarea:focus]:ring-1 has-[textarea:focus]:ring-brand-700 dark:has-[textarea:focus]:ring-brand-300"
    >
      {archivos.length > 0 && (
        <ul aria-label="Archivos para mandar" className="flex gap-3 overflow-x-auto px-3 pt-3">
          {archivos.map((a) => (
            <li key={a.vista || `${a.nombre}-${a.file.size}`} className="relative shrink-0">
              {a.vista
                ? <ImagenAmpliable src={a.vista} alt={a.nombre} className="w-20 h-20 rounded-lg object-cover border border-slate-300 dark:border-slate-600" />
                : <span className="w-36 h-20 p-2 rounded-lg border border-slate-300 dark:border-slate-600 flex flex-col justify-between"><FileText size={20} aria-hidden="true" /><span className="text-xs truncate">{a.nombre}</span></span>}
              <button type="button" onClick={() => quitar(a)} aria-label={`Quitar ${a.nombre}`} className="absolute top-0 right-0 w-11 h-11 -mt-2 -mr-2 flex items-center justify-center"><span className="w-6 h-6 rounded-full bg-slate-900 text-white flex items-center justify-center"><X size={14} /></span></button>
            </li>
          ))}
        </ul>
      )}
      <textarea
        ref={area} rows={1} value={texto} maxLength={4000}
        aria-label="Mensaje para el asistente" placeholder="Pedí algo o pegá una foto…"
        onChange={(e) => setTexto(e.target.value)}
        onPaste={(e) => { const f = [...e.clipboardData.files]; if (f.length) { e.preventDefault(); sumar(f); } }}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); mandar(); } }}
        className="block w-full resize-none bg-transparent px-4 pt-3 pb-1 text-base !outline-none placeholder:text-slate-600 dark:placeholder:text-slate-400"
      />
      <div className="flex items-center gap-1 px-2 pb-2">
        <div className="relative" ref={cajaMenu}>
          <button type="button" onClick={() => setMenu(!menu)} aria-expanded={menu} aria-label="Agregar fotos o archivos" className={suave}><Plus size={22} /></button>
          {menu && (
            <div className="absolute bottom-full left-0 mb-2 w-60 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 shadow-lg py-1 z-10">
              <button type="button" onClick={() => { setMenu(false); camara.current.click(); }} className="w-full min-h-[48px] px-4 flex items-center gap-3 text-left hover:bg-slate-100 dark:hover:bg-slate-700"><Camera size={20} />Sacar una foto</button>
              <button type="button" onClick={() => { setMenu(false); elegir.current.click(); }} className="w-full min-h-[48px] px-4 flex items-center gap-3 text-left hover:bg-slate-100 dark:hover:bg-slate-700"><Paperclip size={20} />Subir fotos o archivos</button>
            </div>
          )}
        </div>
        <input ref={elegir} type="file" multiple accept={ACEPTA} onChange={alElegir} className="hidden" aria-label="Subir fotos o archivos" />
        <input ref={camara} type="file" accept="image/*" capture="environment" onChange={alElegir} className="hidden" aria-label="Sacar una foto" />
        <span className="flex-1" />
        {conEsfuerzo && (
          <select value={esfuerzo} onChange={(e) => onEsfuerzo(e.target.value)} aria-label="Cuánto piensa" className="h-11 px-2 rounded-lg bg-transparent font-medium text-slate-700 dark:text-slate-200 dark:bg-slate-900">
            {ESFUERZOS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
          </select>
        )}
        <button type="button" onClick={grabacion.iniciar} disabled={ocupado} aria-label="Dictar por voz" className={suave}><Mic size={20} /></button>
        {ocupado
          ? <button type="button" onClick={onFrenar} aria-label="Frenar" className={`${redondo} bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900`}><Square size={16} fill="currentColor" /></button>
          : <button type="submit" disabled={!puede} aria-label="Enviar" className={`${redondo} bg-brand-700 text-white`}><ArrowUp size={22} /></button>}
      </div>
    </form>
  );
}
