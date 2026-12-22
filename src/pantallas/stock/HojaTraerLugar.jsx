import React, { useEffect, useRef, useState } from 'react';
import { ArrowRightLeft, Minus, Plus } from 'lucide-react';
import { api } from '../../api';
import { formatearCantidad } from '../../formato';
import { avisar, Boton, BotonIcono, Campo, Hoja, MensajeError } from '../../ui';

export default function HojaTraerLugar({
  abierta,
  onCerrar,
  item, // existencia { idProductoTipoPresentacion, producto, presentacion, lugares }
  lugarVenta,
  onTrasladado,
}) {
  const origenes = (item?.lugares || []).filter((l) => !l.vende && l.cantidad > 0);
  const [desde, setDesde] = useState('');
  const [cantidad, setCantidad] = useState('1');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const mandando = useRef(false);

  useEffect(() => {
    if (!abierta || !item) return;
    const primero = origenes[0];
    setDesde(primero ? String(primero.codLugar) : '');
    setCantidad('1');
    setError('');
  }, [abierta, item?.idProductoTipoPresentacion]); // eslint-disable-line react-hooks/exhaustive-deps

  const origenActual = origenes.find((o) => String(o.codLugar) === String(desde)) || origenes[0];

  const confirmar = async (e) => {
    e.preventDefault();
    if (!item || !origenActual || !lugarVenta || mandando.current) return;
    const cant = Number(String(cantidad).replace(',', '.'));
    if (!(cant > 0)) {
      setError('Ingresá una cantidad mayor a cero.');
      return;
    }
    mandando.current = true;
    setError('');
    setEnviando(true);
    try {
      await api.post('/api/lugares/trasladar', {
        idProductoTipoPresentacion: item.idProductoTipoPresentacion,
        desde: origenActual.codLugar,
        hacia: lugarVenta.codLugar,
        cantidad: cant,
      });
      avisar(
        `Trajiste ${formatearCantidad(cant)} de ${origenActual.nombre} a ${lugarVenta.nombre}`
      );
      await onTrasladado();
      onCerrar();
    } catch (err) {
      setError(err?.message || 'No se pudo registrar el traslado.');
    } finally {
      mandando.current = false;
      setEnviando(false);
    }
  };

  return (
    <Hoja
      abierta={abierta && Boolean(item)}
      onCerrar={onCerrar}
      titulo={`Traer a ${lugarVenta?.nombre || 'Negocio'}`}
      ancho="28rem"
      bloqueada={enviando}
      pie={
        <>
          <Boton onClick={onCerrar} disabled={enviando}>
            Cancelar
          </Boton>
          <Boton
            type="submit"
            form="form-traer-lugar"
            variante="primario"
            icono={ArrowRightLeft}
            ocupado={enviando}
            disabled={!origenActual}
          >
            Confirmar traslado
          </Boton>
        </>
      }
    >
      {item && origenActual && (
        <form id="form-traer-lugar" onSubmit={confirmar} className="space-y-4">
          <div className="rounded-lg bg-slate-100 dark:bg-slate-900 p-3">
            <p className="font-bold">{item.producto}</p>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {item.presentacion} · En {origenActual.nombre}: estimado{' '}
              <strong>{formatearCantidad(origenActual.cantidad)}</strong>
            </p>
          </div>

          {origenes.length > 1 && (
            <Campo etiqueta="Traer desde">
              <select value={desde} onChange={(e) => setDesde(e.target.value)}>
                {origenes.map((o) => (
                  <option key={o.codLugar} value={o.codLugar}>
                    {o.nombre} (estimado {formatearCantidad(o.cantidad)})
                  </option>
                ))}
              </select>
            </Campo>
          )}

          <div>
            <label htmlFor="cantidad-traslado" className="block text-sm font-semibold mb-1.5">
              ¿Cuántas traés a {lugarVenta?.nombre || 'Negocio'}?
            </label>
            <div className="flex items-center gap-2">
              <BotonIcono
                icono={Minus}
                etiqueta="Restar 1"
                onClick={() =>
                  setCantidad((c) => String(Math.max(1, (Number(c) || 1) - 1)))
                }
                className="border border-slate-300 dark:border-slate-600"
              />
              <input
                id="cantidad-traslado"
                data-foco
                type="text"
                inputMode="decimal"
                value={cantidad}
                onChange={(e) => setCantidad(e.target.value)}
                className="input-base h-11 flex-1 text-center font-mono font-bold text-lg tabular-nums"
              />
              <BotonIcono
                icono={Plus}
                etiqueta="Sumar 1"
                onClick={() =>
                  setCantidad((c) =>
                    String(Math.min(origenActual.cantidad, (Number(c) || 0) + 1))
                  )
                }
                className="border border-slate-300 dark:border-slate-600"
              />
            </div>
          </div>

          {error && <MensajeError>{error}</MensajeError>}
        </form>
      )}
    </Hoja>
  );
}
