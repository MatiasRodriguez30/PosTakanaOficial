import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, Boxes, Camera, ClipboardCheck, History, MapPin, PackageOpen, ScanLine, Search, SlidersHorizontal, X,
} from 'lucide-react';
import { api } from '../api';
import { normalizarTexto } from '../buscarLocal';
import { AuthContext } from '../context/AuthContext';
import { ModulosContext } from '../context/ModulosContext';
import { escanear, useLector } from '../escaner';
import {
  formatearCantidad, formatearFechaHora, reproducirBeepEscaneo,
} from '../formato';
import {
  avisar, Boton, BotonIcono, Campo, Cargando, Encabezado, Hoja, MensajeError, Vacio,
} from '../ui';
import FilaLugares from './stock/FilaLugares';
import HojaAdminLugares from './stock/HojaAdminLugares';
import HojaDondeEsta from './stock/HojaDondeEsta';
import HojaFotosLugar from './stock/HojaFotosLugar';
import HojaTraerLugar from './stock/HojaTraerLugar';
import HojaVerFoto from './stock/HojaVerFoto';
import { estaSoloEnOtroLugar } from './stock/helpersLugares';

// Extrae kilos/unidades de nombres como "15kg", "Bolsa 20 kg", "7,5 kg", "1Kg"
export function extraerTamano(nombre) {
  const m = /(\d+(?:[.,]\d+)?)\s*(kg|kilos?|g|gr|l|lt|ml)\b/i.exec(String(nombre || ''));
  if (!m) return null;
  const valor = Number(m[1].replace(',', '.'));
  if (!Number.isFinite(valor) || valor <= 0) return null;
  const u = m[2].toLowerCase();
  if (u === 'g' || u === 'gr') return { valor: valor / 1000, unidad: 'kg' };
  if (u === 'ml') return { valor: valor / 1000, unidad: 'l' };
  if (u === 'l' || u === 'lt') return { valor, unidad: 'l' };
  return { valor, unidad: 'kg' };
}

export function sugerirRinde(nombreOrigen, nombreDestino) {
  const o = extraerTamano(nombreOrigen);
  if (!o) return '';
  const d = extraerTamano(nombreDestino);
  if (d && d.unidad === o.unidad && d.valor > 0 && d.valor < o.valor) {
    return String(Number((o.valor / d.valor).toFixed(3)));
  }
  return String(Number(o.valor.toFixed(3)));
}

const MOTIVOS_LABEL = {
  venta: 'Venta',
  anulacion: 'Anulación',
  conteo: 'Conteo',
  compra: 'Compra',
  abrir_bolsa: 'Abrir bolsa',
  perdida: 'Pérdida',
  ingreso: 'Ingreso',
};

const GUARDADO = 'TAKANA_CONTEO';
const conteoGuardado = () => {
  try { return JSON.parse(localStorage.getItem(GUARDADO)) || null; } catch { return null; }
};

