import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  Ban, ChevronDown, ChevronUp, MessageCircle, Printer, ReceiptText, Search, WifiOff, X,
} from 'lucide-react';
import { api } from '../api';
import { AuthContext } from '../context/AuthContext';
import { useModulos } from '../context/ModulosContext';
import {
  claveDiaArgentina, compartirWhatsApp, esHoyArgentina, formatearCantidad,
  formatearFechaHora, formatearPesos, imprimirTicket, parsearFechaUTC,
} from '../formato';
import {
  avisar, Boton, BotonIcono, Campo, Cargando, Encabezado, Hoja, MensajeError, Vacio,
} from '../ui';

const FORMATO_DIA_LARGO = new Intl.DateTimeFormat('es-AR', {
  timeZone: 'America/Argentina/Buenos_Aires',
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});

const FORMATO_HORA = new Intl.DateTimeFormat('es-AR', {
  timeZone: 'America/Argentina/Buenos_Aires',
  hour: '2-digit',
  minute: '2-digit',
});

function sumarDiasFecha(ymd, delta) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return dt.toISOString().slice(0, 10);
}

function rangoUTCDesdeFechasAR(desdeYmd, hastaYmd) {
  // 00:00 AR (UTC-3) = 03:00 UTC del mismo día; fin exclusivo = día siguiente 03:00 UTC
  const desde = desdeYmd ? `${desdeYmd}T03:00:00` : '';
  const hasta = hastaYmd ? `${sumarDiasFecha(hastaYmd, 1)}T03:00:00` : '';
  return { desde, hasta };
}

function tituloDia(ymd) {
  const hoy = claveDiaArgentina(new Date());
  const ayer = sumarDiasFecha(hoy, -1);
  if (ymd === hoy) return 'Hoy';
  if (ymd === ayer) return 'Ayer';
  const dt = new Date(`${ymd}T15:00:00Z`);
  const txt = FORMATO_DIA_LARGO.format(dt);
  return txt.charAt(0).toUpperCase() + txt.slice(1);
}

function horaVenta(iso) {
  const f = parsearFechaUTC(iso);
  return f ? FORMATO_HORA.format(f) : '—';
}

const TOPE = 5000;

