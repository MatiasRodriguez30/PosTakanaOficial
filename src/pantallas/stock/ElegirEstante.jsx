import React, { useState } from 'react';
import { AlertTriangle, Check, Camera, Pencil, Plus, Trash2 } from 'lucide-react';
import { api } from '../../api';
import { avisar, Boton, BotonIcono, MensajeError } from '../../ui';
import { cambiosDeEstante, formatearVisto } from './helpersLugares';

const Estado = ({ estante }) => {
  if (estante.estado === 'sin_foto') return <span className="flex items-center gap-1.5"><Camera size={15} aria-hidden="true" className="shrink-0" />Todavía sin foto</span>;
  if (estante.estado === 'al_dia') return <span className="flex items-center gap-1.5"><Check size={15} aria-hidden="true" className="shrink-0" />Sigue igual desde la foto: {formatearVisto(estante.visto)}</span>;
  return (
    <span className="flex items-start gap-1.5 font-semibold text-red-700 dark:text-red-300">
      <AlertTriangle size={15} aria-hidden="true" className="mt-0.5 shrink-0" />
      <span>Cambió: {cambiosDeEstante(estante).join('; ')}</span>
    </span>
  );
};

/** Lista de estantes de un lugar: cuál se va a fotografiar y cuáles tuvieron movimiento. `valor`: código, null = todo el lugar, undefined = sin elegir. */
export default function ElegirEstante({ lugar, estantes, valor, onElegir, esAdmin, onCambio }) {
  const [editando, setEditando] = useState(null); // 'nuevo' | código del que se renombra
  const [nombre, setNombre] = useState('');
  const [quitando, setQuitando] = useState(null);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const hacer = async (accion) => {
    setOcupado(true); setError('');
    try { await accion(); await onCambio(); setEditando(null); setQuitando(null); setNombre(''); } catch (e) { setError(e.message); } finally { setOcupado(false); }
  };
  const guardar = () => hacer(async () => {
    if (editando !== 'nuevo') { await api.put(`/api/lugares/estantes/${editando}`, { nombre }); return; }
    onElegir((await api.post(`/api/lugares/${lugar.codLugar}/estantes`, { nombre })).codEstante);
  });
  const quitar = (e) => hacer(async () => { await api.delete(`/api/lugares/estantes/${e.codEstante}`); onElegir(undefined); avisar(`Se quitó ${e.nombre}. Las cantidades no cambiaron.`); });
  const abrirNombre = (que, texto) => { setEditando(que); setNombre(texto); setQuitando(null); setError(''); };

  if (!estantes.length && !esAdmin) return null;
  const opcion = (id, titulo, detalle) => (
    <label className={`flex-1 min-w-0 min-h-[52px] px-3 py-2 flex items-center gap-3 rounded-md border-2 cursor-pointer ${valor === id ? 'border-brand-700 dark:border-brand-300' : 'border-slate-400 dark:border-slate-500'}`}>
      <input type="radio" name="estante" checked={valor === id} onChange={() => onElegir(id)} className="w-5 h-5 shrink-0 accent-brand-700 dark:accent-brand-300" />
      <span className="min-w-0"><span className="block font-semibold">{titulo}</span><span className="block text-sm text-slate-600 dark:text-slate-400">{detalle}</span></span>
    </label>
  );
  const formulario = (
    <div className="flex gap-2">
      <input data-foco aria-label="Nombre del estante" autoFocus maxLength={40} placeholder="Ej.: Estante 1, Fondo" value={nombre} onChange={(e) => setNombre(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (nombre.trim()) guardar(); } }} className="input-base h-11 flex-1 min-w-0" />
      <Boton variante="primario" ocupado={ocupado} disabled={!nombre.trim()} onClick={guardar}>Guardar</Boton>
      <Boton onClick={() => setEditando(null)}>Cancelar</Boton>
    </div>
  );

  return (
    <fieldset>
      <legend className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">2. ¿Qué estante?</legend>
      <p className="mb-2 text-sm text-slate-600 dark:text-slate-400">
        {estantes.length ? 'Sólo hace falta otra foto de los que cambiaron. Lo que se vende se descuenta solo.' : `Si dividís ${lugar.nombre} en estantes, después sólo volvés a fotografiar los que tuvieron movimiento.`}
      </p>
      <ul className="space-y-2">
        {estantes.map((e) => (
          <li key={e.codEstante}>
            {editando === e.codEstante ? formulario : (
              <div className="flex items-center gap-1">
                {opcion(e.codEstante, e.nombre, <Estado estante={e} />)}
                {esAdmin && valor === e.codEstante && (
                  <>
                    <BotonIcono icono={Pencil} etiqueta={`Cambiar el nombre de ${e.nombre}`} onClick={() => abrirNombre(e.codEstante, e.nombre)} />
                    <BotonIcono icono={Trash2} etiqueta={`Quitar ${e.nombre}`} onClick={() => setQuitando(e.codEstante)} />
                  </>
                )}
              </div>
            )}
            {quitando === e.codEstante && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="text-sm flex-1 min-w-[10rem]">¿Quitar {e.nombre}? Las cantidades de {lugar.nombre} no cambian.</span>
                <Boton onClick={() => setQuitando(null)}>No</Boton>
                <Boton variante="peligro" ocupado={ocupado} onClick={() => quitar(e)}>Sí, quitar</Boton>
              </div>
            )}
          </li>
        ))}
        {estantes.length > 0 && <li>{opcion(null, `Todo ${lugar.nombre}`, 'Sin separar por estante')}</li>}
      </ul>
      {error && <div className="mt-2"><MensajeError>{error}</MensajeError></div>}
      {esAdmin && <div className="mt-2">{editando === 'nuevo' ? formulario : <Boton icono={Plus} onClick={() => abrirNombre('nuevo', '')}>Nuevo estante</Boton>}</div>}
    </fieldset>
  );
}
