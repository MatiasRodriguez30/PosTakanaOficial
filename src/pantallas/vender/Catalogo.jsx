import React, { memo } from 'react';
import { getApiUrl } from '../../api';
import { entraEnTamano, kilosDe, precioPorKilo } from '../../filtros';
import { formatearPesos } from '../../formato';

export { kilosDe };
export const tamanio = (p) => {
  const nombre = p.tipo_presentacion?.nombreTipoPresentacion || '';
  const kg = kilosDe(nombre);
  return kg === null ? nombre : `${String(kg).replace('.', ',')} kg`;
};
export const ordenadas = (presentaciones) =>
  [...(presentaciones || [])].sort((a, b) =>
    (kilosDe(a.tipo_presentacion?.nombreTipoPresentacion) ?? 0) - (kilosDe(b.tipo_presentacion?.nombreTipoPresentacion) ?? 0));

const entero = (valor) => formatearPesos(valor).replace(/,00$/, '');

// Un producto = un renglón con sus etiquetas de góndola. Tocar la etiqueta la
// manda al ticket: no hay "elegir opción" ni ventana en el medio.
const Producto = memo(function Producto({ producto, enTicket, onAgregar, stock, enOtroLado, tamanos, porKilo }) {
  return (
    <li className="flex gap-3 px-3 py-2.5 bg-white dark:bg-slate-800 border-b md:border md:rounded-lg border-slate-200 dark:border-slate-700">
      {producto.imgUrlProducto && (
        <img src={`${getApiUrl()}${producto.imgUrlProducto}`} alt="" loading="lazy" onError={(e) => { e.currentTarget.hidden = true; }} width="56" height="56" className="w-14 h-14 rounded object-cover shrink-0 bg-slate-100" />
      )}
      <div className={`min-w-0 flex-1 ${producto.presentaciones?.length === 1 ? 'flex items-center gap-3 md:block' : ''}`}>
        <h3 className="flex-1 font-semibold leading-snug [overflow-wrap:anywhere]">{producto.nombre}</h3>
        <div className={`flex flex-wrap gap-2 ${producto.presentaciones?.length === 1 ? 'shrink-0 md:mt-1.5' : 'mt-1.5'}`}>
          {ordenadas(producto.presentaciones).filter((p) => entraEnTamano(p, tamanos)).map((p) => {
            const cantidad = enTicket.get(p.id);
            const hay = stock?.get(p.id);
            const otroLado = enOtroLado?.get(p.id);
            const kilo = porKilo && kilosDe(p.tipo_presentacion?.nombreTipoPresentacion) !== 1 ? precioPorKilo(p) : null;
            return (
              <button key={p.id} type="button" data-flecha={p.id} onClick={() => onAgregar(producto, p)}
                aria-label={`Agregar ${producto.nombre} ${tamanio(p)}, ${formatearPesos(p.precio)}${cantidad ? `. Ya hay ${cantidad} en el ticket` : ''}${otroLado ? `. No hay en el negocio: ${otroLado}` : ''}`}
                className={`relative flex items-stretch min-h-[44px] rounded overflow-hidden border-2 focus-visible:!outline focus-visible:!outline-[3px] focus-visible:!outline-offset-2 focus-visible:!outline-brand-700 dark:focus-visible:!outline-white active:translate-y-px transition-colors ${cantidad ? 'border-tinta dark:border-white' : 'border-transparent hover:border-tinta/40 dark:hover:border-white/60'}`}>
                <span className="px-2.5 flex flex-col items-center justify-center bg-slate-100 dark:bg-slate-700 text-sm font-semibold leading-tight whitespace-nowrap">
                  {tamanio(p)}
                  {kilo && <span className="text-xs font-medium text-slate-600 dark:text-slate-300 tabular-nums">{entero(Math.round(kilo))} el kg</span>}
                  {otroLado && <span className="text-xs font-semibold max-w-[9rem] truncate">{otroLado}</span>}
                  {!otroLado && hay !== undefined && hay !== null && <span className={`text-xs font-medium ${hay <= 0 ? 'text-red-700 dark:text-red-300' : 'text-slate-600 dark:text-slate-300'}`}>{hay <= 0 ? 'sin stock' : `quedan ${String(hay).replace('.', ',')}`}</span>}
                </span>
                <span className="px-2.5 flex items-center bg-etiqueta-400 text-tinta font-precio font-bold text-xl tabular-nums whitespace-nowrap">{entero(p.precio)}</span>
              </button>
            );
          })}
          {!producto.presentaciones?.length && <span className="text-sm text-slate-600 dark:text-slate-400">Sin precio cargado</span>}
        </div>
      </div>
    </li>
  );
});

export default function Catalogo({ productos, enTicket, onAgregar, stock, enOtroLado, tamanos = 'todo', porKilo = false }) {
  return (
    <ul className="grid md:gap-2 md:p-3 [grid-template-columns:repeat(auto-fill,minmax(min(100%,19rem),1fr))] items-stretch">
      {productos.map((p) => <Producto key={p.id} producto={p} enTicket={enTicket} onAgregar={onAgregar} stock={stock} enOtroLado={enOtroLado} tamanos={tamanos} porKilo={porKilo} />)}
    </ul>
  );
}
