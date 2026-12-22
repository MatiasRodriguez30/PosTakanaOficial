import React, { Suspense, lazy, useState } from 'react';
import { useModulos } from '../context/ModulosContext';
import { avisar, Cargando, Encabezado, Interruptor } from '../ui';

const IA = lazy(() => import('./ajustes/IA'));
const Comprobante = lazy(() => import('./ajustes/Comprobante'));
const Catalogos = lazy(() => import('../components/Catalogos'));

function Modulos() {
  const { modulos, cambiar } = useModulos();
  const [cambiando, setCambiando] = useState(null);
  const nombreDe = (clave) => modulos.find((m) => m.clave === clave)?.nombre || clave;

  const alternar = async (m, activo) => {
    setCambiando(m.clave);
    try {
      await cambiar(m.clave, activo);
      avisar(`${m.nombre}: ${activo ? 'activado' : 'desactivado'}`);
    } catch (e) {
      avisar.error(e.message);
    } finally {
      setCambiando(null);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 md:p-6">
      <p className="max-w-2xl text-slate-600 dark:text-slate-400 mb-4">Prendé sólo lo que uses. Apagar un módulo lo esconde de la app, pero no borra nada de lo que cargaste.</p>
      <ul className="max-w-2xl surface-card divide-y divide-slate-200 dark:divide-slate-700">
        {modulos.map((m) => (
          <li key={m.clave} className="flex items-center gap-4 px-4 py-3">
            <div className="flex-1 min-w-0">
              <h2 className="font-semibold">{m.nombre}</h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">{m.descripcion}</p>
              {m.requiere.length > 0 && <p className="text-sm text-slate-600 dark:text-slate-400">Usa también: {m.requiere.map(nombreDe).join(' y ')}.</p>}
            </div>
            <Interruptor activo={m.activo} ocupado={cambiando !== null} etiqueta={m.nombre} onCambiar={(v) => alternar(m, v)} />
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function Ajustes() {
  const [solapa, setSolapa] = useState('modulos');
  return (
    <div className="flex flex-col h-full min-h-0">
      <Encabezado titulo="Ajustes">
        <div role="tablist" aria-label="Ajustes" className="flex max-w-[calc(100vw-2rem)] rounded-md border border-slate-400 dark:border-slate-500 overflow-x-auto">
          {[['modulos', 'Módulos'], ['comprobante', 'Comprobante'], ['listas', 'Categorías y pagos'], ['ia', 'IA']].map(([id, nombre]) => (
            <button key={id} type="button" role="tab" aria-selected={solapa === id} onClick={() => setSolapa(id)}
              className={`min-h-[44px] shrink-0 px-3 sm:px-4 font-medium ${solapa === id ? 'bg-brand-700 text-white' : 'hover:bg-slate-100 dark:hover:bg-slate-700'}`}>{nombre}</button>
          ))}
        </div>
      </Encabezado>
      {solapa === 'modulos' ? <Modulos /> : <div className="flex-1 min-h-0 flex flex-col"><Suspense fallback={<Cargando />}>{solapa === 'comprobante' ? <Comprobante /> : solapa === 'ia' ? <IA /> : <Catalogos />}</Suspense></div>}
    </div>
  );
}
