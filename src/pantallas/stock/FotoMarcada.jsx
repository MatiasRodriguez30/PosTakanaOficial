import React from 'react';
import { getApiUrl } from '../../api';

/** Foto con cada bolsa recuadrada y el resto oscurecido. Las cajas son [ymin, xmin, ymax, xmax] de 0 a 1000. */
export default function FotoMarcada({ ruta, cajas = [], alt }) {
  const hueco = ([y0, x0, y1, x1]) => `M${x0} ${y0}H${x1}V${y1}H${x0}Z`;
  return (
    <div className="relative w-fit mx-auto rounded-md overflow-hidden bg-slate-200 dark:bg-slate-900">
      <img src={`${getApiUrl()}${ruta}`} alt={alt} className="block max-w-full max-h-[58dvh] min-h-[8rem] min-w-[8rem]" />
      {cajas.length > 0 && (
        <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true" data-cajas={cajas.length} className="absolute inset-0 w-full h-full">
          <defs>
            <mask id={`m${cajas.flat().join('-')}`}>
              <rect width="1000" height="1000" fill="#fff" />
              {cajas.map((c) => <path key={c.join('-')} d={hueco(c)} fill="#000" />)}
            </mask>
          </defs>
          <rect width="1000" height="1000" fill="#000" fillOpacity=".5" mask={`url(#m${cajas.flat().join('-')})`} />
          {cajas.map((c) => (
            <g key={c.join('-')} fill="none">
              <path d={hueco(c)} stroke="#171b18" strokeWidth="8" vectorEffect="non-scaling-stroke" />
              <path d={hueco(c)} stroke="#ffcc17" strokeWidth="4" vectorEffect="non-scaling-stroke" />
            </g>
          ))}
        </svg>
      )}
    </div>
  );
}
