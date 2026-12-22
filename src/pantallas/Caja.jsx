import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownCircle, ArrowUpCircle, CheckCircle2, Lock, Unlock, Wallet,
} from 'lucide-react';
import { api } from '../api';
import { aNumero } from '../components/CantidadTicket';
import { AuthContext } from '../context/AuthContext';
import { formatearFechaHora, formatearPesos } from '../formato';
import {
  avisar, Boton, Campo, Cargando, Encabezado, Hoja, MensajeError, Vacio,
} from '../ui';

export const DENOMINACIONES = [20000, 10000, 2000, 1000, 500, 200, 100];

// "15.000" son quince mil. Vacío = 0; lo que no se entiende = NaN, para avisar en vez de guardar 0.
export const leerPlata = (texto) => {
  const limpio = String(texto ?? '').replace(/[$\s]/g, '');
  if (!limpio) return 0;
  const n = aNumero(limpio);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
};

export default function Caja() {
  const { user } = useContext(AuthContext);
  const esAdmin = user?.rol === 'admin';

  const [solapa, setSolapa] = useState('actual'); // 'actual' | 'historial'
  const [caja, setCaja] = useState(undefined); // undefined = no cargó, null = cerrada
  const [historial, setHistorial] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [sinConexion, setSinConexion] = useState(false);

  // Abrir caja
  const [montoInicial, setMontoInicial] = useState('0');
  const [abriendo, setAbriendo] = useState(false);

  // Movimiento (ingreso / retiro)
  const [modalMov, setModalMov] = useState(null); // null | 'ingreso' | 'retiro'
  const [movMonto, setMovMonto] = useState('');
  const [movMotivo, setMovMotivo] = useState('');
  const [errorMov, setErrorMov] = useState('');
  const [guardandoMov, setGuardandoMov] = useState(false);

  // Cierre con conteo de billetes
  const [modalCierre, setModalCierre] = useState(false);
  const [billetes, setBilletes] = useState({});
  const [monedas, setMonedas] = useState('');
  const [notaCierre, setNotaCierre] = useState('');
  const [errorCierre, setErrorCierre] = useState('');
  const [cerrando, setCerrando] = useState(false);

  const mandando = useRef(false);

  const cargarActual = useCallback(async () => {
    setCargando(true);
    setError('');
    setSinConexion(false);
    try {
      const data = await api.get('/api/caja/actual');
      setCaja(data);
    } catch (e) {
      setSinConexion(!!e.sinConexion);
      setError(e.sinConexion ? 'Sin conexión con el servidor.' : (e.message || 'No se pudo consultar la caja.'));
    } finally {
      setCargando(false);
    }
  }, []);

  const cargarHistorial = useCallback(async () => {
    if (!esAdmin) return;
    setCargando(true);
    setError('');
    setSinConexion(false);
    try {
      const data = await api.get('/api/caja/historial?limite=50');
      setHistorial(Array.isArray(data) ? data : []);
    } catch (e) {
      setSinConexion(!!e.sinConexion);
      setError(e.sinConexion ? 'Sin conexión con el servidor.' : (e.message || 'No se pudo cargar el historial de cajas.'));
    } finally {
      setCargando(false);
    }
  }, [esAdmin]);

  useEffect(() => {
    if (solapa === 'actual') cargarActual();
    else cargarHistorial();
  }, [solapa, cargarActual, cargarHistorial]);

  const abrirCaja = async (e) => {
    e.preventDefault();
    if (mandando.current) return;
    const inicial = leerPlata(montoInicial);
    if (Number.isNaN(inicial)) { avisar.error('Revisá el efectivo inicial: no es un número.'); return; }
    mandando.current = true;
    setAbriendo(true);
    setError('');
    try {
      const data = await api.post('/api/caja/abrir', { montoInicial: inicial });
      setCaja(data);
      avisar('Caja abierta');
    } catch (err) {
      setError(err.message || 'No se pudo abrir la caja');
    } finally {
      mandando.current = false;
      setAbriendo(false);
    }
  };

  const abrirModalMovimiento = (tipo) => {
    setMovMonto('');
    setMovMotivo('');
    setErrorMov('');
    setModalMov(tipo);
  };

  const guardarMovimiento = async (e) => {
    e.preventDefault();
    if (!modalMov || mandando.current) return;
    const monto = leerPlata(movMonto);
    if (!(monto > 0)) {
      setErrorMov('Ingresá un monto mayor a cero.');
      return;
    }
    if (!movMotivo.trim()) {
      setErrorMov('Escribí el motivo.');
      return;
    }
    mandando.current = true;
    setGuardandoMov(true);
    setErrorMov('');
    try {
      const data = await api.post('/api/caja/movimiento', {
        tipo: modalMov,
        monto,
        motivo: movMotivo.trim(),
      });
      setCaja(data);
      setModalMov(null);
      avisar(modalMov === 'ingreso' ? 'Ingreso anotado' : 'Retiro anotado');
    } catch (err) {
      setErrorMov(err.message || 'No se pudo guardar el movimiento');
    } finally {
      mandando.current = false;
      setGuardandoMov(false);
    }
  };

  const abrirModalCierre = () => {
    setBilletes({});
    setMonedas('');
    setNotaCierre('');
    setErrorCierre('');
    setModalCierre(true);
    // Otro equipo pudo vender desde que se abrió esta pantalla.
    api.get('/api/caja/actual').then((c) => { if (c) setCaja(c); }).catch(() => {});
  };

  const totalContado = useMemo(() => {
    const enBilletes = DENOMINACIONES.reduce((acc, denom) => {
      const cant = Math.max(0, Math.floor(Number(billetes[denom]) || 0));
      return acc + cant * denom;
    }, 0);
    return Math.round((enBilletes + leerPlata(monedas)) * 100) / 100;
  }, [billetes, monedas]);

  const diferenciaCierre = useMemo(() => {
    if (!caja) return 0;
    return Math.round((totalContado - Number(caja.efectivoEsperado || 0)) * 100) / 100;
  }, [caja, totalContado]);

  const confirmarCierre = async (e) => {
    e.preventDefault();
    if (!caja || mandando.current) return;
    if (Number.isNaN(totalContado)) { setErrorCierre('Revisá “Monedas / otros”: no es un número.'); return; }
    mandando.current = true;
    setCerrando(true);
    setErrorCierre('');
    try {
      const cerrada = await api.post('/api/caja/cerrar', {
        codCaja: caja.codCaja,
        efectivoContado: totalContado,
        nota: notaCierre.trim() || null,
      });
      setModalCierre(false);
      setCaja(null);
      setMontoInicial('0');
      const dif = Number(cerrada?.diferencia || 0);
      avisar(dif === 0 ? 'Caja cerrada: cuadró justo' : `Caja cerrada: ${dif > 0 ? 'sobraron' : 'faltaron'} ${formatearPesos(Math.abs(dif))}`);
    } catch (err) {
      setErrorCierre(err.message || 'No se pudo cerrar la caja');
    } finally {
      mandando.current = false;
      setCerrando(false);
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      <Encabezado
        titulo="Caja"
        detalle={
          solapa === 'actual'
            ? caja === undefined ? '' : caja ? `Abierta por ${caja.abrio || '—'} · ${formatearFechaHora(caja.fechaApertura)}` : 'Cerrada'
            : `${historial.length} ${historial.length === 1 ? 'turno cerrado' : 'turnos cerrados'}`
        }
      >
        {esAdmin && (
          <div role="tablist" aria-label="Vistas de caja" className="flex rounded-md border border-slate-400 dark:border-slate-500 overflow-hidden">
            {[['actual', 'Turno actual'], ['historial', 'Historial']].map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={solapa === id}
                onClick={() => setSolapa(id)}
                className={`min-h-[40px] px-3.5 text-sm font-medium ${
                  solapa === id ? 'bg-brand-700 text-white' : 'hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </Encabezado>

      <div className="flex-1 min-h-0 overflow-y-auto p-4 md:p-6">
        {cargando ? (
          <Cargando texto="Consultando caja…" />
        ) : error ? (
          <MensajeError onReintentar={solapa === 'actual' ? cargarActual : cargarHistorial}>
            {sinConexion ? 'Sin conexión. Revisá la red y reintentá.' : error}
          </MensajeError>
        ) : solapa === 'historial' ? (
          historial.length === 0 ? (
            <Vacio icono={Wallet} titulo="Todavía no hay cajas cerradas" accion={<Boton onClick={() => setSolapa('actual')}>Ir al turno actual</Boton>} />
          ) : (
            <div className="max-w-4xl surface-card divide-y divide-slate-200 dark:divide-slate-700 overflow-hidden">
              {historial.map((c) => {
                const diff = Number(c.diferencia || 0);
                return (
                  <div key={c.codCaja} className="p-4 space-y-2">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div>
                        <span className="font-mono text-xs font-semibold text-slate-600 dark:text-slate-400 mr-2">#{c.codCaja}</span>
                        <span className="font-semibold">{formatearFechaHora(c.fechaApertura)}</span>
                        <span className="text-slate-500 dark:text-slate-400"> → {formatearFechaHora(c.fechaCierre)}</span>
                      </div>
                      <span
                        className={`text-sm font-bold tabular-nums ${
                          diff === 0
                            ? 'text-brand-700 dark:text-brand-300'
                            : diff < 0
                              ? 'text-red-700 dark:text-red-300'
                              : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {diff === 0 ? 'Cuadrada' : diff > 0 ? `Sobró ${formatearPesos(diff)}` : `Faltó ${formatearPesos(Math.abs(diff))}`}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-600 dark:text-slate-400 tabular-nums">
                      <span>Abrió: <strong className="text-slate-800 dark:text-slate-200">{c.abrio || '—'}</strong></span>
                      <span>Cerró: <strong className="text-slate-800 dark:text-slate-200">{c.cerro || '—'}</strong></span>
                      <span>Ventas: <strong className="text-slate-800 dark:text-slate-200">{formatearPesos(c.totalVentas)}</strong></span>
                      <span>Esperado: <strong className="text-slate-800 dark:text-slate-200">{formatearPesos(c.efectivoEsperado)}</strong></span>
                      <span>Contado: <strong className="text-slate-800 dark:text-slate-200">{formatearPesos(c.efectivoContado)}</strong></span>
                    </div>
                    {Number(c.llegoDespues || 0) !== 0 && (
                      <p className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                        Llegaron ventas sin conexión después del cierre: {formatearPesos(c.llegoDespues)}
                      </p>
                    )}
                    {c.nota && <p className="text-sm text-slate-700 dark:text-slate-300">Nota: {c.nota}</p>}
                  </div>
                );
              })}
            </div>
          )
        ) : !caja ? (
          /* Caja cerrada -> formulario para abrir */
          <div className="max-w-md mx-auto surface-card p-5 space-y-4">
            <div className="space-y-1">
              <h2 className="text-lg font-bold">La caja está cerrada</h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Contá el cambio con el que arrancás el turno para abrirla.
              </p>
            </div>
            <form onSubmit={abrirCaja} className="space-y-4">
              <Campo etiqueta="Efectivo inicial ($)">
                <input
                  data-foco
                  inputMode="decimal"
                  value={montoInicial}
                  onChange={(e) => setMontoInicial(e.target.value)}
                  placeholder="0"
                />
              </Campo>
              <Boton type="submit" variante="primario" icono={Unlock} ocupado={abriendo} className="w-full !min-h-[48px]">
                Abrir caja
              </Boton>
            </form>
          </div>
        ) : (
          /* Caja abierta */
          <div className="max-w-4xl space-y-5">
            {/* Franja principal de efectivo esperado */}
            <div className="surface-card p-4 md:p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                  Efectivo esperado en caja
                </p>
                <p className="font-precio text-4xl font-bold tabular-nums mt-0.5">
                  {formatearPesos(caja.efectivoEsperado)}
                </p>
                <p className="text-sm text-slate-600 dark:text-slate-400 tabular-nums mt-1">
                  Inicial {formatearPesos(caja.montoInicial)} + Efectivo {formatearPesos(caja.ventasEfectivo)}
                  {caja.ingresos > 0 ? ` + Ingresos ${formatearPesos(caja.ingresos)}` : ''}
                  {caja.retiros > 0 ? ` − Retiros ${formatearPesos(caja.retiros)}` : ''}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Boton icono={ArrowDownCircle} onClick={() => abrirModalMovimiento('ingreso')}>Ingreso</Boton>
                <Boton icono={ArrowUpCircle} onClick={() => abrirModalMovimiento('retiro')}>Retiro</Boton>
                <Boton variante="primario" icono={Lock} onClick={abrirModalCierre}>Cerrar caja</Boton>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Ventas por medio */}
              <div className="surface-card overflow-hidden">
                <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-700 flex items-baseline justify-between">
                  <h2 className="text-sm font-bold uppercase tracking-wide text-slate-600 dark:text-slate-400">Ventas por medio</h2>
                  <span className="text-sm font-bold tabular-nums">{formatearPesos(caja.totalVentas)}</span>
                </div>
                {caja.medios?.length ? (
                  <ul className="divide-y divide-slate-200 dark:divide-slate-700">
                    {caja.medios.map((m) => (
                      <li key={m.medio} className="px-4 py-2.5 flex items-center justify-between gap-3 text-sm tabular-nums">
                        <div>
                          <span className="font-semibold">{m.medio}</span>
                          <span className="text-slate-600 dark:text-slate-400 ml-2">({m.ventas})</span>
                        </div>
                        <span className="font-bold">{formatearPesos(m.total)}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="p-4 text-sm text-slate-600 dark:text-slate-400">Todavía no hubo ventas en este turno.</p>
                )}
              </div>

              {/* Retiros e ingresos */}
              <div className="surface-card overflow-hidden">
                <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-700 flex items-baseline justify-between">
                  <h2 className="text-sm font-bold uppercase tracking-wide text-slate-600 dark:text-slate-400">Retiros e ingresos</h2>
                  <span className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                    {caja.movimientos?.length || 0} movimientos
                  </span>
                </div>
                {caja.movimientos?.length ? (
                  <ul className="divide-y divide-slate-200 dark:divide-slate-700">
                    {caja.movimientos.map((m, idx) => (
                      <li key={`${m.fecha}-${idx}`} className="px-4 py-2.5 flex items-center justify-between gap-3 text-sm">
                        <div className="min-w-0">
                          <p className="font-medium truncate">{m.motivo}</p>
                          <p className="text-xs text-slate-600 dark:text-slate-400">
                            {formatearFechaHora(m.fecha)}{m.usuario ? ` · ${m.usuario}` : ''}
                          </p>
                        </div>
                        <span
                          className={`font-bold tabular-nums shrink-0 ${
                            m.monto < 0 ? 'text-red-700 dark:text-red-300' : 'text-brand-700 dark:text-brand-300'
                          }`}
                        >
                          {m.monto > 0 ? `+${formatearPesos(m.monto)}` : formatearPesos(m.monto)}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="p-4 text-sm text-slate-600 dark:text-slate-400">Sin retiros ni ingresos en este turno.</p>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Modal Ingreso / Retiro */}
      <Hoja
        abierta={!!modalMov}
        onCerrar={() => setModalMov(null)}
        titulo={modalMov === 'ingreso' ? 'Anotar ingreso de efectivo' : 'Anotar retiro de efectivo'}
        bloqueada={guardandoMov}
        pie={
          <>
            <Boton onClick={() => setModalMov(null)} disabled={guardandoMov}>Cancelar</Boton>
            <Boton type="submit" form="form-mov-caja" variante="primario" ocupado={guardandoMov}>Guardar</Boton>
          </>
        }
      >
        <form id="form-mov-caja" onSubmit={guardarMovimiento} className="space-y-4">
          <Campo etiqueta="Monto ($)">
            <input
              data-foco
              inputMode="decimal"
              required
              placeholder="Ej: 5000"
              value={movMonto}
              onChange={(e) => setMovMonto(e.target.value)}
            />
          </Campo>
          <Campo etiqueta="Motivo">
            <input
              required
              maxLength={200}
              placeholder={modalMov === 'ingreso' ? 'Ej: cambio para el cajón' : 'Ej: pago de flete / hielo'}
              value={movMotivo}
              onChange={(e) => setMovMotivo(e.target.value)}
            />
          </Campo>
          {errorMov && <MensajeError>{errorMov}</MensajeError>}
        </form>
      </Hoja>

      {/* Modal Cierre contando billetes */}
      <Hoja
        abierta={modalCierre}
        onCerrar={() => setModalCierre(false)}
        titulo="Cerrar caja"
        ancho="36rem"
        bloqueada={cerrando}
        pie={
          <div className="w-full space-y-3">
            {/* Resumen siempre visible antes de confirmar: contado, esperado, sobra/falta */}
            <div aria-live="polite" className="rounded-md bg-slate-100 dark:bg-slate-900 px-3.5 py-2.5 space-y-1 tabular-nums text-sm">
              <div className="flex justify-between">
                <span className="text-slate-600 dark:text-slate-400">Contado / Esperado</span>
                <span>
                  <strong className="text-base">{formatearPesos(totalContado || 0)}</strong>
                  <span className="text-slate-500 dark:text-slate-400"> / {formatearPesos(caja?.efectivoEsperado || 0)}</span>
                </span>
              </div>
              <div className="flex items-center justify-between pt-1 border-t border-slate-300 dark:border-slate-700 font-bold">
                <span>Resultado</span>
                {Number.isNaN(diferenciaCierre) ? <span>Revisá los montos</span> : diferenciaCierre === 0 ? (
                  <span className="inline-flex items-center gap-1.5 text-brand-700 dark:text-brand-300">
                    <CheckCircle2 size={17} aria-hidden="true" /> Caja cuadrada
                  </span>
                ) : diferenciaCierre > 0 ? (
                  <span className="text-brand-700 dark:text-brand-300">
                    Sobra {formatearPesos(diferenciaCierre)}
                  </span>
                ) : (
                  <span className="text-red-700 dark:text-red-300">
                    Falta {formatearPesos(Math.abs(diferenciaCierre))}
                  </span>
                )}
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Boton onClick={() => setModalCierre(false)} disabled={cerrando}>Cancelar</Boton>
              <Boton type="submit" form="form-cierre-caja" variante="primario" ocupado={cerrando}>
                Confirmar cierre
              </Boton>
            </div>
          </div>
        }
      >
        <form id="form-cierre-caja" onSubmit={confirmarCierre} className="space-y-3">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Ingresá cuántos billetes hay de cada valor. El total y la diferencia se calculan al instante.
          </p>

          <div className="divide-y divide-slate-200 dark:divide-slate-700 border-y border-slate-200 dark:border-slate-700">
            {DENOMINACIONES.map((denom, idx) => {
              const cant = Math.max(0, Math.floor(Number(billetes[denom]) || 0));
              return (
                <div key={denom} className="py-1.5 flex items-center justify-between gap-3">
                  <label htmlFor={`billete-${denom}`} className="font-mono font-semibold text-sm w-24">
                    ${denom.toLocaleString('es-AR')}
                  </label>
                  <input
                    id={`billete-${denom}`}
                    data-foco={idx === 0 ? '' : undefined}
                    type="number"
                    min="0"
                    step="1"
                    inputMode="numeric"
                    aria-label={`Cantidad de billetes de ${denom} pesos`}
                    value={billetes[denom] ?? ''}
                    onChange={(e) => setBilletes((prev) => ({ ...prev, [denom]: e.target.value }))}
                    placeholder="0"
                    className="input-base h-9 !w-24 text-right tabular-nums"
                  />
                  <span className="text-sm tabular-nums text-right w-28 text-slate-700 dark:text-slate-300">
                    {formatearPesos(cant * denom)}
                  </span>
                </div>
              );
            })}
            <div className="py-1.5 flex items-center justify-between gap-3">
              <label htmlFor="monedas-cierre" className="text-sm font-medium w-24">Monedas / otros</label>
              <input
                id="monedas-cierre"
                inputMode="decimal"
                placeholder="0"
                value={monedas}
                onChange={(e) => setMonedas(e.target.value)}
                className="input-base h-9 !w-24 text-right tabular-nums"
              />
              <span className="text-sm tabular-nums text-right w-28 text-slate-700 dark:text-slate-300">
                {formatearPesos(leerPlata(monedas) || 0)}
              </span>
            </div>
          </div>

          <Campo etiqueta="Nota de cierre (opcional)">
            <input
              maxLength={300}
              value={notaCierre}
              onChange={(e) => setNotaCierre(e.target.value)}
              placeholder="Ej: billete roto, vuelto pendiente…"
            />
          </Campo>

          {errorCierre && <MensajeError>{errorCierre}</MensajeError>}
        </form>
      </Hoja>
    </div>
  );
}
