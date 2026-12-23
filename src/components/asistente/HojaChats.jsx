import React, { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { abrirCharla, borrarDeLista, listar } from '../../charla';
import { formatearVisto } from '../../pantallas/stock/helpersLugares';
import { Boton, BotonIcono, Cargando, Hoja } from '../../ui';

/** Los chats anteriores de este equipo: se tocan para volver a abrirlos. */
export default function HojaChats({ abierta, onCerrar, actual }) {
  const [chats, setChats] = useState(null);
  const [aBorrar, setABorrar] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!abierta) return;
    setChats(null); setABorrar(null); setError('');
    listar().then(setChats).catch(() => { setChats([]); setError('No se pudieron leer los chats guardados en este equipo.'); });
  }, [abierta]);

  const abrir = async (id) => {
    if (await abrirCharla(id)) onCerrar();
    else setError('No se pudo abrir ese chat.');
  };
  const borrar = async (id) => {
    try { await borrarDeLista(id); setChats((l) => l.filter((c) => c.id !== id)); setABorrar(null); } catch { setError('No se pudo borrar ese chat.'); }
  };

  return (
    <Hoja abierta={abierta} onCerrar={onCerrar} titulo="Chats anteriores">
      {error && <p role="alert" className="mb-3 font-semibold text-red-700 dark:text-red-300">{error}</p>}
      {!chats && <Cargando />}
      {chats?.length === 0 && !error && <p className="py-4 text-slate-600 dark:text-slate-400">Todavía no hay chats guardados en este equipo. Los que empieces van a aparecer acá.</p>}
      {chats?.length > 0 && (
        <>
          <ul aria-label="Chats guardados" className="-mx-2 divide-y divide-slate-200 dark:divide-slate-700">
            {chats.map((c) => (
              <li key={c.id} className="flex items-center gap-1 py-1">
                {aBorrar === c.id ? (
                  <div className="flex-1 flex flex-wrap items-center gap-2 px-2 py-1.5">
                    <p className="flex-1 min-w-[10rem]">¿Borrar este chat? No se puede recuperar.</p>
                    <Boton autoFocus onClick={() => setABorrar(null)}>No</Boton>
                    <Boton variante="peligro" onClick={() => borrar(c.id)}>Borrar</Boton>
                  </div>
                ) : (
                  <>
                    <button type="button" onClick={() => abrir(c.id)} aria-current={c.id === actual ? 'true' : undefined} className="flex-1 min-w-0 min-h-[44px] px-2 py-1.5 rounded-md text-left hover:bg-slate-100 dark:hover:bg-slate-700">
                      <span className="block truncate font-semibold">{c.titulo}</span>
                      <span className="block text-sm text-slate-600 dark:text-slate-400">
                        {[c.id === actual && 'Abierto ahora', formatearVisto(new Date(c.fecha).toISOString()), c.enMarcha && 'esperando respuesta', c.pendientes > 0 && `${c.pendientes} sin confirmar`].filter(Boolean).join(' · ')}
                      </span>
                    </button>
                    <BotonIcono icono={Trash2} etiqueta={`Borrar ${c.titulo}`} onClick={() => setABorrar(c.id)} />
                  </>
                )}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">Se guardan en este equipo, los últimos 40. Sólo los ves vos.</p>
        </>
      )}
    </Hoja>
  );
}
