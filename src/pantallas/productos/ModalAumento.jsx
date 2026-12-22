import React, { useEffect, useState } from 'react';
import { ArrowRight, Percent } from 'lucide-react';
import { api } from '../../api';
import { formatearPesos } from '../../formato';
import { avisar, Boton, Campo, Hoja, MensajeError, Precio } from '../../ui';
import { parsearNumeroEntrada } from './helpers';

const REDONDEOS = [
  { valor: 0, texto: 'Sin redondeo' },
  { valor: 10, texto: 'A $10' },
  { valor: 50, texto: 'A $50' },
  { valor: 100, texto: 'A $100' },
];

export default function ModalAumento({
  abierta,
  onCerrar,
  productosFiltrados,
  seleccionados,
  totalProductos,
  onAplicado,
}) {
  const cantSel = seleccionados.size;
  const cantFilt = productosFiltrados.length;

  const [alcance, setAlcance] = useState(cantSel > 0 ? 'seleccionados' : 'filtrados');
  const [porcentajeTxt, setPorcentajeTxt] = useState('10');
  const [redondeo, setRedondeo] = useState(50);
  const [vistaPrevia, setVistaPrevia] = useState(null); // { cambios, clave }
  const [cargando, setCargando] = useState(false);
  const [aplicando, setAplicando] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!abierta) return;
    setAlcance(seleccionados.size > 0 ? 'seleccionados' : 'filtrados');
    setPorcentajeTxt('10');
    setRedondeo(50);
    setVistaPrevia(null);
    setError('');
  }, [abierta, seleccionados.size]);

  const claveActual = `${alcance}|${porcentajeTxt.trim()}|${redondeo}`;
  const previaVigente = vistaPrevia && vistaPrevia.clave === claveActual;

  const armarCuerpo = (aplicar) => {
    const porcentaje = parsearNumeroEntrada(porcentajeTxt);
    if (porcentaje === null || !Number.isFinite(porcentaje) || porcentaje === 0) {
      throw new Error('Ingresá un porcentaje distinto de 0 (puede ser negativo para bajar precios).');
    }
    const cuerpo = { porcentaje, redondeo, aplicar };
    if (alcance === 'seleccionados') {
      cuerpo.productos = [...seleccionados];
    } else if (alcance === 'filtrados' && cantFilt < totalProductos) {
      cuerpo.productos = productosFiltrados.map((p) => p.id);
    }
    return cuerpo;
  };

  const previsualizar = async () => {
    setError('');
    let cuerpo;
    try {
      cuerpo = armarCuerpo(false);
    } catch (e) {
      setError(e.message);
      return;
    }

    setCargando(true);
    try {
      const resp = await api.post('/api/precios/aumento', cuerpo);
      setVistaPrevia({ cambios: resp?.cambios || [], clave: claveActual });
    } catch (e) {
      setError(e.message || 'No se pudo calcular la vista previa.');
    } finally {
      setCargando(false);
    }
  };

  const aplicar = async () => {
    if (!previaVigente) return;
    setError('');
    setAplicando(true);
    try {
      const resp = await api.post('/api/precios/aumento', armarCuerpo(true));
      const n = resp?.cambios?.length ?? vistaPrevia.cambios.length;
      await onAplicado();
      avisar(n === 1 ? 'Se actualizó 1 precio' : `Se actualizaron ${n} precios`);
      onCerrar();
    } catch (e) {
      setError(e.message || 'No se pudo aplicar el aumento.');
    } finally {
      setAplicando(false);
    }
  };

  return (
    <Hoja
      abierta={abierta}
      onCerrar={onCerrar}
      titulo="Aumento masivo de precios"
      ancho="42rem"
      bloqueada={aplicando}
      pie={
        <>
          <Boton onClick={onCerrar} disabled={aplicando}>
            Cancelar
          </Boton>
          <Boton
            variante={previaVigente ? 'secundario' : 'primario'}
            icono={Percent}
            ocupado={cargando}
            disabled={aplicando}
            onClick={previsualizar}
          >
            Ver cómo queda
          </Boton>
          {previaVigente && vistaPrevia.cambios.length > 0 && (
            <Boton variante="primario" ocupado={aplicando} onClick={aplicar}>
              Aplicar a {vistaPrevia.cambios.length}{' '}
              {vistaPrevia.cambios.length === 1 ? 'precio' : 'precios'}
            </Boton>
          )}
        </>
      }
    >
      <div className="space-y-4">
        {error && <MensajeError>{error}</MensajeError>}

        {/* Alcance */}
        <div>
          <span className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
            Aplicar sobre
          </span>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Alcance del aumento">
            {cantSel > 0 && (
              <button
                type="button"
                role="radio"
                aria-checked={alcance === 'seleccionados'}
                onClick={() => setAlcance('seleccionados')}
                className={`min-h-[40px] px-3.5 rounded-md border text-sm font-medium ${
                  alcance === 'seleccionados'
                    ? 'bg-brand-700 border-brand-700 text-white'
                    : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600'
                }`}
              >
                Seleccionados ({cantSel})
              </button>
            )}
            <button
              type="button"
              role="radio"
              aria-checked={alcance === 'filtrados'}
              onClick={() => setAlcance('filtrados')}
              className={`min-h-[40px] px-3.5 rounded-md border text-sm font-medium ${
                alcance === 'filtrados'
                  ? 'bg-brand-700 border-brand-700 text-white'
                  : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600'
              }`}
            >
              {cantFilt < totalProductos
                ? `Filtrados actuales (${cantFilt})`
                : `Todos los productos (${totalProductos})`}
            </button>
            {cantFilt < totalProductos && (
              <button
                type="button"
                role="radio"
                aria-checked={alcance === 'todos'}
                onClick={() => setAlcance('todos')}
                className={`min-h-[40px] px-3.5 rounded-md border text-sm font-medium ${
                  alcance === 'todos'
                    ? 'bg-brand-700 border-brand-700 text-white'
                    : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600'
                }`}
              >
                Todos ({totalProductos})
              </button>
            )}
          </div>
        </div>

        {/* Porcentaje + Redondeo */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Campo
            etiqueta="Porcentaje (%)"
            ayuda="Usá número negativo para bajar precios (ej: -10)."
          >
            <input
              type="text"
              data-foco
              inputMode="decimal"
              value={porcentajeTxt}
              onChange={(e) => setPorcentajeTxt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  previsualizar();
                }
              }}
              placeholder="10"
              className="text-right tabular-nums font-semibold"
            />
          </Campo>

          <div>
            <span className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1">
              Redondeo
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {REDONDEOS.map((r) => (
                <button
                  key={r.valor}
                  type="button"
                  aria-pressed={redondeo === r.valor}
                  onClick={() => setRedondeo(r.valor)}
                  className={`min-h-[44px] px-2.5 rounded-md border text-sm font-medium ${
                    redondeo === r.valor
                      ? 'bg-brand-700 border-brand-700 text-white'
                      : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  {r.texto}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Vista previa obligatoria */}
        {previaVigente && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
            <div className="px-3.5 py-2 bg-slate-100 dark:bg-slate-700/60 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between text-sm font-semibold">
              <span>
                Vista previa ({vistaPrevia.cambios.length}{' '}
                {vistaPrevia.cambios.length === 1 ? 'cambio' : 'cambios'})
              </span>
              <span className="text-xs font-normal text-slate-600 dark:text-slate-300">
                Todavía no se guardó nada
              </span>
            </div>
            {vistaPrevia.cambios.length === 0 ? (
              <p className="p-4 text-sm text-slate-600 dark:text-slate-400">
                Ningún precio cambiaría con estos valores.
              </p>
            ) : (
              <div className="max-h-72 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-700">
                {vistaPrevia.cambios.map((c) => (
                  <div
                    key={c.idProductoTipoPresentacion}
                    className="flex items-center justify-between gap-3 px-3.5 py-2 text-sm"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-medium truncate">{c.producto}</p>
                      <p className="text-xs text-slate-600 dark:text-slate-400">{c.presentacion}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 tabular-nums">
                      <span className="text-slate-500 dark:text-slate-400 line-through">
                        {formatearPesos(c.antes)}
                      </span>
                      <ArrowRight size={14} className="text-slate-400" aria-hidden="true" />
                      <Precio valor={c.despues} className="text-base" />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Hoja>
  );
}
