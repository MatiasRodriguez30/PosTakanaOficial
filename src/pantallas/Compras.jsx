import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, Ban, ChevronDown, ChevronUp, Edit3, Plus, ScanLine, Search, Trash2, Truck, X,
} from 'lucide-react';
import { api } from '../api';
import { aNumero } from '../components/CantidadTicket';
import { buscar, buscarPorCodigo } from '../buscarLocal';
import { useCatalogo } from '../catalogo';
import { escanear, useLector } from '../escaner';
import {
  formatearCantidad, formatearFechaHora, formatearPesos, reproducirBeepEscaneo,
} from '../formato';
import {
  avisar, Boton, BotonIcono, Campo, Cargando, Encabezado, Hoja, MensajeError, Vacio,
} from '../ui';

const aNumeroPositivo = (t) => {
  const n = Number(String(t ?? '').replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : 0;
};

// Plata: "15.000" son quince mil. En las cantidades el punto es decimal (kilos).
export const leerCosto = (t) => {
  const limpio = String(t ?? '').replace(/[$\s]/g, '');
  return limpio ? aNumero(limpio) : NaN;
};

export default function Compras() {
  const { productos } = useCatalogo();

  const [solapa, setSolapa] = useState('nueva'); // 'nueva' | 'historial' | 'proveedores'
  const [proveedores, setProveedores] = useState([]);
  const [costos, setCostos] = useState({}); // { [idPtp]: number }
  const [compras, setCompras] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [sinConexion, setSinConexion] = useState(false);

  // Nueva compra
  const [codProveedor, setCodProveedor] = useState('');
  const [notaCompra, setNotaCompra] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [renglones, setRenglones] = useState([]); // [{ idProductoTipoPresentacion, producto, presentacion, sku, cantidad, costoUnitario, costoAnterior }]
  const [guardandoCompra, setGuardandoCompra] = useState(false);

  // Historial
  const [filtroProv, setFiltroProv] = useState('');
  const [compraAbierta, setCompraAbierta] = useState(null);
  const [detallesCompra, setDetallesCompra] = useState({});
  const [aAnular, setAAnular] = useState(null);
  const [anulando, setAnulando] = useState(false);

  // Proveedor modal (crear/editar/borrar)
  const [modalProv, setModalProv] = useState(null); // null | { modo: 'crear'|'editar', prov? }
  const [formProv, setFormProv] = useState({ nombre: '', telefono: '', nota: '' });
  const [errorProv, setErrorProv] = useState('');
  const [guardandoProv, setGuardandoProv] = useState(false);
  const [provBorrar, setProvBorrar] = useState(null);

  const mandando = useRef(false);

  const cargarBase = useCallback(async () => {
    setCargando(true);
    setError('');
    setSinConexion(false);
    try {
      const [provs, mapaCostos] = await Promise.all([
        api.get('/api/proveedores'),
        api.get('/api/costos').catch(() => ({})),
      ]);
      const listaProvs = Array.isArray(provs) ? provs : [];
      setProveedores(listaProvs);
      setCostos(mapaCostos && typeof mapaCostos === 'object' ? mapaCostos : {});
      setCodProveedor((actual) => actual || (listaProvs[0] ? String(listaProvs[0].codProveedor) : ''));
    } catch (e) {
      setSinConexion(!!e.sinConexion);
      setError(e.sinConexion ? 'Sin conexión con el servidor.' : (e.message || 'No se pudieron cargar los proveedores.'));
    } finally {
      setCargando(false);
    }
  }, []);

  const cargarCompras = useCallback(async (provId = '') => {
    setCargando(true);
    setError('');
    setSinConexion(false);
    try {
      const qs = provId ? `?codProveedor=${encodeURIComponent(provId)}` : '';
      const data = await api.get(`/api/compras${qs}`);
      setCompras(Array.isArray(data) ? data : []);
    } catch (e) {
      setSinConexion(!!e.sinConexion);
      setError(e.sinConexion ? 'Sin conexión con el servidor.' : (e.message || 'No se pudieron cargar las compras.'));
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    cargarBase();
  }, [cargarBase]);

  useEffect(() => {
    if (solapa === 'historial') cargarCompras(filtroProv);
  }, [solapa, filtroProv, cargarCompras]);

  const agregarPresentacion = useCallback((producto, presentacion) => {
    const id = presentacion.id;
    const prevCosto = costos[String(id)] ?? costos[id] ?? null;
    setRenglones((lista) => {
      const idx = lista.findIndex((r) => r.idProductoTipoPresentacion === id);
      if (idx >= 0) {
        const copia = [...lista];
        const cantActual = aNumeroPositivo(copia[idx].cantidad);
        copia[idx] = { ...copia[idx], cantidad: String(cantActual + 1) };
        return copia;
      }
      return [
        ...lista,
        {
          idProductoTipoPresentacion: id,
          producto: producto.nombre,
          presentacion: presentacion.tipo_presentacion?.nombreTipoPresentacion || presentacion.nombreTipoPresentacion || '',
          sku: presentacion.sku || '',
          cantidad: '1',
          costoUnitario: prevCosto != null ? String(prevCosto) : '',
          costoAnterior: prevCosto != null ? Number(prevCosto) : null,
        },
      ];
    });
  }, [costos]);

  const alEscanear = useCallback((codigo) => {
    const hallado = buscarPorCodigo(productos, codigo);
    reproducirBeepEscaneo(!!hallado);
    if (!hallado) {
      avisar.error(`El código ${codigo} no está cargado en ningún producto`);
      return;
    }
    agregarPresentacion(hallado.producto, hallado.presentacion);
    avisar(`Sumado: ${hallado.producto.nombre} (${hallado.presentacion.tipo_presentacion?.nombreTipoPresentacion || ''})`);
  }, [productos, agregarPresentacion]);

  useLector(alEscanear, { activo: solapa === 'nueva' && !modalProv });

  const usarCamara = async () => {
    try {
      const cod = await escanear();
      if (cod) alEscanear(cod);
    } catch (e) {
      avisar.error(`No se pudo usar la cámara: ${e.message || e}`);
    }
  };

  const sugerencias = useMemo(() => {
    const q = busqueda.trim();
    if (!q) return [];
    const encontrados = buscar(productos, q, { limite: 12 });
    const filas = [];
    for (const r of encontrados) {
      const presLista = r.presentacion ? [r.presentacion] : (r.producto.presentaciones || []);
      for (const pres of presLista) {
        filas.push({ producto: r.producto, presentacion: pres });
      }
    }
    return filas.slice(0, 12);
  }, [productos, busqueda]);

  const alEnterBusqueda = (e) => {
    e.preventDefault();
    const q = busqueda.trim();
    if (!q) return;
    const porCod = buscarPorCodigo(productos, q);
    if (porCod) {
      agregarPresentacion(porCod.producto, porCod.presentacion);
      setBusqueda('');
      return;
    }
    if (sugerencias.length === 1) {
      agregarPresentacion(sugerencias[0].producto, sugerencias[0].presentacion);
      setBusqueda('');
    }
  };

  const totalCompra = useMemo(() => (
    Math.round(
      renglones.reduce((acc, r) => acc + aNumeroPositivo(r.cantidad) * (leerCosto(r.costoUnitario) || 0), 0) * 100
    ) / 100
  ), [renglones]);

  const guardarCompra = async (e) => {
    e.preventDefault();
    if (mandando.current) return;
    if (!codProveedor) { avisar.error('Elegí un proveedor antes de guardar.'); return; }
    if (!renglones.length) { avisar.error('Agregá al menos un producto a la compra.'); return; }

    const detalles = [];
    for (const r of renglones) {
      const cant = aNumeroPositivo(r.cantidad);
      const costo = leerCosto(r.costoUnitario);
      if (!(cant > 0)) { avisar.error(`Revisá la cantidad de ${r.producto}.`); return; }
      if (!Number.isFinite(costo) || costo < 0) {
        avisar.error(`Cargá el costo unitario de ${r.producto}.`);
        return;
      }
      detalles.push({ idProductoTipoPresentacion: r.idProductoTipoPresentacion, cantidad: cant, costoUnitario: costo });
    }

    mandando.current = true;
    setGuardandoCompra(true);
    try {
      const creada = await api.post('/api/compras', {
        codProveedor: Number(codProveedor),
        nota: notaCompra.trim() || null,
        detalles,
      });
      // Actualizar mapa local de costos con los recién cargados
      setCostos((prev) => {
        const sig = { ...prev };
        for (const d of detalles) sig[String(d.idProductoTipoPresentacion)] = d.costoUnitario;
        return sig;
      });
      setRenglones([]);
      setNotaCompra('');
      setBusqueda('');
      avisar(`Compra #${creada.codCompra} registrada (${formatearPesos(creada.total)})`);
    } catch (err) {
      avisar.error(err.sinConexion
        ? 'Se cortó la conexión. Mirá en Historial si la compra quedó guardada antes de repetirla.'
        : (err.message || 'No se pudo guardar la compra'));
    } finally {
      mandando.current = false;
      setGuardandoCompra(false);
    }
  };

  // Historial detalle y anulación
  const alternarCompra = async (cod) => {
    if (compraAbierta === cod) { setCompraAbierta(null); return; }
    setCompraAbierta(cod);
    if (!detallesCompra[cod]) {
      try {
        const det = await api.get(`/api/compras/${cod}`);
        setDetallesCompra((prev) => ({ ...prev, [cod]: det }));
      } catch (e) {
        avisar.error(e.message || 'No se pudo cargar el detalle');
      }
    }
  };

  const confirmarAnularCompra = async () => {
    if (!aAnular || mandando.current) return;
    mandando.current = true;
    setAnulando(true);
    try {
      const res = await api.post(`/api/compras/${aAnular.codCompra}/anular`, {});
      setCompras((prev) => prev.map((c) => (c.codCompra === res.codCompra ? { ...c, fechaAnulacion: res.fechaAnulacion } : c)));
      setDetallesCompra((prev) => ({ ...prev, [res.codCompra]: res }));
      setAAnular(null);
      avisar(`Compra #${res.codCompra} anulada y stock devuelto`);
    } catch (err) {
      avisar.error(err.message || 'No se pudo anular la compra');
    } finally {
      mandando.current = false;
      setAnulando(false);
    }
  };

  // Proveedores CRUD
  const abrirModalProv = (prov = null) => {
    setFormProv(prov ? { nombre: prov.nombre, telefono: prov.telefono || '', nota: prov.nota || '' } : { nombre: '', telefono: '', nota: '' });
    setErrorProv('');
    setModalProv(prov ? { modo: 'editar', prov } : { modo: 'crear' });
  };

  const guardarProveedor = async (e) => {
    e.preventDefault();
    if (mandando.current) return;
    if (!formProv.nombre.trim()) { setErrorProv('Escribí el nombre del proveedor.'); return; }
    mandando.current = true;
    setGuardandoProv(true);
    setErrorProv('');
    const payload = {
      nombre: formProv.nombre.trim(),
      telefono: formProv.telefono.trim() || null,
      nota: formProv.nota.trim() || null,
    };
    try {
      const res = modalProv.modo === 'editar'
        ? await api.put(`/api/proveedores/${modalProv.prov.codProveedor}`, payload)
        : await api.post('/api/proveedores', payload);
      setModalProv(null);
      await cargarBase();
      if (modalProv.modo === 'crear') setCodProveedor(String(res.codProveedor));
      avisar(modalProv.modo === 'editar' ? 'Proveedor actualizado' : `Proveedor ${res.nombre} cargado`);
    } catch (err) {
      setErrorProv(err.message || 'No se pudo guardar el proveedor');
    } finally {
      mandando.current = false;
      setGuardandoProv(false);
    }
  };

  const confirmarBorrarProv = async () => {
    if (!provBorrar || mandando.current) return;
    mandando.current = true;
    try {
      await api.delete(`/api/proveedores/${provBorrar.codProveedor}`);
      setProvBorrar(null);
      avisar('Proveedor dado de baja');
      cargarBase();
    } catch (err) {
      avisar.error(err.message || 'No se pudo dar de baja el proveedor');
    } finally {
      mandando.current = false;
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      <Encabezado titulo="Compras" detalle={`${proveedores.length} ${proveedores.length === 1 ? 'proveedor' : 'proveedores'}`}>
        <div role="tablist" aria-label="Secciones de compras" className="flex rounded-md border border-slate-400 dark:border-slate-500 overflow-hidden">
          {[['nueva', 'Cargar compra'], ['historial', 'Historial'], ['proveedores', 'Proveedores']].map(([id, label], i) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={solapa === id}
              onClick={() => setSolapa(id)}
              className={`min-h-[40px] px-3 text-sm font-medium ${i > 0 ? 'border-l border-slate-300 dark:border-slate-600' : ''} ${
                solapa === id ? 'bg-brand-700 text-white' : 'hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </Encabezado>

      <div className="flex-1 min-h-0 overflow-y-auto p-4 md:p-6">
        {cargando ? (
          <Cargando texto="Cargando compras…" />
        ) : error ? (
          <MensajeError onReintentar={solapa === 'historial' ? () => cargarCompras(filtroProv) : cargarBase}>
            {sinConexion ? 'Sin conexión. Revisá la red y reintentá.' : error}
          </MensajeError>
        ) : solapa === 'proveedores' ? (
          <div className="max-w-3xl space-y-4">
            <div className="flex justify-end">
              <Boton variante="primario" icono={Plus} onClick={() => abrirModalProv(null)}>Nuevo proveedor</Boton>
            </div>
            {proveedores.length === 0 ? (
              <Vacio
                icono={Truck}
                titulo="Todavía no cargaste proveedores"
                accion={<Boton variante="primario" icono={Plus} onClick={() => abrirModalProv(null)}>Cargar proveedor</Boton>}
              />
            ) : (
              <div className="surface-card divide-y divide-slate-200 dark:divide-slate-700 overflow-hidden">
                {proveedores.map((p) => (
                  <div key={p.codProveedor} className="px-4 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">{p.nombre}</p>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        {p.telefono || 'Sin teléfono'}{p.nota ? ` · ${p.nota}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <BotonIcono icono={Edit3} etiqueta={`Editar ${p.nombre}`} onClick={() => abrirModalProv(p)} />
                      <BotonIcono
                        icono={Trash2}
                        etiqueta={`Dar de baja ${p.nombre}`}
                        onClick={() => setProvBorrar(p)}
                        className="text-red-700 dark:text-red-400"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : solapa === 'historial' ? (
          <div className="max-w-4xl space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filtrar compras por proveedor"
                value={filtroProv}
                onChange={(e) => setFiltroProv(e.target.value)}
                className="input-base h-11 !w-auto min-w-[14rem]"
              >
                <option value="">Todos los proveedores</option>
                {proveedores.map((p) => (
                  <option key={p.codProveedor} value={p.codProveedor}>{p.nombre}</option>
                ))}
              </select>
            </div>

            {compras.length === 0 ? (
              <Vacio
                icono={Truck}
                titulo="No hay compras registradas"
                accion={<Boton variante="primario" onClick={() => setSolapa('nueva')}>Cargar una compra</Boton>}
              />
            ) : (
              <div className="surface-card divide-y divide-slate-200 dark:divide-slate-700 overflow-hidden">
                {compras.map((c) => {
                  const abierta = compraAbierta === c.codCompra;
                  const anulada = !!c.fechaAnulacion;
                  const det = detallesCompra[c.codCompra];
                  return (
                    <div key={c.codCompra}>
                      <button
                        type="button"
                        aria-expanded={abierta}
                        onClick={() => alternarCompra(c.codCompra)}
                        className="w-full min-h-[56px] px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-700/40"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs text-slate-600 dark:text-slate-400">#{c.codCompra}</span>
                            <span className={`font-semibold ${anulada ? 'line-through text-slate-500' : ''}`}>{c.proveedor}</span>
                            {anulada && <span className="badge-base bg-red-100 dark:bg-red-950 text-red-800 dark:text-red-200">Anulada</span>}
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-400">
                            {formatearFechaHora(c.fecha)}{c.usuario ? ` · ${c.usuario}` : ''}{c.nota ? ` · ${c.nota}` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className={`font-bold tabular-nums ${anulada ? 'line-through text-slate-500' : ''}`}>
                            {formatearPesos(c.total)}
                          </span>
                          {abierta ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                        </div>
                      </button>

                      {abierta && det && (
                        <div className="px-4 py-3 bg-slate-50 dark:bg-slate-900/50 border-t border-slate-200 dark:border-slate-700 space-y-3">
                          <table className="w-full text-sm">
                            <thead>
                              <tr className="text-xs uppercase text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700">
                                <th className="text-left pb-1.5 font-semibold">Producto</th>
                                <th className="text-right pb-1.5 font-semibold">Cant.</th>
                                <th className="text-right pb-1.5 font-semibold">Costo u.</th>
                                <th className="text-right pb-1.5 font-semibold">Subtotal</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-700/60 tabular-nums">
                              {(det.detalles || []).map((d) => (
                                <tr key={d.id}>
                                  <td className="py-1.5 pr-2">
                                    <span className="font-medium">{d.producto}</span>
                                    {d.presentacion && <span className="text-slate-600 dark:text-slate-400"> · {d.presentacion}</span>}
                                  </td>
                                  <td className="py-1.5 text-right">{formatearCantidad(d.cantidad)}</td>
                                  <td className="py-1.5 text-right">{formatearPesos(d.costoUnitario)}</td>
                                  <td className="py-1.5 text-right font-semibold">{formatearPesos(d.subtotal)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                          {!anulada && (
                            <div className="flex justify-end pt-2 border-t border-slate-200 dark:border-slate-700">
                              <Boton variante="peligro" icono={Ban} onClick={() => setAAnular(c)}>Anular compra</Boton>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          /* Solapa: Cargar compra */
          <div className="max-w-4xl space-y-4">
            {proveedores.length === 0 ? (
              <Vacio
                icono={Truck}
                titulo="Primero cargá un proveedor"
                accion={<Boton variante="primario" icono={Plus} onClick={() => abrirModalProv(null)}>Nuevo proveedor</Boton>}
              >
                Para anotar una compra necesitás al menos un proveedor cargado.
              </Vacio>
            ) : (
              <>
                <div className="surface-card p-4 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="flex items-end gap-2">
                      <Campo etiqueta="Proveedor" className="flex-1">
                        <select value={codProveedor} onChange={(e) => setCodProveedor(e.target.value)}>
                          {proveedores.map((p) => (
                            <option key={p.codProveedor} value={p.codProveedor}>{p.nombre}</option>
                          ))}
                        </select>
                      </Campo>
                      <BotonIcono icono={Plus} etiqueta="Nuevo proveedor" onClick={() => abrirModalProv(null)} className="border border-slate-300 dark:border-slate-600" />
                    </div>
                    <Campo etiqueta="Nota / factura (opcional)">
                      <input
                        maxLength={500}
                        value={notaCompra}
                        onChange={(e) => setNotaCompra(e.target.value)}
                        placeholder="Ej: Remito #452"
                      />
                    </Campo>
                  </div>

                  {/* Buscador + escáner */}
                  <form onSubmit={alEnterBusqueda} className="flex gap-2">
                    <div className="relative flex-1">
                      <Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" aria-hidden="true" />
                      <input
                        type="text"
                        aria-label="Buscar producto o escanear código para agregar a la compra"
                        placeholder="Buscar producto o escanear código…"
                        value={busqueda}
                        onChange={(e) => setBusqueda(e.target.value)}
                        className="input-base h-11 !pl-9 !pr-10"
                      />
                      {busqueda && <BotonIcono icono={X} etiqueta="Limpiar" onClick={() => setBusqueda('')} className="absolute right-0 top-0" />}
                    </div>
                    <Boton icono={ScanLine} onClick={usarCamara} aria-label="Escanear con la cámara"><span className="hidden sm:inline">Escanear</span></Boton>
                  </form>

                  {sugerencias.length > 0 && (
                    <ul className="divide-y divide-slate-200 dark:divide-slate-700 border border-slate-200 dark:border-slate-700 rounded-md overflow-hidden">
                      {sugerencias.map(({ producto, presentacion }) => {
                        const prev = costos[String(presentacion.id)] ?? costos[presentacion.id];
                        return (
                          <li key={presentacion.id}>
                            <button
                              type="button"
                              onClick={() => { agregarPresentacion(producto, presentacion); setBusqueda(''); }}
                              className="w-full min-h-[46px] px-3 py-2 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-700/50 text-sm"
                            >
                              <span className="truncate">
                                <strong className="font-semibold">{producto.nombre}</strong>
                                <span className="text-slate-600 dark:text-slate-400"> · {presentacion.tipo_presentacion?.nombreTipoPresentacion}</span>
                              </span>
                              <span className="text-xs text-slate-600 dark:text-slate-400 tabular-nums shrink-0">
                                {prev != null ? `Últ. costo ${formatearPesos(prev)}` : 'Sin costo previo'}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>

                {/* Detalle de la compra */}
                <form onSubmit={guardarCompra} className="surface-card overflow-hidden">
                  {renglones.length === 0 ? (
                    <p className="p-6 text-center text-sm text-slate-600 dark:text-slate-400">
                      Escaneá o buscá productos arriba para cargar los renglones de la compra.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-200 dark:divide-slate-700">
                      {renglones.map((r, idx) => {
                        const cant = aNumeroPositivo(r.cantidad);
                        const costoNum = leerCosto(r.costoUnitario) || 0;
                        const subio = r.costoAnterior != null && r.costoUnitario !== '' && costoNum > r.costoAnterior;
                        const pctSuba = subio && r.costoAnterior > 0
                          ? Math.round(((costoNum - r.costoAnterior) / r.costoAnterior) * 100)
                          : null;
                        return (
                          <div key={r.idProductoTipoPresentacion} className="p-3.5 md:p-4 space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="font-semibold text-slate-900 dark:text-slate-100">
                                  {r.producto} <span className="font-normal text-slate-600 dark:text-slate-400">· {r.presentacion}</span>
                                </p>
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs mt-0.5 tabular-nums">
                                  <span className="text-slate-600 dark:text-slate-400">
                                    Costo anterior: {r.costoAnterior != null ? formatearPesos(r.costoAnterior) : 'sin dato'}
                                  </span>
                                  {subio && (
                                    <span className="inline-flex items-center gap-1 font-semibold text-red-700 dark:text-red-300">
                                      <AlertTriangle size={12} aria-hidden="true" />
                                      Subió{pctSuba !== null ? ` +${pctSuba}%` : ''} (+{formatearPesos(costoNum - r.costoAnterior)})
                                    </span>
                                  )}
                                </div>
                              </div>
                              <BotonIcono
                                icono={X}
                                etiqueta={`Quitar ${r.producto}`}
                                onClick={() => setRenglones((prev) => prev.filter((_, i) => i !== idx))}
                              />
                            </div>

                            <div className="grid grid-cols-3 gap-2 items-end">
                              <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                                Cantidad
                                <input
                                  inputMode="decimal"
                                  aria-label={`Cantidad de ${r.producto}`}
                                  value={r.cantidad}
                                  onChange={(e) => setRenglones((prev) => prev.map((it, i) => (i === idx ? { ...it, cantidad: e.target.value } : it)))}
                                  className="input-base h-10 mt-0.5 text-right tabular-nums"
                                />
                              </label>
                              <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                                Costo unit. ($)
                                <input
                                  inputMode="decimal"
                                  aria-label={`Costo unitario de ${r.producto}`}
                                  value={r.costoUnitario}
                                  onChange={(e) => setRenglones((prev) => prev.map((it, i) => (i === idx ? { ...it, costoUnitario: e.target.value } : it)))}
                                  className="input-base h-10 mt-0.5 text-right tabular-nums"
                                />
                              </label>
                              <div className="text-right pb-2 tabular-nums">
                                <span className="block text-xs text-slate-600 dark:text-slate-400">Subtotal</span>
                                <span className="font-bold text-sm">{formatearPesos(cant * costoNum)}</span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="px-4 py-3 bg-slate-50 dark:bg-slate-900/60 border-t border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3">
                    <div className="tabular-nums">
                      <span className="text-xs uppercase text-slate-600 dark:text-slate-400 block">Total compra</span>
                      <span className="font-precio text-2xl font-bold">{formatearPesos(totalCompra)}</span>
                    </div>
                    <Boton
                      type="submit"
                      variante="primario"
                      ocupado={guardandoCompra}
                      disabled={renglones.length === 0 || !codProveedor}
                      className="!min-h-[48px] !px-6"
                    >
                      Registrar compra
                    </Boton>
                  </div>
                </form>
              </>
            )}
          </div>
        )}
      </div>

      {/* Modal Proveedor */}
      <Hoja
        abierta={!!modalProv}
        onCerrar={() => setModalProv(null)}
        titulo={modalProv?.modo === 'editar' ? 'Editar proveedor' : 'Nuevo proveedor'}
        bloqueada={guardandoProv}
        pie={
          <>
            <Boton onClick={() => setModalProv(null)} disabled={guardandoProv}>Cancelar</Boton>
            <Boton type="submit" form="form-proveedor" variante="primario" ocupado={guardandoProv}>Guardar</Boton>
          </>
        }
      >
        <form id="form-proveedor" onSubmit={guardarProveedor} className="space-y-4">
          <Campo etiqueta="Nombre">
            <input data-foco required maxLength={200} value={formProv.nombre} onChange={(e) => setFormProv({ ...formProv, nombre: e.target.value })} />
          </Campo>
          <Campo etiqueta="Teléfono (opcional)">
            <input type="tel" maxLength={60} value={formProv.telefono} onChange={(e) => setFormProv({ ...formProv, telefono: e.target.value })} />
          </Campo>
          <Campo etiqueta="Nota (opcional)">
            <input maxLength={500} value={formProv.nota} onChange={(e) => setFormProv({ ...formProv, nota: e.target.value })} placeholder="Días de entrega, condiciones…" />
          </Campo>
          {errorProv && <MensajeError>{errorProv}</MensajeError>}
        </form>
      </Hoja>

      {/* Confirmar baja proveedor */}
      <Hoja
        abierta={!!provBorrar}
        onCerrar={() => setProvBorrar(null)}
        titulo="Dar de baja proveedor"
        pie={
          <>
            <Boton onClick={() => setProvBorrar(null)}>Cancelar</Boton>
            <Boton variante="peligro" onClick={confirmarBorrarProv}>Dar de baja</Boton>
          </>
        }
      >
        <p className="text-sm text-slate-700 dark:text-slate-300">
          ¿Dar de baja a <strong>{provBorrar?.nombre}</strong>? Sus compras anteriores quedan guardadas.
        </p>
      </Hoja>

      {/* Confirmar anulación de compra */}
      <Hoja
        abierta={!!aAnular}
        onCerrar={() => setAAnular(null)}
        titulo={aAnular ? `Anular compra #${aAnular.codCompra}` : 'Anular compra'}
        bloqueada={anulando}
        pie={
          <>
            <Boton onClick={() => setAAnular(null)} disabled={anulando}>Cancelar</Boton>
            <Boton variante="peligro" ocupado={anulando} onClick={confirmarAnularCompra}>Confirmar anulación</Boton>
          </>
        }
      >
        <p className="text-sm text-slate-700 dark:text-slate-300">
          Al anular la compra de <strong>{aAnular?.proveedor}</strong> ({formatearPesos(aAnular?.total || 0)}) se descuenta del stock lo que había sumado. El último costo de cada producto se conserva.
        </p>
      </Hoja>
    </div>
  );
}
