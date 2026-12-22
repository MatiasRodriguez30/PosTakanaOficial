import React, { useRef, useState } from 'react';
import { Check, MapPin, Plus, Store, Trash2 } from 'lucide-react';
import { api } from '../../api';
import { avisar, Boton, BotonIcono, Hoja, MensajeError } from '../../ui';

export default function HojaAdminLugares({ abierta, onCerrar, lugares, onActualizado }) {
  const [nuevoNombre, setNuevoNombre] = useState('');
  const [editandoId, setEditandoId] = useState(null);
  const [editNombre, setEditNombre] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const mandando = useRef(false);

  const crear = async (e) => {
    e.preventDefault();
    const nombre = nuevoNombre.trim();
    if (!nombre || mandando.current) return;
    mandando.current = true;
    setError('');
    setOcupado(true);
    try {
      await api.post('/api/lugares', { nombre, vende: false });
      setNuevoNombre('');
      avisar(`Lugar «${nombre}» creado`);
      await onActualizado();
    } catch (err) {
      setError(err?.message || 'No se pudo crear el lugar.');
    } finally {
      mandando.current = false;
      setOcupado(false);
    }
  };

  const guardarNombre = async (codLugar) => {
    const nombre = editNombre.trim();
    if (!nombre || mandando.current) return;
    mandando.current = true;
    setError('');
    setOcupado(true);
    try {
      await api.put(`/api/lugares/${codLugar}`, { nombre });
      setEditandoId(null);
      avisar('Lugar renombrado');
      await onActualizado();
    } catch (err) {
      setError(err?.message || 'No se pudo renombrar el lugar.');
    } finally {
      mandando.current = false;
      setOcupado(false);
    }
  };

  const marcarVende = async (lugar) => {
    if (mandando.current) return;
    mandando.current = true;
    setError('');
    setOcupado(true);
    try {
      await api.put(`/api/lugares/${lugar.codLugar}`, { vende: true });
      avisar(`Ahora las ventas salen de «${lugar.nombre}»`);
      await onActualizado();
    } catch (err) {
      setError(err?.message || 'No se pudo cambiar el lugar de venta.');
    } finally {
      mandando.current = false;
      setOcupado(false);
    }
  };

  const borrar = async (lugar) => {
    if (mandando.current) return;
    mandando.current = true;
    setError('');
    setOcupado(true);
    try {
      await api.delete(`/api/lugares/${lugar.codLugar}`);
      avisar(`Lugar «${lugar.nombre}» dado de baja`);
      await onActualizado();
    } catch (err) {
      setError(err?.message || 'No se pudo dar de baja el lugar.');
    } finally {
      mandando.current = false;
      setOcupado(false);
    }
  };

  return (
    <Hoja
      abierta={abierta}
      onCerrar={onCerrar}
      titulo="Administrar lugares"
      costado
      ancho="32rem"
      bloqueada={ocupado}
      pie={<Boton onClick={onCerrar}>Cerrar</Boton>}
    >
      <div className="space-y-4">
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Acá configurás dónde guardás la mercadería. Las ventas y bolsas abiertas se descuentan
          sólo del lugar marcado como <strong>desde donde se vende</strong>.
        </p>

        {error && <MensajeError>{error}</MensajeError>}

        <ul className="divide-y divide-slate-200 dark:divide-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden">
          {lugares.map((l) => (
            <li key={l.codLugar} className="p-3 bg-white dark:bg-slate-900/40 space-y-2">
              {editandoId === l.codLugar ? (
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    aria-label="Nuevo nombre del lugar"
                    value={editNombre}
                    onChange={(e) => setEditNombre(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        guardarNombre(l.codLugar);
                      } else if (e.key === 'Escape') {
                        setEditandoId(null);
                      }
                    }}
                    className="input-base h-10 flex-1"
                  />
                  <Boton
                    variante="primario"
                    icono={Check}
                    ocupado={ocupado}
                    onClick={() => guardarNombre(l.codLugar)}
                    className="!min-h-[40px] !px-3"
                  >
                    Guardar
                  </Boton>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditandoId(l.codLugar);
                        setEditNombre(l.nombre);
                      }}
                      className="font-semibold hover:underline text-left flex items-center gap-1.5"
                    >
                      <MapPin size={15} className="shrink-0 text-brand-700 dark:text-brand-300" aria-hidden="true" />
                      <span>{l.nombre}</span>
                    </button>
                    {l.vende && (
                      <p className="text-xs font-medium text-brand-700 dark:text-brand-300 mt-0.5">
                        Desde acá se vende
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    {!l.vende && (
                      <>
                        <Boton
                          variante="secundario"
                          icono={Store}
                          disabled={ocupado}
                          onClick={() => marcarVende(l)}
                          className="!min-h-[38px] !px-2.5 text-xs"
                        >
                          Vende
                        </Boton>
                        <BotonIcono
                          icono={Trash2}
                          etiqueta={`Dar de baja ${l.nombre}`}
                          disabled={ocupado}
                          onClick={() => borrar(l)}
                          className="!w-10 !h-10 hover:!text-red-700 dark:hover:!text-red-300"
                        />
                      </>
                    )}
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>

        <form onSubmit={crear} className="flex gap-2">
          <input
            type="text"
            maxLength={60}
            aria-label="Nombre del nuevo lugar"
            placeholder="Ej: Depósito, Garage…"
            value={nuevoNombre}
            onChange={(e) => setNuevoNombre(e.target.value)}
            className="input-base h-11 flex-1"
          />
          <Boton
            type="submit"
            variante="primario"
            icono={Plus}
            ocupado={ocupado}
            disabled={!nuevoNombre.trim()}
          >
            Agregar
          </Boton>
        </form>
      </div>
    </Hoja>
  );
}
