import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft, Edit3, MessageCircle, Plus, Search, Trash2, UserPlus, Users, X,
} from 'lucide-react';
import { api } from '../api';
import { AuthContext } from '../context/AuthContext';
import {
  formatearCantidad, formatearFechaHora, formatearPesos, parsearFechaUTC, telefonoWhatsApp,
} from '../formato';
import {
  avisar, Boton, BotonIcono, Campo, Cargando, Encabezado, Hoja, MensajeError, Vacio,
} from '../ui';
import { BarrasProporcionales, BarrasVerticales } from '../ui/graficos';

const soloDigitos = (t) => String(t || '').replace(/\D/g, '');
const conPuntos = (dni) => soloDigitos(dni).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
export const esDniValido = (t) => /^[\d.\-\s]+$/.test(String(t || '').trim()) && [7, 8].includes(soloDigitos(t).length);

const FORMATO_FECHA_CORTA = new Intl.DateTimeFormat('es-AR', {
  timeZone: 'America/Argentina/Buenos_Aires',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

function formatearFechaCorta(iso) {
  const f = parsearFechaUTC(iso);
  return f ? FORMATO_FECHA_CORTA.format(f) : '—';
}

function infoProxima(iso) {
  const f = parsearFechaUTC(iso);
  if (!f) return { fecha: '—', detalle: 'Sin datos suficientes' };
  const dias = Math.round((f.getTime() - Date.now()) / 86_400_000);
  const fecha = FORMATO_FECHA_CORTA.format(f);
  if (dias < 0) return { fecha, detalle: `Hace ${Math.abs(dias)} ${Math.abs(dias) === 1 ? 'día' : 'días'}` };
  if (dias === 0) return { fecha, detalle: 'Hoy' };
  return { fecha, detalle: `En ${dias} ${dias === 1 ? 'día' : 'días'}` };
}

function linkWhatsAppCliente(cliente, est) {
  const num = telefonoWhatsApp(cliente?.telefono);
  if (!num) return '';
  const primero = cliente?.nombre?.split(' ')[0] || '';
  const prod = est?.productos?.[0]?.producto;
  const texto = prod
    ? `Hola ${primero}, te escribimos de Takana Mascota. ¿Necesitás reponer ${prod}?`
    : `Hola ${primero}, te escribimos de Takana Mascota. ¿Cómo venís con el alimento?`;
  return `https://wa.me/${num}?text=${encodeURIComponent(texto)}`;
}

export default function Clientes() {
  const { user } = useContext(AuthContext);
  const esAdmin = user?.rol === 'admin';

  const [texto, setTexto] = useState('');
  const [lista, setLista] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [sinConexion, setSinConexion] = useState(false);

  const [elegido, setElegido] = useState(null);
  const [est, setEst] = useState(null);
  const [cargandoEst, setCargandoEst] = useState(false);
  const [errorEst, setErrorEst] = useState('');

  // Modal crear/editar
  const [modalForm, setModalForm] = useState(null); // null | { modo: 'crear'|'editar', cliente? }
  const [form, setForm] = useState({ dni: '', nombre: '', telefono: '', nota: '' });
  const [errorForm, setErrorForm] = useState('');
  const [guardando, setGuardando] = useState(false);
  const mandando = useRef(false);

  // Modal baja
  const [aBorrar, setABorrar] = useState(null);
  const [borrando, setBorrando] = useState(false);

  const pedidoLista = useRef(0);
  const pedidoFicha = useRef(0);
  const cargarLista = useCallback(async (q = '') => {
    const este = ++pedidoLista.current;
    setCargando(true);
    setError('');
    setSinConexion(false);
    try {
      const qLimpio = esDniValido(q) ? soloDigitos(q) : q.trim();
      const params = new URLSearchParams({ limite: '100' });
      if (qLimpio) params.set('q', qLimpio);
      const data = await api.get(`/api/clientes?${params.toString()}`);
      if (este !== pedidoLista.current) return;
      setLista(Array.isArray(data) ? data : []);
    } catch (e) {
      if (este !== pedidoLista.current) return;
      setSinConexion(!!e.sinConexion);
      setError(e.sinConexion ? 'Sin conexión con el servidor.' : (e.message || 'No se pudieron cargar los clientes.'));
    } finally {
      if (este === pedidoLista.current) setCargando(false);
    }
  }, []);

  useEffect(() => {
    const espera = setTimeout(() => cargarLista(texto), texto ? 180 : 0);
    return () => clearTimeout(espera);
  }, [texto, cargarLista]);

  const cargarEstadisticas = useCallback(async (codCliente) => {
    const este = ++pedidoFicha.current;
    setCargandoEst(true);
    setErrorEst('');
    try {
      const data = await api.get(`/api/clientes/${codCliente}/estadisticas`);
      if (este !== pedidoFicha.current) return;
      setEst(data);
    } catch (e) {
      if (este !== pedidoFicha.current) return;
      setErrorEst(e.sinConexion ? 'Sin conexión para ver la ficha.' : (e.message || 'No se pudo cargar la ficha.'));
      setEst(null);
    } finally {
      if (este === pedidoFicha.current) setCargandoEst(false);
    }
  }, []);

  const seleccionar = (cli) => {
    setElegido(cli);
    cargarEstadisticas(cli.codCliente);
  };

  const abrirCrear = (dniInicial = '') => {
    setForm({ dni: dniInicial ? conPuntos(dniInicial) : '', nombre: '', telefono: '', nota: '' });
    setErrorForm('');
    setModalForm({ modo: 'crear' });
  };

  const abrirEditar = (cli) => {
    setForm({
      dni: conPuntos(cli.dni),
      nombre: cli.nombre || '',
      telefono: cli.telefono || '',
      nota: cli.nota || '',
    });
    setErrorForm('');
    setModalForm({ modo: 'editar', cliente: cli });
  };

  const guardarCliente = async (e) => {
    e.preventDefault();
    if (mandando.current) return;
    if (!esDniValido(form.dni)) {
      setErrorForm('El DNI tiene que tener 7 u 8 números.');
      return;
    }
    if (!form.nombre.trim()) {
      setErrorForm('Escribí el nombre del cliente.');
      return;
    }
    mandando.current = true;
    setGuardando(true);
    setErrorForm('');
    const payload = {
      dni: soloDigitos(form.dni),
      nombre: form.nombre.trim(),
      telefono: form.telefono.trim() || null,
      nota: form.nota.trim() || null,
    };
    try {
      const res = modalForm.modo === 'editar'
        ? await api.put(`/api/clientes/${modalForm.cliente.codCliente}`, payload)
        : await api.post('/api/clientes', payload);
      setModalForm(null);
      avisar(modalForm.modo === 'editar' ? 'Cliente actualizado' : `Cliente ${res.nombre} guardado`);
      setTexto('');
      await cargarLista('');
      seleccionar(res);
    } catch (err) {
      setErrorForm(err.message || 'No se pudo guardar el cliente');
    } finally {
      mandando.current = false;
      setGuardando(false);
    }
  };

  const confirmarBaja = async () => {
    if (!aBorrar || mandando.current) return;
    mandando.current = true;
    setBorrando(true);
    try {
      await api.delete(`/api/clientes/${aBorrar.codCliente}`);
      avisar(`${aBorrar.nombre} dado de baja`);
      if (elegido?.codCliente === aBorrar.codCliente) {
        setElegido(null);
        setEst(null);
      }
      setABorrar(null);
      cargarLista(texto);
    } catch (err) {
      avisar.error(err.message || 'No se pudo dar de baja');
    } finally {
      mandando.current = false;
      setBorrando(false);
    }
  };

  const dniBuscadoNuevo = !cargando && !error && esDniValido(texto) && lista.length === 0;
  const urlWa = est ? linkWhatsAppCliente(est.cliente, est) : '';

  return (
    <div className="flex flex-col h-full min-h-0">
      <Encabezado titulo="Clientes" detalle={lista.length >= 100 ? 'Los primeros 100: buscá por DNI o nombre' : `${lista.length} ${lista.length === 1 ? 'cliente' : 'clientes'}`}>
        <Boton variante="primario" icono={Plus} onClick={() => abrirCrear('')}>Nuevo cliente</Boton>
      </Encabezado>

      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Columna izquierda: buscador + listado */}
        <section
          aria-label="Listado de clientes"
          className={`flex-col min-h-0 w-full lg:w-[23rem] xl:w-[26rem] lg:shrink-0 lg:border-r border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 ${
            elegido ? 'hidden lg:flex' : 'flex'
          }`}
        >
          <div className="p-3 border-b border-slate-200 dark:border-slate-700">
            <div className="relative">
              <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" aria-hidden="true" />
              <input
                type="text"
                aria-label="Buscar cliente por DNI o nombre"
                placeholder="DNI o nombre…"
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                className="input-base h-11 !pl-10 !pr-10"
              />
              {texto && (
                <BotonIcono icono={X} etiqueta="Limpiar búsqueda" onClick={() => setTexto('')} className="absolute right-0 top-0" />
              )}
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto flex flex-col">
            {cargando ? (
              <Cargando texto="Buscando clientes…" />
            ) : error ? (
              <div className="p-4">
                <MensajeError onReintentar={() => cargarLista(texto)}>
                  {sinConexion ? 'Sin conexión. Revisá la red y reintentá.' : error}
                </MensajeError>
              </div>
            ) : dniBuscadoNuevo ? (
              <Vacio
                icono={UserPlus}
                titulo={`No existe el DNI ${conPuntos(texto)}`}
                accion={
                  <Boton variante="primario" icono={UserPlus} onClick={() => abrirCrear(texto)}>
                    Dar de alta {conPuntos(texto)}
                  </Boton>
                }
              >
                Podés cargarlo ahora con el DNI ya completado.
              </Vacio>
            ) : lista.length === 0 ? (
              <Vacio
                icono={Users}
                titulo={texto ? `Nada con “${texto}”` : 'Todavía no hay clientes cargados'}
                accion={
                  texto
                    ? <Boton onClick={() => setTexto('')}>Ver todos</Boton>
                    : <Boton variante="primario" icono={Plus} onClick={() => abrirCrear('')}>Dar de alta el primero</Boton>
                }
              >
                {texto ? 'Para cargar uno nuevo, escribí su DNI de 7 u 8 números.' : 'Guardá clientes por DNI para ver qué compran y cuándo vuelven.'}
              </Vacio>
            ) : (
              <ul className="divide-y divide-slate-200 dark:divide-slate-700">
                {lista.map((c) => {
                  const activoItem = elegido?.codCliente === c.codCliente;
                  return (
                    <li key={c.codCliente}>
                      <button
                        type="button"
                        onClick={() => seleccionar(c)}
                        aria-current={activoItem ? 'true' : undefined}
                        className={`w-full min-h-[60px] px-4 py-2.5 text-left transition-colors flex items-center justify-between gap-3 ${
                          activoItem
                            ? 'bg-brand-50 dark:bg-brand-950/60 border-l-4 border-brand-700 dark:border-brand-400'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-700/40'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">{c.nombre}</p>
                          <p className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                            DNI {conPuntos(c.dni)}
                            {c.ultimaCompra ? ` · Última ${formatearFechaCorta(c.ultimaCompra)}` : ' · Sin compras'}
                          </p>
                        </div>
                        <div className="text-right shrink-0 tabular-nums">
                          <p className="font-semibold text-sm text-slate-900 dark:text-slate-100">{formatearPesos(c.totalComprado)}</p>
                          <p className="text-xs text-slate-600 dark:text-slate-400">{c.compras} {c.compras === 1 ? 'compra' : 'compras'}</p>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>

        {/* Columna derecha: ficha del cliente */}
        <section
          aria-label="Ficha del cliente"
          className={`flex-1 min-w-0 min-h-0 flex-col overflow-y-auto p-4 md:p-6 ${
            elegido ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {!elegido ? (
            <Vacio icono={Users} titulo="Elegí un cliente">
              Tocá un nombre de la lista para ver cuánto compró, qué lleva habitualmente y cuándo le tocaría volver.
            </Vacio>
          ) : cargandoEst ? (
            <Cargando texto="Armando ficha del cliente…" />
          ) : errorEst ? (
            <div className="space-y-3">
              <div className="lg:hidden">
                <Boton icono={ArrowLeft} onClick={() => setElegido(null)}>Volver al listado</Boton>
              </div>
              <MensajeError onReintentar={() => cargarEstadisticas(elegido.codCliente)}>{errorEst}</MensajeError>
            </div>
          ) : est ? (
            <div className="space-y-5 max-w-4xl">
              {/* Encabezado de ficha */}
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-700">
                <div className="flex items-start gap-2 min-w-0">
                  <div className="lg:hidden">
                    <BotonIcono icono={ArrowLeft} etiqueta="Volver al listado" onClick={() => setElegido(null)} />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-xl md:text-2xl font-bold text-slate-900 dark:text-slate-100 break-words">
                      {est.cliente.nombre}
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-slate-400 tabular-nums">
                      DNI {conPuntos(est.cliente.dni)}
                      {est.cliente.telefono ? ` · Tel. ${est.cliente.telefono}` : ''}
                      {` · Alta ${formatearFechaCorta(est.cliente.fechaAlta)}`}
                    </p>
                    {est.cliente.nota && (
                      <p className="text-sm text-slate-700 dark:text-slate-300 mt-1">{est.cliente.nota}</p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {urlWa && (
                    <a
                      href={urlWa}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="boton btn-brand"
                    >
                      <MessageCircle size={18} aria-hidden="true" />
                      WhatsApp
                    </a>
                  )}
                  <Boton icono={Edit3} onClick={() => abrirEditar(est.cliente)}>Editar</Boton>
                  {esAdmin && (
                    <BotonIcono
                      icono={Trash2}
                      etiqueta="Dar de baja cliente"
                      onClick={() => setABorrar(est.cliente)}
                      className="text-red-700 dark:text-red-400"
                    />
                  )}
                </div>
              </div>

              {/* Franja de indicadores (tipográfica, sin cajitas iguales con ícono) */}
              <dl className="grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-3 py-1 border-b border-slate-200 dark:border-slate-700 pb-4">
                <div>
                  <dt className="text-xs uppercase tracking-wide text-slate-600 dark:text-slate-400">Total comprado</dt>
                  <dd className="font-precio text-2xl font-bold tabular-nums mt-0.5">{formatearPesos(est.totalComprado)}</dd>
                  <dd className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                    {est.compras} {est.compras === 1 ? 'compra' : 'compras'} · prom. {formatearPesos(est.ticketPromedio)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-slate-600 dark:text-slate-400">Cada cuánto viene</dt>
                  <dd className="text-xl font-bold tabular-nums mt-0.5">
                    {est.diasEntreCompras != null ? `${est.diasEntreCompras} días` : '—'}
                  </dd>
                  <dd className="text-xs text-slate-600 dark:text-slate-400">
                    {est.diasEntreCompras != null ? 'Mediana entre compras' : 'Requiere 3+ compras'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-slate-600 dark:text-slate-400">Le tocaría volver</dt>
                  {(() => {
                    const p = infoProxima(est.proximaCompraEstimada);
                    return (
                      <>
                        <dd className="text-xl font-bold tabular-nums mt-0.5">{p.fecha}</dd>
                        <dd className="text-xs text-slate-600 dark:text-slate-400">{p.detalle}</dd>
                      </>
                    );
                  })()}
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-slate-600 dark:text-slate-400">Última compra</dt>
                  <dd className="text-base font-bold tabular-nums mt-1">
                    {est.ultimaCompra ? formatearFechaCorta(est.ultimaCompra) : 'Sin compras'}
                  </dd>
                  {est.primeraCompra && (
                    <dd className="text-xs text-slate-600 dark:text-slate-400">Primera {formatearFechaCorta(est.primeraCompra)}</dd>
                  )}
                </div>
              </dl>

              {/* Qué lleva y cada cuánto (barras proporcionales, no torta) */}
              <div className="surface-card p-4 space-y-3">
                <h3 className="text-sm font-bold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                  Qué lleva y cada cuánto
                </h3>
                <BarrasProporcionales
                  titulo="Productos comprados por el cliente"
                  vacio="Todavía no tiene compras registradas."
                  filas={(est.productos || []).map((p) => ({
                    clave: p.idProductoTipoPresentacion,
                    etiqueta: p.producto,
                    subetiqueta: p.presentacion,
                    valor: p.total,
                    detalle: `${p.veces} ${p.veces === 1 ? 'vez' : 'veces'} (${formatearCantidad(p.cantidad)})${
                      p.cadaCuantosDias != null ? ` · cada ${p.cadaCuantosDias} d` : ''
                    }`,
                  }))}
                />
              </div>

              {/* Compras por mes */}
              <div className="surface-card p-4">
                <BarrasVerticales
                  titulo="Compras por mes"
                  vacio="Sin compras por mes."
                  altura={160}
                  datos={(est.porMes || []).map((m) => ({
                    etiqueta: m.mes.slice(2),
                    etiquetaLarga: m.mes,
                    valor: m.total,
                    detalle: `${m.compras} ${m.compras === 1 ? 'compra' : 'compras'}`,
                  }))}
                />
              </div>

              {/* Últimas ventas */}
              <div className="surface-card overflow-hidden">
                <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-700">
                  <h3 className="text-sm font-bold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                    {esAdmin ? 'Últimas ventas' : 'Mis últimas ventas'}
                  </h3>
                </div>
                {est.ultimas?.length ? (
                  <ul className="divide-y divide-slate-200 dark:divide-slate-700">
                    {est.ultimas.map((v) => (
                      <li key={v.nroRegistro} className="px-4 py-2.5 flex items-center justify-between gap-3 text-sm tabular-nums">
                        <div>
                          <span className="font-mono font-semibold text-slate-600 dark:text-slate-400 mr-2">#{v.nroRegistro}</span>
                          <span>{formatearFechaHora(v.fecha)}</span>
                        </div>
                        <span className="font-bold">{formatearPesos(v.total)}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="p-4 text-sm text-slate-600 dark:text-slate-400">{esAdmin ? 'Sin ventas todavía.' : 'Todavía no le vendiste nada.'}</p>
                )}
              </div>
            </div>
          ) : null}
        </section>
      </div>

      {/* Modal Alta / Edición */}
      <Hoja
        abierta={!!modalForm}
        onCerrar={() => setModalForm(null)}
        titulo={modalForm?.modo === 'editar' ? 'Editar cliente' : 'Nuevo cliente'}
        bloqueada={guardando}
        pie={
          <>
            <Boton onClick={() => setModalForm(null)} disabled={guardando}>Cancelar</Boton>
            <Boton type="submit" form="form-cliente" variante="primario" ocupado={guardando}>Guardar</Boton>
          </>
        }
      >
        <form id="form-cliente" onSubmit={guardarCliente} className="space-y-4">
          <Campo etiqueta="DNI" ayuda="7 u 8 números, con o sin puntos">
            <input
              data-foco={modalForm?.modo === 'crear' && !form.dni ? '' : undefined}
              inputMode="numeric"
              required
              value={form.dni}
              onChange={(e) => setForm({ ...form, dni: e.target.value })}
              placeholder="30.111.222"
            />
          </Campo>
          <Campo etiqueta="Nombre y apellido">
            <input
              data-foco={modalForm?.modo === 'editar' || !!form.dni ? '' : undefined}
              required
              maxLength={200}
              value={form.nombre}
              onChange={(e) => setForm({ ...form, nombre: e.target.value })}
              placeholder="Ej: Ana Pérez"
            />
          </Campo>
          <Campo etiqueta="WhatsApp (opcional)" ayuda="Ej: 351 555-1234 o 11 4444-5555">
            <input
              type="tel"
              maxLength={60}
              value={form.telefono}
              onChange={(e) => setForm({ ...form, telefono: e.target.value })}
            />
          </Campo>
          <Campo etiqueta="Nota (opcional)">
            <input
              maxLength={500}
              value={form.nota}
              onChange={(e) => setForm({ ...form, nota: e.target.value })}
              placeholder="Mascota, preferencias, dirección…"
            />
          </Campo>
          {errorForm && <MensajeError>{errorForm}</MensajeError>}
        </form>
      </Hoja>

      {/* Modal Baja */}
      <Hoja
        abierta={!!aBorrar}
        onCerrar={() => setABorrar(null)}
        titulo="Dar de baja cliente"
        bloqueada={borrando}
        pie={
          <>
            <Boton onClick={() => setABorrar(null)} disabled={borrando}>Cancelar</Boton>
            <Boton variante="peligro" ocupado={borrando} onClick={confirmarBaja}>Dar de baja</Boton>
          </>
        }
      >
        <p className="text-sm text-slate-700 dark:text-slate-300">
          ¿Dar de baja a <strong>{aBorrar?.nombre}</strong>? Sus ventas quedan guardadas y si vuelve a cargarse con el mismo DNI se reactiva con todo su historial.
        </p>
      </Hoja>
    </div>
  );
}
