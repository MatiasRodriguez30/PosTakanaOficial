import React, { useMemo, useState } from 'react';
import { Link2, Plus, Search } from 'lucide-react';
import { api } from '../../api';
import { buscar } from '../../buscarLocal';
import { avisar, Boton, Hoja, MensajeError, Precio } from '../../ui';
import { nombrePresentacion, ordenarPresentaciones } from './helpers';

export default function ModalCodigoDesconocido({
  codigo,
  onCerrar,
  productos,
  onCrearNuevo,
  onAsignado,
}) {
  const [mostrarExistentes, setMostrarExistentes] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const [asignando, setAsignando] = useState(null);
  const [error, setError] = useState('');

  const resultados = useMemo(() => {
    if (!mostrarExistentes) return [];
    const q = busqueda.trim();
    if (!q) return productos.slice(0, 12);
    return buscar(productos, q, { limite: 12 }).map((r) => r.producto);
  }, [mostrarExistentes, busqueda, productos]);

  const asignar = async (producto, presentacion) => {
    setError('');
    setAsignando(presentacion.id);
    try {
      await api.patch(
        `/api/productos/${producto.id}/presentaciones/${presentacion.codTipoPresentacion}`,
        { sku: codigo }
      );
      await onAsignado();
      avisar(`Código asignado a ${producto.nombre} (${nombrePresentacion(presentacion)})`);
      onCerrar();
    } catch (e) {
      setError(e.message || 'No se pudo asignar el código.');
    } finally {
      setAsignando(null);
    }
  };

  return (
    <Hoja
      abierta={Boolean(codigo)}
      onCerrar={() => {
        setMostrarExistentes(false);
        setBusqueda('');
        setError('');
        onCerrar();
      }}
      titulo="Código no encontrado"
      ancho="34rem"
      bloqueada={asignando !== null}
      pie={<Boton onClick={onCerrar}>Cancelar</Boton>}
    >
      <div className="space-y-4">
        <p className="text-sm text-slate-700 dark:text-slate-300">
          El código{' '}
          <strong className="font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-700 text-slate-900 dark:text-slate-100">
            {codigo}
          </strong>{' '}
          no está cargado en ningún producto. ¿Qué querés hacer?
        </p>

        {error && <MensajeError>{error}</MensajeError>}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <Boton
            variante="primario"
            icono={Plus}
            onClick={() => {
              const cod = codigo;
              setMostrarExistentes(false);
              setBusqueda('');
              onCrearNuevo(cod);
            }}
            className="w-full"
          >
            Crear producto con este código
          </Boton>
          <Boton
            variante="secundario"
            icono={Link2}
            onClick={() => setMostrarExistentes(true)}
            className="w-full"
          >
            Ponérselo a uno existente
          </Boton>
        </div>

        {mostrarExistentes && (
          <div className="pt-2 border-t border-slate-200 dark:border-slate-700 space-y-3">
            <div className="relative">
              <Search
                size={17}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                data-foco
                autoFocus
                aria-label="Buscar producto existente"
                placeholder="Buscá el producto para asignarle el código…"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                className="input-base h-11 pl-10"
              />
            </div>

            <ul className="max-h-64 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg">
              {resultados.map((prod) => (
                <li key={prod.id} className="p-2.5 space-y-1.5">
                  <p className="text-sm font-semibold">{prod.nombre}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {ordenarPresentaciones(prod.presentaciones).map((ptp) => (
                      <button
                        key={ptp.id}
                        type="button"
                        disabled={asignando !== null}
                        onClick={() => asignar(prod, ptp)}
                        className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:border-brand-700 dark:hover:border-brand-400 text-xs font-medium disabled:opacity-50"
                      >
                        <span>{nombrePresentacion(ptp)}</span>
                        <Precio valor={ptp.precio} className="text-xs" />
                        {ptp.sku && (
                          <span className="text-[11px] text-slate-500 font-mono">
                            (reemplaza {ptp.sku})
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </li>
              ))}
              {resultados.length === 0 && (
                <li className="p-4 text-sm text-center text-slate-500">
                  No encontramos productos con esa búsqueda.
                </li>
              )}
            </ul>
          </div>
        )}
      </div>
    </Hoja>
  );
}
