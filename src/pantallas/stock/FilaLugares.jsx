import React from 'react';
import { ArrowRightLeft, Camera, Clock } from 'lucide-react';
import { formatearCantidad } from '../../formato';
import { esDatoViejo, formatearVisto } from './helpersLugares';

export default function FilaLugares({ existencia, lugarVenta, onVerFoto, onTraer }) {
  if (!existencia?.lugares?.length) return null;

  const conDato = existencia.lugares;
  const resumen = conDato.map((l) => `${l.nombre} ${formatearCantidad(l.cantidad)}`).join(' · ');

  // Priorizar la fecha más reciente; si alguna con stock tiene foto, pasar todas para verlas
  const ordenadosPorFecha = [...conDato].sort(
    (a, b) => Date.parse(b.visto || 0) - Date.parse(a.visto || 0)
  );
  const masReciente = ordenadosPorFecha[0];
  const fotos = [...new Set(ordenadosPorFecha.map((l) => l.foto).filter(Boolean))];
  const lugarFoto = ordenadosPorFecha.find((l) => l.foto) || masReciente;

  const datoViejo = conDato.some(
    (l) => (l.cantidad > 0 || conDato.length === 1) && esDatoViejo(l.visto)
  );
  const tieneEnOtro = conDato.some((l) => !l.vende && l.cantidad > 0);
  const textoTraer =
    lugarVenta?.nombre && lugarVenta.nombre.toLowerCase() !== 'negocio'
      ? `Traer a ${lugarVenta.nombre}`
      : 'Traer al negocio';

  const abrirFoto = () => {
    onVerFoto({
      producto: existencia.producto,
      presentacion: existencia.presentacion,
      lugar: lugarFoto?.nombre || '',
      visto: lugarFoto?.visto || masReciente?.visto,
      foto: fotos[0] || null,
      fotos,
    });
  };

  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
      <span className="font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
        {resumen}
      </span>

      {masReciente?.visto && (
        <button
          type="button"
          onClick={abrirFoto}
          className="inline-flex items-center gap-1 underline underline-offset-2 text-slate-700 dark:text-slate-300 hover:text-brand-700 dark:hover:text-brand-300 py-1"
        >
          {fotos.length > 0 && <Camera size={12} aria-hidden="true" />}
          <span>visto {formatearVisto(masReciente.visto)}</span>
        </button>
      )}

      {datoViejo && (
        <span className="badge-base bg-amber-100 dark:bg-amber-950 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-800 font-semibold">
          <Clock size={12} aria-hidden="true" /> Dato viejo
        </span>
      )}

      {tieneEnOtro && lugarVenta && (
        <button
          type="button"
          onClick={() => onTraer(existencia)}
          className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-md border border-brand-700 dark:border-brand-400 text-brand-800 dark:text-brand-200 hover:bg-brand-50 dark:hover:bg-brand-950/50 font-semibold transition-colors"
        >
          <ArrowRightLeft size={13} aria-hidden="true" />
          <span>{textoTraer}</span>
        </button>
      )}
    </div>
  );
}
