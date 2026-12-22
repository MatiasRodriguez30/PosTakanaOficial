import React from 'react';
import { getApiUrl } from '../../api';
import { Boton, Hoja } from '../../ui';
import { formatearVisto } from './helpersLugares';

export default function HojaVerFoto({ abierta, onCerrar, info }) {
  const fotos = info?.fotos?.length ? info.fotos : info?.foto ? [info.foto] : [];

  return (
    <Hoja
      abierta={abierta && Boolean(info)}
      onCerrar={onCerrar}
      titulo={info ? `${info.producto} · ${info.lugar}` : 'Foto de revisión'}
      ancho="40rem"
      pie={<Boton onClick={onCerrar}>Cerrar</Boton>}
    >
      {info && (
        <div className="space-y-3">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {info.presentacion} · Visto {formatearVisto(info.visto)}
          </p>
          {fotos.length > 0 ? (
            <div className="space-y-3">
              {fotos.map((ruta, i) => (
                <img
                  key={ruta}
                  src={`${getApiUrl()}${ruta}`}
                  alt={`Foto ${i + 1} de ${info.lugar}`}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900"
                />
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Esta anotación se cargó a mano o por traslado y no tiene foto asociada.
            </p>
          )}
        </div>
      )}
    </Hoja>
  );
}
