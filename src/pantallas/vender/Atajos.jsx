import React from 'react';
import { Hoja } from '../../ui';

const ATAJOS = [
  ['F2', 'Ir al buscador, desde cualquier lado'],
  ['↓ ↑ ← →', 'Moverse entre los precios'],
  ['Enter', 'Agregar el precio marcado'],
  ['+  −', 'Sumar o restar 1 del precio marcado'],
  ['F6', 'Cambiar la cantidad de lo último que agregaste'],
  ['F4', 'Poner el cliente'],
  ['F8', 'Dejar la venta en espera'],
  ['F9', 'Cobrar. Con 1, 2, 3 elegís cómo paga y Enter confirma'],
  ['Esc', 'Borrar la búsqueda y volver al buscador'],
  ['F1', 'Ver esta ayuda'],
];

export default function Atajos({ abierta, onCerrar }) {
  return (
    <Hoja abierta={abierta} onCerrar={onCerrar} titulo="Vender sin tocar el mouse">
      <dl className="divide-y divide-slate-200 dark:divide-slate-700">
        {ATAJOS.map(([tecla, que]) => (
          <div key={tecla} className="flex items-center gap-4 py-2.5">
            <dt className="w-24 shrink-0"><kbd className="font-mono font-semibold text-sm px-2 py-1 rounded border border-slate-400 dark:border-slate-500 bg-slate-100 dark:bg-slate-700 whitespace-nowrap">{tecla}</kbd></dt>
            <dd>{que}</dd>
          </div>
        ))}
      </dl>
    </Hoja>
  );
}