export default function Ventas() {
  const { user } = useContext(AuthContext);
  // El servidor le manda al vendedor sólo sus ventas: el total no es el del local.
  const esAdmin = user?.rol === 'admin';
  const { activo } = useModulos();

  const hoy = claveDiaArgentina(new Date());
  const [periodo, setPeriodo] = useState('hoy'); // 'hoy' | 'ayer' | '7dias' | 'mes' | 'fechas'
  const [desdeFecha, setDesdeFecha] = useState(sumarDiasFecha(hoy, -6));
  const [hastaFecha, setHastaFecha] = useState(hoy);
  const [busqueda, setBusqueda] = useState('');
  const [medioFiltro, setMedioFiltro] = useState('');

  const [registros, setRegistros] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [sinConexion, setSinConexion] = useState(false);

  const [abierta, setAbierta] = useState(null);
  const [detalles, setDetalles] = useState({});
  const [cargandoDet, setCargandoDet] = useState(false);

  const [aAnular, setAAnular] = useState(null);
  const [motivo, setMotivo] = useState('');
  const [errorAnular, setErrorAnular] = useState('');
  const [anulando, setAnulando] = useState(false);
  const [ultimoAviso, setUltimoAviso] = useState('');
  const mandando = useRef(false);

  const rangoActual = useMemo(() => {
    const h = claveDiaArgentina(new Date());
    if (periodo === 'hoy') return { desdeYmd: h, hastaYmd: h };
    if (periodo === 'ayer') {
      const a = sumarDiasFecha(h, -1);
      return { desdeYmd: a, hastaYmd: a };
    }
    if (periodo === '7dias') return { desdeYmd: sumarDiasFecha(h, -6), hastaYmd: h };
    if (periodo === 'mes') return { desdeYmd: `${h.slice(0, 7)}-01`, hastaYmd: h };
    return { desdeYmd: desdeFecha, hastaYmd: hastaFecha };
  }, [periodo, desdeFecha, hastaFecha]);

  const pedido = useRef(0);
  const cargar = useCallback(async () => {
    const este = ++pedido.current;
    setCargando(true);
    setError('');
    setSinConexion(false);
    try {
      const { desde, hasta } = rangoUTCDesdeFechasAR(rangoActual.desdeYmd, rangoActual.hastaYmd);
      const params = new URLSearchParams({ limite: String(TOPE) });
      if (desde) params.set('desde', desde);
      if (hasta) params.set('hasta', hasta);
      const lista = await api.get(`/api/registros?${params.toString()}`);
      if (este !== pedido.current) return;
      setRegistros(Array.isArray(lista) ? lista : []);
    } catch (e) {
      if (este !== pedido.current) return;
      setSinConexion(!!e.sinConexion);
      setError(e.sinConexion ? 'Sin conexión con el servidor. Revisá la red y reintentá.' : (e.message || 'No se pudieron cargar las ventas.'));
    } finally {
      if (este === pedido.current) setCargando(false);
    }
  }, [rangoActual.desdeYmd, rangoActual.hastaYmd]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const traerDetalle = async (nro) => {
    if (detalles[nro]) return detalles[nro];
    setCargandoDet(true);
    try {
      const data = await api.get(`/api/registros/${nro}`);
      setDetalles((prev) => ({ ...prev, [nro]: data }));
      return data;
    } catch (e) {
      avisar.error(e.message || 'No se pudo cargar el detalle');
      return null;
    } finally {
      setCargandoDet(false);
    }
  };

  const alternar = (nro) => {
    if (abierta === nro) {
      setAbierta(null);
    } else {
      setAbierta(nro);
      traerDetalle(nro);
    }
  };

  const armarTicket = (reg, det) => {
    const items = (det?.detalles || []).map((d) => ({
      nombre: d.nombreProducto || d.producto_presentacion?.producto?.nombre || 'Producto',
      presentacion: d.nombrePresentacion || d.producto_presentacion?.tipo_presentacion?.nombreTipoPresentacion || '',
      cantidad: d.cantidadRegistroPedido,
      precioUnitario: d.precioUnitarioPedidoProducto,
      subtotal: d.subTotalPedidoProducto,
    }));
    const descuento = Number(reg.descuento || 0);
    return {
      nroRegistro: reg.nroRegistro,
      anulada: !!reg.fechaAnulacion,
      fechaRegistro: reg.fechaRegistro,
      vendedor: reg.usuario?.username || '',
      cliente: reg.cliente?.nombre || '',
      medioPago: reg.medio_pago?.nombreMedioPago || '',
      descuento,
      subtotal: Math.round((Number(reg.montoTotalRegistro || 0) + descuento) * 100) / 100,
      total: reg.montoTotalRegistro,
      items,
    };
  };

  const reimprimir = async (reg) => {
    const det = await traerDetalle(reg.nroRegistro);
    if (det) imprimirTicket(armarTicket(reg, det));
  };

  const enviarWhatsApp = async (reg) => {
    const det = await traerDetalle(reg.nroRegistro);
    if (det) compartirWhatsApp(armarTicket(reg, det));
  };

  const puedeAnular = (reg) => {
    if (reg.fechaAnulacion || !activo('anulaciones')) return false;
    if (esAdmin) return true;
    return reg.usuario?.username === user?.username && esHoyArgentina(reg.fechaRegistro);
  };

  const confirmarAnular = async (e) => {
    e.preventDefault();
    if (!aAnular || mandando.current) return;
    const texto = motivo.trim();
    if (texto.length < 3) {
      setErrorAnular('Escribí un motivo breve (al menos 3 letras).');
      return;
    }
    mandando.current = true;
    setAnulando(true);
    setErrorAnular('');
    try {
      const resp = await api.post(`/api/registros/${aAnular.nroRegistro}/anular`, { motivo: texto });
      const regActualizado = resp.registro;
      setRegistros((prev) => prev.map((r) => (r.nroRegistro === regActualizado.nroRegistro ? { ...r, ...regActualizado } : r)));
      setDetalles((prev) => ({ ...prev, [regActualizado.nroRegistro]: regActualizado }));
      setAAnular(null);
      setMotivo('');
      if (resp.aviso) {
        setUltimoAviso(resp.aviso);
        avisar(resp.aviso, { fijo: true });
      } else {
        avisar(`Venta #${regActualizado.nroRegistro} anulada`);
      }
    } catch (err) {
      setErrorAnular(err.message || 'No se pudo anular la venta');
    } finally {
      mandando.current = false;
      setAnulando(false);
    }
  };

  const mediosDisponibles = useMemo(
    () => Array.from(new Set(registros.map((r) => r.medio_pago?.nombreMedioPago).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'es')),
    [registros]
  );

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return registros.filter((r) => {
      if (medioFiltro && r.medio_pago?.nombreMedioPago !== medioFiltro) return false;
      if (!q) return true;
      return (
        String(r.nroRegistro).includes(q)
        || (r.usuario?.username || '').toLowerCase().includes(q)
        || (r.cliente?.nombre || '').toLowerCase().includes(q)
        || (r.medio_pago?.nombreMedioPago || '').toLowerCase().includes(q)
      );
    });
  }, [registros, busqueda, medioFiltro]);

  // Agrupadas por día argentino; las anuladas NO suman en los totales.
  const grupos = useMemo(() => {
    const mapa = new Map();
    for (const reg of filtrados) {
      const clave = claveDiaArgentina(reg.fechaRegistro) || 'sin-fecha';
      if (!mapa.has(clave)) mapa.set(clave, { dia: clave, ventas: [], vigentes: 0, anuladas: 0, total: 0 });
      const g = mapa.get(clave);
      g.ventas.push(reg);
      if (reg.fechaAnulacion) {
        g.anuladas += 1;
      } else {
        g.vigentes += 1;
        g.total = Math.round((g.total + Number(reg.montoTotalRegistro || 0)) * 100) / 100;
      }
    }
    return Array.from(mapa.values());
  }, [filtrados]);

  const resumen = useMemo(() => {
    let vigentes = 0;
    let anuladas = 0;
    let total = 0;
    for (const r of filtrados) {
      if (r.fechaAnulacion) anuladas += 1;
      else {
        vigentes += 1;
        total = Math.round((total + Number(r.montoTotalRegistro || 0)) * 100) / 100;
      }
    }
    return { vigentes, anuladas, total };
  }, [filtrados]);

  const periodos = [
    ['hoy', 'Hoy'],
    ['ayer', 'Ayer'],
    ['7dias', '7 días'],
    ['mes', 'Mes'],
    ['fechas', 'Fechas'],
  ];

  return (
    <div className="flex flex-col h-full min-h-0">
      <Encabezado
        titulo={esAdmin ? 'Ventas' : 'Mis ventas'}
        detalle={`${resumen.vigentes} ${resumen.vigentes === 1 ? 'venta' : 'ventas'} · ${formatearPesos(resumen.total)}${resumen.anuladas ? ` · ${resumen.anuladas} ${resumen.anuladas === 1 ? 'anulada' : 'anuladas'}` : ''}`}
      >
        <div role="group" aria-label="Período" className="flex flex-wrap rounded-md border border-slate-400 dark:border-slate-500 overflow-hidden">
          {periodos.map(([id, label], i) => (
            <button
              key={id}
              type="button"
              aria-pressed={periodo === id}
              onClick={() => setPeriodo(id)}
              className={`min-h-[40px] px-3 text-sm font-medium transition-colors ${i > 0 ? 'border-l border-slate-300 dark:border-slate-600' : ''} ${
                periodo === id ? 'bg-brand-700 text-white' : 'hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </Encabezado>

      {registros.length >= TOPE && (
        <p role="status" className="shrink-0 px-4 md:px-6 py-2 text-sm font-medium bg-amber-100 text-amber-950 dark:bg-amber-950 dark:text-amber-100">
          Son demasiadas ventas: se suman sólo las últimas {TOPE.toLocaleString('es-AR')}. Elegí menos días para ver el total exacto.
        </p>
      )}

      {/* Barra de filtros */}
      <div className="shrink-0 px-4 md:px-6 py-2.5 bg-white dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-end gap-2">
        {periodo === 'fechas' && (
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              Desde
              <input
                type="date"
                value={desdeFecha}
                onChange={(e) => setDesdeFecha(e.target.value)}
                className="input-base h-11 mt-0.5 !w-auto"
              />
            </label>
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              Hasta
              <input
                type="date"
                value={hastaFecha}
                onChange={(e) => setHastaFecha(e.target.value)}
                className="input-base h-11 mt-0.5 !w-auto"
              />
            </label>
          </div>
        )}

        <div className="relative flex-1 min-w-[13rem]">
          <Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" aria-hidden="true" />
          <input
            type="text"
            aria-label={`Filtrar ventas por número, cliente${esAdmin ? ', vendedor' : ''} o medio`}
            placeholder={`Filtrar por #, cliente${esAdmin ? ', vendedor' : ''} o medio…`}
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            className="input-base h-11 !pl-9 !pr-10"
          />
          {busqueda && (
            <BotonIcono icono={X} etiqueta="Limpiar filtro" onClick={() => setBusqueda('')} className="absolute right-0 top-0" />
          )}
        </div>

        <select
          aria-label="Filtrar por medio de pago"
          value={medioFiltro}
          onChange={(e) => setMedioFiltro(e.target.value)}
          className="input-base h-11 !w-auto min-w-[10rem]"
        >
          <option value="">Todos los medios</option>
          {mediosDisponibles.map((m) => (
            <option key={m} value={m}>{m}</option>
          ))}
        </select>
      </div>

      {/* Cuerpo */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4 md:p-6 space-y-5">
        {ultimoAviso && (
          <div role="status" className="flex items-center justify-between gap-3 rounded-md border border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800 px-3.5 py-2.5 text-sm">
            <span>{ultimoAviso}</span>
            <BotonIcono icono={X} etiqueta="Cerrar aviso" onClick={() => setUltimoAviso('')} className="!w-9 !h-9" />
          </div>
        )}

        {cargando ? (
          <Cargando texto="Trayendo las ventas…" />
        ) : error ? (
          <MensajeError onReintentar={cargar}>
            {sinConexion ? 'Sin conexión. Cuando vuelva la red podés reintentar.' : error}
          </MensajeError>
        ) : grupos.length === 0 ? (
          <Vacio
            icono={ReceiptText}
            titulo="No hay ventas en este rango"
            accion={
              <Boton
                onClick={() => {
                  setBusqueda('');
                  setMedioFiltro('');
                  if (periodo !== 'mes') setPeriodo('mes');
                }}
              >
                {periodo !== 'mes' ? 'Ver ventas del mes' : 'Limpiar filtros'}
              </Boton>
            }
          >
            Probá con otro período o quitá los filtros de búsqueda.
          </Vacio>
        ) : (
          grupos.map((grupo) => (
            <section key={grupo.dia} aria-label={tituloDia(grupo.dia)} className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-3 px-1">
                <h2 className="text-sm font-bold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                  {tituloDia(grupo.dia)}
                </h2>
                <p className="text-sm tabular-nums text-slate-700 dark:text-slate-300">
                  <span className="text-slate-500 dark:text-slate-400">
                    {grupo.vigentes} {grupo.vigentes === 1 ? 'venta' : 'ventas'}
                  </span>
                  {' · '}
                  <span className="font-bold text-slate-900 dark:text-slate-100">{formatearPesos(grupo.total)}</span>
                </p>
              </div>

              <div className="surface-card divide-y divide-slate-200 dark:divide-slate-700 overflow-hidden">
                {grupo.ventas.map((reg) => {
                  const esAbierta = abierta === reg.nroRegistro;
                  const anulada = !!reg.fechaAnulacion;
                  const det = detalles[reg.nroRegistro];
                  return (
                    <div key={reg.nroRegistro}>
                      <button
                        type="button"
                        aria-expanded={esAbierta}
                        onClick={() => alternar(reg.nroRegistro)}
                        className="w-full min-h-[56px] px-3.5 md:px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-700/40 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="font-mono text-xs font-semibold text-slate-600 dark:text-slate-400 w-12 shrink-0">
                            #{reg.nroRegistro}
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span className={`font-semibold tabular-nums ${anulada ? 'line-through text-slate-500 dark:text-slate-400' : 'text-slate-900 dark:text-slate-100'}`}>
                                {formatearPesos(reg.montoTotalRegistro)}
                              </span>
                              {anulada && (
                                <span className="badge-base bg-red-100 dark:bg-red-950 text-red-800 dark:text-red-200">
                                  Anulada
                                </span>
                              )}
                              {reg.sinConexion && (
                                <span className="badge-base bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
                                  <WifiOff size={11} aria-hidden="true" /> Sin conexión
                                </span>
                              )}
                              {Number(reg.descuento) > 0 && !anulada && (
                                <span className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                                  Desc. {formatearPesos(reg.descuento)}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
                              {horaVenta(reg.fechaRegistro)} · {reg.medio_pago?.nombreMedioPago || '—'}
                              {reg.cliente?.nombre ? ` · ${reg.cliente.nombre}` : ''}
                              {reg.usuario?.username ? ` · ${reg.usuario.username}` : ''}
                            </p>
                          </div>
                        </div>
                        <span className="text-slate-500 dark:text-slate-400 shrink-0">
                          {esAbierta ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                        </span>
                      </button>

                      {esAbierta && (
                        <div className="px-4 py-3 bg-slate-50 dark:bg-slate-900/50 border-t border-slate-200 dark:border-slate-700 space-y-3">
                          {anulada && (
                            <p className="text-sm text-red-800 dark:text-red-200 font-medium">
                              Anulada el {formatearFechaHora(reg.fechaAnulacion)}
                              {reg.motivoAnulacion ? ` · Motivo: ${reg.motivoAnulacion}` : ''}
                            </p>
                          )}

                          {cargandoDet && !det ? (
                            <p className="text-sm text-slate-600 dark:text-slate-400 py-2">Cargando detalle…</p>
                          ) : det ? (
                            <>
                              <div className="overflow-x-auto">
                                <table className="w-full text-sm">
                                  <thead>
                                    <tr className="text-xs uppercase text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700">
                                      <th className="text-left pb-1.5 font-semibold">Producto</th>
                                      <th className="text-right pb-1.5 font-semibold">Cant.</th>
                                      <th className="text-right pb-1.5 font-semibold">Unit.</th>
                                      <th className="text-right pb-1.5 font-semibold">Subtotal</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-200/70 dark:divide-slate-700/60">
                                    {(det.detalles || []).map((d) => {
                                      const nomP = d.nombreProducto || d.producto_presentacion?.producto?.nombre || 'Producto';
                                      const nomT = d.nombrePresentacion || d.producto_presentacion?.tipo_presentacion?.nombreTipoPresentacion || '';
                                      return (
                                        <tr key={d.id} className={anulada ? 'line-through text-slate-500 dark:text-slate-400' : ''}>
                                          <td className="py-1.5 pr-3">
                                            <span className="font-medium">{nomP}</span>
                                            {nomT && <span className="text-slate-600 dark:text-slate-400"> · {nomT}</span>}
                                          </td>
                                          <td className="py-1.5 text-right tabular-nums">{formatearCantidad(d.cantidadRegistroPedido)}</td>
                                          <td className="py-1.5 text-right tabular-nums">{formatearPesos(d.precioUnitarioPedidoProducto)}</td>
                                          <td className="py-1.5 text-right font-semibold tabular-nums">{formatearPesos(d.subTotalPedidoProducto)}</td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                  {Number(reg.descuento) > 0 && (
                                    <tfoot>
                                      <tr className="border-t border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400">
                                        <td colSpan={3} className="pt-1.5 text-right">Descuento</td>
                                        <td className="pt-1.5 text-right tabular-nums">-{formatearPesos(reg.descuento)}</td>
                                      </tr>
                                    </tfoot>
                                  )}
                                </table>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200 dark:border-slate-700">
                                <Boton icono={Printer} onClick={() => reimprimir(reg)}>Reimprimir</Boton>
                                <Boton icono={MessageCircle} onClick={() => enviarWhatsApp(reg)}>WhatsApp</Boton>
                                {puedeAnular(reg) && (
                                  <Boton
                                    variante="peligro"
                                    icono={Ban}
                                    onClick={() => {
                                      setAAnular(reg);
                                      setMotivo('');
                                      setErrorAnular('');
                                    }}
                                    className="ml-auto"
                                  >
                                    Anular venta
                                  </Boton>
                                )}
                              </div>
                            </>
                          ) : null}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          ))
        )}
      </div>

      {/* Modal de anulación */}
      <Hoja
        abierta={!!aAnular}
        onCerrar={() => setAAnular(null)}
        titulo={aAnular ? `Anular venta #${aAnular.nroRegistro}` : 'Anular venta'}
        bloqueada={anulando}
        pie={
          <>
            <Boton onClick={() => setAAnular(null)} disabled={anulando}>Cancelar</Boton>
            <Boton type="submit" form="form-anular-venta" variante="peligro" ocupado={anulando}>
              Confirmar anulación
            </Boton>
          </>
        }
      >
        <form id="form-anular-venta" onSubmit={confirmarAnular} className="space-y-4">
          {aAnular && (
            <p className="text-sm text-slate-700 dark:text-slate-300">
              Se anula la venta de <strong className="tabular-nums">{formatearPesos(aAnular.montoTotalRegistro)}</strong>{' '}
              ({aAnular.medio_pago?.nombreMedioPago || '—'}). Si el stock estaba activo, vuelve a sumarse.
            </p>
          )}
          <Campo etiqueta="Motivo de la anulación" error={errorAnular}>
            <input
              data-foco
              type="text"
              required
              minLength={3}
              maxLength={200}
              placeholder="Ej: se equivocó de bolsa / devolvió el producto"
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
            />
          </Campo>
        </form>
      </Hoja>
    </div>
  );
}
