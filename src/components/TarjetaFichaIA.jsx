import React, { useEffect, useId, useState } from 'react';
import { AlertCircle, Archive, Check, Loader2, Pencil, Plus, RotateCcw, X } from 'lucide-react';
import { api } from '../api';

const OPS = {
  crear: { titulo: 'Crear', boton: 'Confirmar y crear', icono: Plus, hecho: 'alta hecha' },
  modificar: { titulo: 'Modificar', boton: 'Confirmar cambios', icono: Pencil, hecho: 'cambios guardados' },
  baja: { titulo: 'Dar de baja', boton: 'Confirmar baja', icono: Archive, hecho: 'baja hecha' },
  restaurar: { titulo: 'Recuperar', boton: 'Recuperar', icono: RotateCcw, hecho: 'ya está de nuevo' },
};
const mostrar = (c) => (c.tipo === 'si_no' ? (c.antes ? 'sí' : 'no') : c.antes || 'vacío');

// Alta, baja o cambio de algo que no es un producto (categoría, cliente, proveedor…). Al confirmar
// se llama a la misma ruta que usa la pantalla de siempre, con sus mismas reglas.
export default function TarjetaFichaIA({ propuesta, borrador, estado, resultado, onConfirmada, onCancelada, onCatalogoCambio, onEditar }) {
  const [campos, setCampos] = useState(borrador?.campos || propuesta.campos || []);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const id = useId();
  const op = OPS[propuesta.op];
  const Icono = op.icono;
  const esBaja = propuesta.op === 'baja';

  useEffect(() => { if (estado === 'pendiente') onEditar?.({ campos }); });

  const confirmar = async () => {
    const falta = campos.find((c) => c.obligatorio && !String(c.valor).trim());
    if (falta) { setError(`Falta completar: ${falta.etiqueta}.`); return; }
    setError('');
    setEnviando(true);
    try {
      const cuerpo = Object.fromEntries(campos.map((c) => [c.clave, c.tipo === 'texto' ? c.valor.trim() : c.valor]));
      if (propuesta.metodo === 'DELETE') await api.delete(propuesta.ruta);
      else if (propuesta.metodo === 'PUT') await api.put(propuesta.ruta, cuerpo);
      else await api.post(propuesta.ruta, cuerpo);
      onCatalogoCambio?.();
      const nombre = campos.find((c) => /^nombre/.test(c.clave))?.valor.trim() || propuesta.nombre;
      onConfirmada({ mensaje: `${propuesta.titulo[0].toUpperCase()}${propuesta.titulo.slice(1)} «${nombre}»: ${op.hecho}.` });
    } catch (e) {
      setError(e.message || 'No se pudo guardar.');
    } finally {
      setEnviando(false);
    }
  };

  if (estado === 'cancelada') {
    return <p className="mt-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 px-3 py-2 text-xs text-slate-600 dark:text-slate-400">{resultado?.mensaje || 'Acción cancelada. No se modificó ningún dato.'}</p>;
  }
  if (estado === 'confirmada') {
    return (
      <p className="mt-3 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 p-3 flex items-center gap-2 text-xs font-semibold text-emerald-900 dark:text-emerald-200">
        <Check size={15} className="shrink-0 text-emerald-700 dark:text-emerald-400" /> {resultado?.mensaje}
      </p>
    );
  }

  return (
    <section aria-label={`${op.titulo} ${propuesta.titulo}`} className={`mt-3 rounded-lg border p-3.5 space-y-3 ${esBaja ? 'border-red-300 dark:border-red-800 bg-red-50/70 dark:bg-red-950/30' : 'border-brand-300 dark:border-brand-800 bg-slate-50/80 dark:bg-slate-900/50'}`}>
      <div className={`flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide ${esBaja ? 'text-red-800 dark:text-red-300' : 'text-brand-800 dark:text-brand-300'}`}>
        <Icono size={14} /> {op.titulo} {propuesta.titulo}
      </div>
      {propuesta.op !== 'crear' && <p className="text-sm font-bold text-slate-900 dark:text-slate-100">{propuesta.nombre}</p>}
      {campos.map((c, i) => {
        const poner = (valor) => setCampos((prev) => prev.map((x, k) => (k === i ? { ...x, valor } : x)));
        const cambio = c.antes !== null && c.valor !== c.antes && <span className="ml-2 font-normal text-amber-700 dark:text-amber-300">(antes: {mostrar(c)})</span>;
        return c.tipo === 'si_no' ? (
          <label key={c.clave} className="min-h-[44px] flex items-center gap-2 text-sm font-medium cursor-pointer">
            <input type="checkbox" checked={c.valor} disabled={enviando} onChange={(e) => poner(e.target.checked)} className="w-5 h-5 accent-brand-700" />
            <span>{c.etiqueta}{cambio}</span>
          </label>
        ) : (
          <div key={c.clave} className="space-y-1">
            <label htmlFor={`${id}-${c.clave}`} className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">{c.etiqueta}{!c.obligatorio && ' (opcional)'}{cambio}</label>
            <input id={`${id}-${c.clave}`} type="text" value={c.valor} disabled={enviando} onChange={(e) => poner(e.target.value)} className="input-base h-9 text-sm" />
          </div>
        );
      })}
      {propuesta.aviso && <p className="text-xs text-slate-700 dark:text-slate-300">{propuesta.aviso}</p>}
      {error && (
        <p role="alert" className="text-xs text-red-800 dark:text-red-200 bg-red-100 dark:bg-red-900/40 border border-red-300 dark:border-red-700 rounded-md px-2.5 py-2 flex items-center gap-1.5">
          <AlertCircle size={14} className="shrink-0" /> {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button type="button" disabled={enviando} onClick={confirmar} className={`${esBaja ? 'btn-danger' : 'btn-brand'} px-3.5 py-2 text-xs inline-flex items-center gap-1.5`}>
          {enviando ? <Loader2 size={14} className="animate-spin" /> : <Icono size={14} />} {op.boton}
        </button>
        <button type="button" disabled={enviando} onClick={onCancelada} className="btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5"><X size={14} /> Cancelar</button>
      </div>
    </section>
  );
}