export default function Stock() {
  const [items, setItems] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [sinConexion, setSinConexion] = useState(false);

  const [filtro, setFiltro] = useState('todos'); // 'todos' | 'faltantes' | 'sin_control'
  const [busqueda, setBusqueda] = useState('');

  // Modo conteo
  const [enConteo, setEnConteo] = useState(() => !!conteoGuardado());
  const [contados, setContados] = useState(() => conteoGuardado() || {}); // { [idPtp]: string }
  const [modalRevisar, setModalRevisar] = useState(false);
  const [notaConteo, setNotaConteo] = useState('');
  const [guardandoConteo, setGuardandoConteo] = useState(false);

  // Abrir bolsa
  const [modalBolsa, setModalBolsa] = useState(false);
  const [bolsaProdId, setBolsaProdId] = useState('');
  const [bolsaOrigen, setBolsaOrigen] = useState('');
  const [bolsaDestino, setBolsaDestino] = useState('');
  const [bolsaCant, setBolsaCant] = useState('1');
  const [bolsaRinde, setBolsaRinde] = useState('');
  const [errorBolsa, setErrorBolsa] = useState('');
  const [abriendoBolsa, setAbriendoBolsa] = useState(false);

  // Ajuste rápido (pérdida / ingreso)
  const [itemAjuste, setItemAjuste] = useState(null);
  const [ajusteMotivo, setAjusteMotivo] = useState('perdida');
  const [ajusteCant, setAjusteCant] = useState('1');
  const [ajusteNota, setAjusteNota] = useState('');
  const [errorAjuste, setErrorAjuste] = useState('');
  const [guardandoAjuste, setGuardandoAjuste] = useState(false);

  // Movimientos
  const [itemMovs, setItemMovs] = useState(null);
  const [movs, setMovs] = useState([]);
  const [cargandoMovs, setCargandoMovs] = useState(false);

  // Módulo "Dónde está cada bolsa" (lugares)
  const auth = useContext(AuthContext);
  const modulosCtx = useContext(ModulosContext);
  const lugaresActivo = Boolean(modulosCtx?.activo?.('lugares'));
  const esAdmin = auth?.user?.rol === 'admin';
  const [lugares, setLugares] = useState([]);
  const [existencias, setExistencias] = useState([]);
  const [estantes, setEstantes] = useState([]);
  const [modalFotos, setModalFotos] = useState(false);
  const [modalLugares, setModalLugares] = useState(false);
  const [modalDonde, setModalDonde] = useState(false);
  const [itemTraslado, setItemTraslado] = useState(null);
  const [fotoVista, setFotoVista] = useState(null);

  const mandando = useRef(false);

  // Contar lleva un rato: que no se pierda por atender una venta en el medio.
  useEffect(() => {
    try {
      if (enConteo && Object.keys(contados).length) localStorage.setItem(GUARDADO, JSON.stringify(contados));
      else localStorage.removeItem(GUARDADO);
    } catch { /* sin espacio: el conteo sigue en pantalla */ }
  }, [enConteo, contados]);

  const cargarLugares = useCallback(async () => {
    if (!lugaresActivo) {
      setLugares([]);
      setExistencias([]);
      return;
    }
    try {
      const [listaLugares, listaExist, listaEstantes] = await Promise.all([
        api.get('/api/lugares'),
        api.get('/api/lugares/existencias'),
        api.get('/api/lugares/estantes').catch(() => []),
      ]);
      setLugares(Array.isArray(listaLugares) ? listaLugares : []);
      setExistencias(Array.isArray(listaExist) ? listaExist : []);
      setEstantes(Array.isArray(listaEstantes) ? listaEstantes : []);
    } catch {
      // Stock principal sigue visible aunque falle el refresco de ubicaciones
    }
  }, [lugaresActivo]);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError('');
    setSinConexion(false);
    try {
      const data = await api.get('/api/stock');
      setItems(Array.isArray(data) ? data : []);
      if (lugaresActivo) cargarLugares();
    } catch (e) {
      setSinConexion(!!e.sinConexion);
      setError(e.sinConexion ? 'Sin conexión con el servidor.' : (e.message || 'No se pudo cargar el stock.'));
    } finally {
      setCargando(false);
    }
  }, [lugaresActivo, cargarLugares]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  useEffect(() => {
    if (!lugaresActivo && filtro === 'solo_otro') setFiltro('todos');
  }, [lugaresActivo, filtro]);

  const existenciaPorPtp = useMemo(() => {
    const m = new Map();
    for (const ex of existencias) m.set(ex.idProductoTipoPresentacion, ex);
    return m;
  }, [existencias]);

  const lugarVenta = useMemo(() => lugares.find((l) => l.vende) || null, [lugares]);
  const otrosLugares = useMemo(() => lugares.filter((l) => !l.vende), [lugares]);
  const etiquetaSoloOtro =
    otrosLugares.length === 1
      ? `Sólo en ${otrosLugares[0].nombre}`
      : `Sólo fuera de ${lugarVenta?.nombre || 'Negocio'}`;
  const totalSoloOtro = useMemo(
    () => items.filter((i) => estaSoloEnOtroLugar(existenciaPorPtp.get(i.idProductoTipoPresentacion))).length,
    [items, existenciaPorPtp]
  );

  // Mapa rápido por SKU para el escáner
  const porSku = useMemo(() => {
    const m = new Map();
    for (const it of items) {
      if (it.sku) m.set(String(it.sku).trim().toLowerCase(), it);
    }
    return m;
  }, [items]);

  const sumarEscaneado = useCallback((codigo) => {
    const item = porSku.get(String(codigo || '').trim().toLowerCase());
    reproducirBeepEscaneo(!!item);
    if (!item) {
      avisar.error(`El código ${codigo} no está en el listado de stock`);
      return;
    }
    setContados((prev) => {
      const actual = prev[item.idProductoTipoPresentacion];
      const base = actual !== undefined && actual !== '' ? Number(String(actual).replace(',', '.')) || 0 : 0;
      const nuevo = base + 1;
      avisar(`${item.producto} (${item.presentacion}): ${formatearCantidad(nuevo)}`);
      return { ...prev, [item.idProductoTipoPresentacion]: String(nuevo) };
    });
  }, [porSku]);

  useLector(sumarEscaneado, {
    activo: enConteo && !modalRevisar && !modalBolsa && !itemAjuste && !modalFotos && !modalLugares && !modalDonde && !itemTraslado && !fotoVista,
  });

  const escanearCamara = async () => {
    try {
      const cod = await escanear();
      if (cod) sumarEscaneado(cod);
    } catch (e) {
      avisar.error(`No se pudo usar la cámara: ${e.message || e}`);
    }
  };

  // Ordenar: qué falta primero (y stock más bajo arriba), luego con stock, luego sin control
  const ordenados = useMemo(() => {
    const q = normalizarTexto(busqueda);
    const filtrados = items.filter((it) => {
      if (filtro === 'faltantes' && !it.falta) return false;
      if (filtro === 'sin_control' && it.stock !== null) return false;
      if (filtro === 'solo_otro' && !estaSoloEnOtroLugar(existenciaPorPtp.get(it.idProductoTipoPresentacion))) return false;
      if (!q) return true;
      const texto = normalizarTexto(`${it.producto} ${it.presentacion} ${it.sku || ''}`);
      return texto.includes(q);
    });
    return [...filtrados].sort((a, b) => {
      if (a.falta !== b.falta) return a.falta ? -1 : 1;
      const aCtrl = a.stock !== null;
      const bCtrl = b.stock !== null;
      if (aCtrl !== bCtrl) return aCtrl ? -1 : 1;
      if (a.falta && b.falta && a.stock !== b.stock) return (a.stock ?? 0) - (b.stock ?? 0);
      return a.producto.localeCompare(b.producto, 'es-AR') || a.idProductoTipoPresentacion - b.idProductoTipoPresentacion;
    });
  }, [items, filtro, busqueda, existenciaPorPtp]);

  const totalFaltantes = useMemo(() => items.filter((i) => i.falta).length, [items]);

  // Diferencias acumuladas en el conteo actual
  const diferencias = useMemo(() => {
    const res = [];
    for (const it of items) {
      if (!(it.idProductoTipoPresentacion in contados)) continue;
      const raw = String(contados[it.idProductoTipoPresentacion]).trim();
      const nuevo = raw === '' ? null : Number(raw.replace(',', '.'));
      if (nuevo !== null && (!Number.isFinite(nuevo) || nuevo < 0)) continue;
      if (nuevo === it.stock) continue;
      res.push({
        item: it,
        antes: it.stock,
        contado: nuevo,
        diferencia: Math.round(((nuevo ?? 0) - (it.stock ?? 0)) * 1000) / 1000,
      });
    }
    return res;
  }, [items, contados]);

  const revisarConteo = () => {
    const malo = items.find((it) => {
      const raw = String(contados[it.idProductoTipoPresentacion] ?? '').trim();
      return raw && !(Number(raw.replace(',', '.')) >= 0);
    });
    if (malo) avisar.error(`Revisá la cantidad de ${malo.producto} (${malo.presentacion}): no es un número.`);
    else setModalRevisar(true);
  };

  const guardarConteo = async (e) => {
    e.preventDefault();
    if (!diferencias.length || mandando.current) return;
    mandando.current = true;
    setGuardandoConteo(true);
    try {
      await api.post('/api/stock/conteo', {
        items: diferencias.map((d) => ({
          idProductoTipoPresentacion: d.item.idProductoTipoPresentacion,
          contado: d.contado,
        })),
        nota: notaConteo.trim() || null,
      });
      setModalRevisar(false);
      setEnConteo(false);
      setContados({});
      setNotaConteo('');
      avisar(`Conteo guardado (${diferencias.length} ${diferencias.length === 1 ? 'cambio' : 'cambios'})`);
      cargar();
    } catch (err) {
      avisar.error(err.message || 'No se pudo guardar el conteo');
    } finally {
      mandando.current = false;
      setGuardandoConteo(false);
    }
  };

  // Productos con >= 2 presentaciones para "Abrir bolsa"
  const productosMulti = useMemo(() => {
    const mapa = new Map();
    for (const it of items) {
      if (!mapa.has(it.idProducto)) mapa.set(it.idProducto, { idProducto: it.idProducto, producto: it.producto, presentaciones: [] });
      mapa.get(it.idProducto).presentaciones.push(it);
    }
    return Array.from(mapa.values())
      .filter((p) => p.presentaciones.length >= 2)
      .sort((a, b) => a.producto.localeCompare(b.producto, 'es-AR'));
  }, [items]);

  const prepararAbrirBolsa = (productoInicial = null) => {
    const elegido = productoInicial
      ? productosMulti.find((p) => p.idProducto === productoInicial.idProducto)
      : productosMulti[0];
    if (!elegido) {
      avisar.error('Necesitás un producto con al menos dos presentaciones (ej. bolsa y suelto).');
      return;
    }
    // Sugerir origen = la presentación más grande (por tamaño en nombre o stock > 0), destino = la más chica
    const ordenPres = [...elegido.presentaciones].sort((a, b) => {
      const ta = extraerTamano(a.presentacion)?.valor ?? 0;
      const tb = extraerTamano(b.presentacion)?.valor ?? 0;
      return tb - ta;
    });
    const ori = ordenPres[0];
    const dest = ordenPres[ordenPres.length - 1];
    setBolsaProdId(String(elegido.idProducto));
    setBolsaOrigen(String(ori.idProductoTipoPresentacion));
    setBolsaDestino(String(dest.idProductoTipoPresentacion));
    setBolsaCant('1');
    setBolsaRinde(sugerirRinde(ori.presentacion, dest.presentacion));
    setErrorBolsa('');
    setModalBolsa(true);
  };

  const prodBolsaActual = useMemo(
    () => productosMulti.find((p) => String(p.idProducto) === String(bolsaProdId)) || null,
    [productosMulti, bolsaProdId]
  );

  const alCambiarProductoBolsa = (nuevoProdId) => {
    setBolsaProdId(nuevoProdId);
    const p = productosMulti.find((x) => String(x.idProducto) === String(nuevoProdId));
    if (!p) return;
    const ordenPres = [...p.presentaciones].sort((a, b) => (extraerTamano(b.presentacion)?.valor ?? 0) - (extraerTamano(a.presentacion)?.valor ?? 0));
    const ori = ordenPres[0];
    const dest = ordenPres[ordenPres.length - 1];
    setBolsaOrigen(String(ori.idProductoTipoPresentacion));
    setBolsaDestino(String(dest.idProductoTipoPresentacion));
    setBolsaRinde(sugerirRinde(ori.presentacion, dest.presentacion));
  };

  const alCambiarOrigenODestino = (nuevoOrigen, nuevoDestino) => {
    setBolsaOrigen(nuevoOrigen);
    setBolsaDestino(nuevoDestino);
    if (!prodBolsaActual) return;
    const ori = prodBolsaActual.presentaciones.find((x) => String(x.idProductoTipoPresentacion) === String(nuevoOrigen));
    const dest = prodBolsaActual.presentaciones.find((x) => String(x.idProductoTipoPresentacion) === String(nuevoDestino));
    if (ori && dest) {
      const sug = sugerirRinde(ori.presentacion, dest.presentacion);
      if (sug) setBolsaRinde(sug);
    }
  };

  const confirmarAbrirBolsa = async (e) => {
    e.preventDefault();
    if (mandando.current) return;
    const bolsas = Math.floor(Number(bolsaCant) || 0);
    const rinde = Number(String(bolsaRinde).replace(',', '.'));
    if (bolsas < 1) { setErrorBolsa('Ingresá al menos 1 bolsa.'); return; }
    if (!(rinde > 0)) { setErrorBolsa('El rinde tiene que ser mayor a cero.'); return; }
    if (bolsaOrigen === bolsaDestino) { setErrorBolsa('Elegí dos presentaciones distintas.'); return; }

    mandando.current = true;
    setAbriendoBolsa(true);
    setErrorBolsa('');
    try {
      await api.post('/api/stock/abrir-bolsa', {
        origen: Number(bolsaOrigen),
        destino: Number(bolsaDestino),
        bolsas,
        rinde,
      });
      setModalBolsa(false);
      avisar(`Bolsa abierta: +${formatearCantidad(bolsas * rinde)} en destino`);
      cargar();
    } catch (err) {
      setErrorBolsa(err.message || 'No se pudo abrir la bolsa');
    } finally {
      mandando.current = false;
      setAbriendoBolsa(false);
    }
  };

  const abrirAjuste = (item) => {
    setItemAjuste(item);
    setAjusteMotivo('perdida');
    setAjusteCant('1');
    setAjusteNota('');
    setErrorAjuste('');
  };

  const confirmarAjuste = async (e) => {
    e.preventDefault();
    if (!itemAjuste || mandando.current) return;
    const cantidad = Number(String(ajusteCant).replace(',', '.'));
    if (!(cantidad > 0)) { setErrorAjuste('La cantidad tiene que ser mayor a cero.'); return; }
    mandando.current = true;
    setGuardandoAjuste(true);
    setErrorAjuste('');
    try {
      await api.post(`/api/stock/${itemAjuste.idProductoTipoPresentacion}/ajuste`, {
        cantidad,
        motivo: ajusteMotivo,
        nota: ajusteNota.trim() || null,
      });
      setItemAjuste(null);
      avisar('Ajuste de stock guardado');
      cargar();
    } catch (err) {
      setErrorAjuste(err.message || 'No se pudo ajustar el stock');
    } finally {
      mandando.current = false;
      setGuardandoAjuste(false);
    }
  };

  const pedidoMovs = useRef(0);
  const abrirMovimientos = async (item) => {
    const este = ++pedidoMovs.current;
    setItemMovs(item);
    setMovs([]);
    setCargandoMovs(true);
    try {
      const data = await api.get(`/api/stock/${item.idProductoTipoPresentacion}/movimientos?limite=100`);
      if (este === pedidoMovs.current) setMovs(Array.isArray(data) ? data : []);
    } catch (e) {
      avisar.error(e.message || 'No se pudieron cargar los movimientos');
    } finally {
      if (este === pedidoMovs.current) setCargandoMovs(false);
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      <Encabezado
        titulo="Stock"
        detalle={
          totalFaltantes > 0
            ? `${totalFaltantes} ${totalFaltantes === 1 ? 'presentación en falta' : 'presentaciones en falta'} · ${items.length} en total`
            : `${items.length} presentaciones`
        }
      >
        {enConteo ? (
          <>
            <Boton icono={ScanLine} onClick={escanearCamara}>Escanear</Boton>
            <Boton
              variante="primario"
              icono={ClipboardCheck}
              disabled={diferencias.length === 0}
              onClick={revisarConteo}
            >
              Revisar ({diferencias.length})
            </Boton>
            <Boton onClick={() => { setEnConteo(false); setContados({}); }}>Salir de conteo</Boton>
          </>
        ) : (
          <>
            {lugaresActivo && (
              <>
                <Boton icono={Search} onClick={() => setModalDonde(true)}>
                  ¿Dónde está?
                </Boton>
                <Boton variante="primario" icono={Camera} onClick={() => setModalFotos(true)}>
                  Sacar fotos{estantes.some((e) => e.estado === 'cambio') && ` (${estantes.filter((e) => e.estado === 'cambio').length} ${estantes.filter((e) => e.estado === 'cambio').length === 1 ? 'cambió' : 'cambiaron'})`}
                </Boton>
                {esAdmin && (
                  <Boton icono={MapPin} onClick={() => setModalLugares(true)}>
                    Lugares
                  </Boton>
                )}
              </>
            )}
            <Boton icono={PackageOpen} onClick={() => prepararAbrirBolsa()} disabled={productosMulti.length === 0}>
              Abrir bolsa
            </Boton>
            <Boton variante={lugaresActivo ? 'secundario' : 'primario'} icono={ClipboardCheck} onClick={() => { setEnConteo(true); setContados({}); }}>
              Contar stock
            </Boton>
          </>
        )}
      </Encabezado>

      {/* Filtros y aviso de modo conteo */}
      <div className="shrink-0 px-4 md:px-6 py-2.5 bg-white dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 space-y-2">
        {enConteo && (
          <p className="text-sm font-medium text-brand-800 dark:text-brand-200 bg-brand-50 dark:bg-brand-950/60 border border-brand-200 dark:border-brand-800 rounded-md px-3 py-2">
            Modo conteo activo: escaneá códigos con el lector para sumar de a 1, o escribí la cantidad contada. Al terminar tocá “Revisar” para confirmar las diferencias.
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[13rem]">
            <Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" aria-hidden="true" />
            <input
              type="text"
              aria-label="Buscar producto o código en stock"
              placeholder="Buscar producto, presentación o SKU…"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              className="input-base h-11 !pl-9 !pr-10"
            />
            {busqueda && <BotonIcono icono={X} etiqueta="Limpiar búsqueda" onClick={() => setBusqueda('')} className="absolute right-0 top-0" />}
          </div>
          <div role="group" aria-label="Filtrar stock" className="flex rounded-md border border-slate-400 dark:border-slate-500 overflow-hidden">
            {[
              ['todos', 'Todos'],
              ['faltantes', `Faltantes (${totalFaltantes})`],
              ['sin_control', 'Sin control'],
            ].map(([id, label], i) => (
              <button
                key={id}
                type="button"
                aria-pressed={filtro === id}
                onClick={() => setFiltro(id)}
                className={`min-h-[40px] px-3 text-sm font-medium ${i > 0 ? 'border-l border-slate-300 dark:border-slate-600' : ''} ${
                  filtro === id ? 'bg-brand-700 text-white' : 'hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {lugaresActivo && (
            <button
              type="button"
              aria-pressed={filtro === 'solo_otro'}
              onClick={() => setFiltro((f) => (f === 'solo_otro' ? 'todos' : 'solo_otro'))}
              className={`min-h-[40px] px-3 text-sm font-medium rounded-md border transition-colors ${
                filtro === 'solo_otro'
                  ? 'border-brand-700 bg-brand-700 text-white'
                  : 'border-slate-400 dark:border-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              {etiquetaSoloOtro} ({totalSoloOtro})
            </button>
          )}
        </div>
      </div>

      {/* Listado */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4 md:p-6">
        {cargando ? (
          <Cargando texto="Cargando stock…" />
        ) : error ? (
          <MensajeError onReintentar={cargar}>
            {sinConexion ? 'Sin conexión. Revisá la red y reintentá.' : error}
          </MensajeError>
        ) : ordenados.length === 0 ? (
          <Vacio
            icono={Boxes}
            titulo={filtro === 'faltantes' ? 'No hay faltantes' : 'Nada para mostrar'}
            accion={(filtro !== 'todos' || busqueda) && <Boton onClick={() => { setFiltro('todos'); setBusqueda(''); }}>Ver todo el stock</Boton>}
          />
        ) : (
          <div className="surface-card divide-y divide-slate-200 dark:divide-slate-700 overflow-hidden">
            {ordenados.map((it) => {
              const id = it.idProductoTipoPresentacion;
              const valorContado = id in contados ? contados[id] : (it.stock ?? '');
              const modificado = id in contados;
              return (
                <div
                  key={id}
                  className={`px-3.5 md:px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 ${
                    it.falta ? 'bg-red-50/70 dark:bg-red-950/25' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">{it.producto}</span>
                      <span className="text-sm text-slate-600 dark:text-slate-400">{it.presentacion}</span>
                      {it.falta && (
                        <span className="badge-base bg-red-100 dark:bg-red-950 text-red-800 dark:text-red-200">
                          <AlertTriangle size={12} aria-hidden="true" /> Falta
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                      {it.sku ? `SKU ${it.sku}` : 'Sin código'}
                      {it.stockMinimo != null ? ` · Mínimo ${formatearCantidad(it.stockMinimo)}` : ''}
                    </p>
                    {lugaresActivo && !enConteo && (
                      <FilaLugares
                        existencia={existenciaPorPtp.get(id)}
                        lugarVenta={lugarVenta}
                        onVerFoto={setFotoVista}
                        onTraer={setItemTraslado}
                      />
                    )}
                  </div>

                  {enConteo ? (
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                        Actual: <strong>{it.stock === null ? '—' : formatearCantidad(it.stock)}</strong>
                      </span>
                      <input
                        type="text"
                        inputMode="decimal"
                        aria-label={`Contado para ${it.producto} ${it.presentacion}`}
                        placeholder="Sin control"
                        value={valorContado}
                        onChange={(e) => setContados((prev) => ({ ...prev, [id]: e.target.value }))}
                        className={`input-base h-10 !w-28 text-right tabular-nums ${
                          modificado ? '!border-brand-700 dark:!border-brand-400 font-bold' : ''
                        }`}
                      />
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`font-mono font-bold text-base tabular-nums min-w-[2.5rem] sm:min-w-[4.5rem] text-right mr-1 ${
                          it.falta
                            ? 'text-red-700 dark:text-red-300'
                            : it.stock === null
                              ? 'text-slate-500 dark:text-slate-400 font-normal text-sm'
                              : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {it.stock === null ? 'Sin control' : formatearCantidad(it.stock)}
                      </span>
                      {it.stock !== null && (
                        <BotonIcono
                          icono={SlidersHorizontal}
                          etiqueta={`Ajustar stock de ${it.producto} ${it.presentacion}`}
                          onClick={() => abrirAjuste(it)}
                        />
                      )}
                      <BotonIcono
                        icono={History}
                        etiqueta={`Movimientos de ${it.producto} ${it.presentacion}`}
                        onClick={() => abrirMovimientos(it)}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Revisar diferencias del conteo */}
      <Hoja
        abierta={modalRevisar}
        onCerrar={() => setModalRevisar(false)}
        titulo="Revisar diferencias del conteo"
        ancho="38rem"
        bloqueada={guardandoConteo}
        pie={
          <>
            <Boton onClick={() => setModalRevisar(false)} disabled={guardandoConteo}>Volver</Boton>
            <Boton type="submit" form="form-conteo" variante="primario" ocupado={guardandoConteo}>
              Guardar conteo
            </Boton>
          </>
        }
      >
        <form id="form-conteo" onSubmit={guardarConteo} className="space-y-4">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs uppercase text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700">
                  <th className="text-left pb-2 font-semibold">Producto</th>
                  <th className="text-right pb-2 font-semibold">Antes</th>
                  <th className="text-right pb-2 font-semibold">Contado</th>
                  <th className="text-right pb-2 font-semibold">Dif.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-700 tabular-nums">
                {diferencias.map((d) => (
                  <tr key={d.item.idProductoTipoPresentacion}>
                    <td className="py-2 pr-2">
                      <span className="font-semibold">{d.item.producto}</span>
                      <span className="text-slate-600 dark:text-slate-400"> · {d.item.presentacion}</span>
                    </td>
                    <td className="py-2 text-right">{d.antes === null ? '—' : formatearCantidad(d.antes)}</td>
                    <td className="py-2 text-right font-bold">{d.contado === null ? 'Sin control' : formatearCantidad(d.contado)}</td>
                    <td className={`py-2 text-right font-bold ${d.diferencia < 0 ? 'text-red-700 dark:text-red-300' : 'text-brand-700 dark:text-brand-300'}`}>
                      {d.diferencia > 0 ? `+${formatearCantidad(d.diferencia)}` : formatearCantidad(d.diferencia)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Campo etiqueta="Nota (opcional)">
            <input
              maxLength={200}
              value={notaConteo}
              onChange={(e) => setNotaConteo(e.target.value)}
              placeholder="Ej: conteo semanal del depósito"
            />
          </Campo>
        </form>
      </Hoja>

      {/* Abrir bolsa */}
      <Hoja
        abierta={modalBolsa}
        onCerrar={() => setModalBolsa(false)}
        titulo="Abrir bolsa"
        bloqueada={abriendoBolsa}
        pie={
          <>
            <Boton onClick={() => setModalBolsa(false)} disabled={abriendoBolsa}>Cancelar</Boton>
            <Boton type="submit" form="form-abrir-bolsa" variante="primario" ocupado={abriendoBolsa}>
              Confirmar
            </Boton>
          </>
        }
      >
        <form id="form-abrir-bolsa" onSubmit={confirmarAbrirBolsa} className="space-y-4">
          <Campo etiqueta="Producto">
            <select value={bolsaProdId} onChange={(e) => alCambiarProductoBolsa(e.target.value)}>
              {productosMulti.map((p) => (
                <option key={p.idProducto} value={p.idProducto}>{p.producto}</option>
              ))}
            </select>
          </Campo>

          {prodBolsaActual && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Campo etiqueta="Bolsa que se abre (origen)">
                <select value={bolsaOrigen} onChange={(e) => alCambiarOrigenODestino(e.target.value, bolsaDestino)}>
                  {prodBolsaActual.presentaciones.map((pr) => (
                    <option key={pr.idProductoTipoPresentacion} value={pr.idProductoTipoPresentacion}>
                      {pr.presentacion} (stock: {pr.stock === null ? '—' : formatearCantidad(pr.stock)})
                    </option>
                  ))}
                </select>
              </Campo>
              <Campo etiqueta="Pasa a (destino)">
                <select value={bolsaDestino} onChange={(e) => alCambiarOrigenODestino(bolsaOrigen, e.target.value)}>
                  {prodBolsaActual.presentaciones.map((pr) => (
                    <option key={pr.idProductoTipoPresentacion} value={pr.idProductoTipoPresentacion}>
                      {pr.presentacion} (stock: {pr.stock === null ? '—' : formatearCantidad(pr.stock)})
                    </option>
                  ))}
                </select>
              </Campo>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Campo etiqueta="Cuántas bolsas">
              <input
                type="number"
                min="1"
                step="1"
                inputMode="numeric"
                value={bolsaCant}
                onChange={(e) => setBolsaCant(e.target.value)}
              />
            </Campo>
            <Campo etiqueta="Rinde por bolsa" ayuda="Sugerido según el tamaño">
              <input
                inputMode="decimal"
                value={bolsaRinde}
                onChange={(e) => setBolsaRinde(e.target.value)}
                placeholder="Ej: 15"
              />
            </Campo>
          </div>

          {Number(bolsaCant) > 0 && Number(String(bolsaRinde).replace(',', '.')) > 0 && (
            <p className="text-sm rounded-md bg-slate-100 dark:bg-slate-900 px-3 py-2 tabular-nums">
              Descuenta <strong>{bolsaCant}</strong> del origen y suma{' '}
              <strong>{formatearCantidad(Number(bolsaCant) * Number(String(bolsaRinde).replace(',', '.')))}</strong> al destino.
            </p>
          )}
          {errorBolsa && <MensajeError>{errorBolsa}</MensajeError>}
        </form>
      </Hoja>

      {/* Ajuste rápido */}
      <Hoja
        abierta={!!itemAjuste}
        onCerrar={() => setItemAjuste(null)}
        titulo={itemAjuste ? `Ajustar: ${itemAjuste.producto} (${itemAjuste.presentacion})` : 'Ajustar stock'}
        bloqueada={guardandoAjuste}
        pie={
          <>
            <Boton onClick={() => setItemAjuste(null)} disabled={guardandoAjuste}>Cancelar</Boton>
            <Boton type="submit" form="form-ajuste-stock" variante="primario" ocupado={guardandoAjuste}>
              Guardar ajuste
            </Boton>
          </>
        }
      >
        <form id="form-ajuste-stock" onSubmit={confirmarAjuste} className="space-y-4">
          <div role="group" aria-label="Tipo de ajuste" className="grid grid-cols-2 gap-2">
            {[['perdida', 'Pérdida / rota'], ['ingreso', 'Ingreso manual']].map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={ajusteMotivo === id}
                onClick={() => setAjusteMotivo(id)}
                className={`min-h-[44px] px-3 rounded-md border-2 font-semibold text-sm ${
                  ajusteMotivo === id
                    ? 'border-brand-700 bg-brand-700 text-white'
                    : 'border-slate-300 dark:border-slate-600'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <Campo etiqueta="Cantidad">
            <input data-foco inputMode="decimal" required value={ajusteCant} onChange={(e) => setAjusteCant(e.target.value)} />
          </Campo>
          <Campo etiqueta="Nota (opcional)">
            <input maxLength={200} value={ajusteNota} onChange={(e) => setAjusteNota(e.target.value)} placeholder="Ej: bolsa rota en depósito" />
          </Campo>
          {errorAjuste && <MensajeError>{errorAjuste}</MensajeError>}
        </form>
      </Hoja>

      {/* Movimientos de una presentación */}
      <Hoja
        abierta={!!itemMovs}
        onCerrar={() => setItemMovs(null)}
        titulo={itemMovs ? `${itemMovs.producto} · ${itemMovs.presentacion}` : 'Movimientos'}
        costado
        ancho="32rem"
      >
        {cargandoMovs ? (
          <Cargando texto="Cargando movimientos…" />
        ) : movs.length === 0 ? (
          <Vacio icono={History} titulo="Sin movimientos registrados" />
        ) : (
          <ul className="divide-y divide-slate-200 dark:divide-slate-700">
            {movs.map((m, idx) => (
              <li key={`${m.fecha}-${idx}`} className="py-2.5 flex items-start justify-between gap-3 text-sm">
                <div className="min-w-0">
                  <p className="font-semibold">
                    {MOTIVOS_LABEL[m.motivo] || m.motivo}
                    {m.nroRegistro ? ` #${m.nroRegistro}` : ''}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {formatearFechaHora(m.fecha)}{m.usuario ? ` · ${m.usuario}` : ''}
                  </p>
                  {m.nota && <p className="text-xs text-slate-700 dark:text-slate-300 mt-0.5">{m.nota}</p>}
                </div>
                <span
                  className={`font-mono font-bold tabular-nums shrink-0 ${
                    m.cantidad < 0 ? 'text-red-700 dark:text-red-300' : 'text-brand-700 dark:text-brand-300'
                  }`}
                >
                  {m.cantidad > 0 ? `+${formatearCantidad(m.cantidad)}` : formatearCantidad(m.cantidad)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Hoja>

      {lugaresActivo && (
        <>
          <HojaDondeEsta
            abierta={modalDonde}
            onCerrar={() => setModalDonde(false)}
            onSacarFotos={() => { setModalDonde(false); setModalFotos(true); }}
          />
          <HojaFotosLugar
            abierta={modalFotos}
            onCerrar={() => setModalFotos(false)}
            lugares={lugares}
            estantes={estantes}
            esAdmin={esAdmin}
            onGuardado={cargarLugares}
          />
          <HojaTraerLugar
            abierta={!!itemTraslado}
            onCerrar={() => setItemTraslado(null)}
            item={itemTraslado}
            lugarVenta={lugarVenta}
            onTrasladado={cargarLugares}
          />
          {esAdmin && (
            <HojaAdminLugares
              abierta={modalLugares}
              onCerrar={() => setModalLugares(false)}
              lugares={lugares}
              onActualizado={cargarLugares}
            />
          )}
          <HojaVerFoto
            abierta={!!fotoVista}
            onCerrar={() => setFotoVista(null)}
            info={fotoVista}
          />
        </>
      )}
    </div>
  );
}
