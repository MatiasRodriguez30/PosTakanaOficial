import React, { useState } from 'react';
import { Package, ScanLine, Loader2, AlertCircle } from 'lucide-react';
import { api, getApiUrl } from '../api';
import { formatearPesos, reproducirBeepEscaneo } from '../formato';

export default function TarjetaProductoIA({ producto, onSolicitarEscaneo, onSkuActualizado }) {
  const [guardandoCod, setGuardandoCod] = useState(null);
  const [errorSku, setErrorSku] = useState('');

  const imgSrc = producto.imgUrlProducto
    ? producto.imgUrlProducto.startsWith('http')
      ? producto.imgUrlProducto
      : `${getApiUrl()}${producto.imgUrlProducto}`
    : null;

  const guardarSku = async (codTipoPresentacion, codigo) => {
    const limpio = (codigo || '').trim();
    if (!limpio) return;
    setErrorSku('');
    setGuardandoCod(codTipoPresentacion);
    try {
      const actualizado = await api.patch(
        `/api/productos/${producto.id}/presentaciones/${codTipoPresentacion}/sku`,
        { sku: limpio }
      );
      reproducirBeepEscaneo(true);
      if (onSkuActualizado) {
        onSkuActualizado(producto.id, codTipoPresentacion, actualizado.sku);
      }
    } catch (e) {
      setErrorSku(e.message || 'No se pudo guardar el código de barras.');
    } finally {
      setGuardandoCod(null);
    }
  };

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-900/60 p-3 space-y-2.5">
      <div className="flex items-start gap-3">
        {imgSrc ? (
          <img
            src={imgSrc}
            alt={producto.nombre}
            className="w-11 h-11 rounded-md object-cover border border-slate-200 dark:border-slate-700 shrink-0 bg-white dark:bg-slate-800"
          />
        ) : (
          <div className="w-11 h-11 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 flex items-center justify-center shrink-0">
            <Package size={18} className="text-slate-400" />
          </div>
        )}

        <div className="min-w-0 flex-1">
          <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug">
            {producto.nombre}
          </h4>
          {(producto.categorias || []).length > 0 ? (
            <div className="flex flex-wrap gap-1 mt-1">
              {producto.categorias.map((cat) => (
                <span
                  key={cat}
                  className="badge-base bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-[11px]"
                >
                  {cat}
                </span>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Sin categoría</p>
          )}
        </div>
      </div>

      {(producto.presentaciones || []).length > 0 ? (
        <div className="divide-y divide-slate-200 dark:divide-slate-700/80 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden">
          {producto.presentaciones.map((pp) => {
            const ocupada = guardandoCod === pp.codTipoPresentacion;
            return (
              <div
                key={pp.codTipoPresentacion}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-semibold text-slate-800 dark:text-slate-100 min-w-[56px]">
                    {pp.nombreTipo}
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
                    {formatearPesos(pp.precio)}
                  </span>
                </div>

                {pp.sku ? (
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    {pp.sku}
                  </span>
                ) : onSolicitarEscaneo ? (
                  <button
                    type="button"
                    disabled={ocupada}
                    onClick={() =>
                      onSolicitarEscaneo((codigo) => guardarSku(pp.codTipoPresentacion, codigo))
                    }
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:border-brand-700 dark:hover:border-brand-400 text-slate-600 dark:text-slate-300 text-[11px] font-medium transition-colors"
                  >
                    {ocupada ? <Loader2 size={11} className="animate-spin" /> : <ScanLine size={11} />}
                    Escanear
                  </button>
                ) : (
                  <span className="text-[11px] text-slate-400">Sin código</span>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <p className="text-xs text-slate-500 dark:text-slate-400">Sin presentaciones cargadas.</p>
      )}

      {errorSku && (
        <p className="text-[11px] text-red-700 dark:text-red-300 flex items-center gap-1">
          <AlertCircle size={12} /> {errorSku}
        </p>
      )}
    </div>
  );
}
