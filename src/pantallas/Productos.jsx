import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  Barcode,
  FileDown,
  Package,
  Percent,
  Plus,
  ScanLine,
  Search,
  SearchX,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import { api, getApiUrl } from '../api';
import { buscarPorCodigo } from '../buscarLocal';
import { useCatalogo } from '../catalogo';
import { useModulos } from '../context/ModulosContext';
import { escanear, useLector } from '../escaner';
import { reproducirBeepEscaneo } from '../formato';
import {
  avisar,
  Boton,
  BotonIcono,
  Cargando,
  Encabezado,
  MensajeError,
  Vacio,
} from '../ui';
import FichaProducto from './productos/FichaProducto';
import { contarFiltros, filtrarProductos } from './productos/helpers';
import ModalAumento from './productos/ModalAumento';
import ModalCodigoDesconocido from './productos/ModalCodigoDesconocido';
import ModalCompletarCodigos from './productos/ModalCompletarCodigos';
import ModalPapelera from './productos/ModalPapelera';
import PlanillaProductos from './productos/PlanillaProductos';

function useEnLinea() {
  const [enLinea, setEnLinea] = useState(
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  useEffect(() => {
    const si = () => setEnLinea(true);
    const no = () => setEnLinea(false);
    window.addEventListener('online', si);
    window.addEventListener('offline', no);
    return () => {
      window.removeEventListener('online', si);
      window.removeEventListener('offline', no);
    };
  }, []);
  return enLinea;
}

export default function Productos() {
  const { productos, categorias, presentaciones, cargando, desactualizado, refrescar } =
    useCatalogo();
  const { activo } = useModulos();
  const verCostos = activo('costos');
  const verStock = activo('stock');
  const enLinea = useEnLinea();
  const soloLectura = !enLinea;

  const [texto, setTexto] = useState('');
  const [codCategoria, setCodCategoria] = useState('');
  const [filtroRapido, setFiltroRapido] = useState(null);
  const [seleccionados, setSeleccionados] = useState(() => new Set());
  const consulta = useDeferredValue(texto);

  // Datos extra de módulos opcionales (costos y stock mínimo)
  const [costosMap, setCostosMap] = useState(() => new Map());
  const [stockMap, setStockMap] = useState(() => new Map());

  // Ventanas / modos
  const [ficha, setFicha] = useState(null); // { producto, duplicarDe, codigoInicial, focoSku } | null
  const [modalAumento, setModalAumento] = useState(false);
  const [modalPapelera, setModalPapelera] = useState(false);
  const [modalCompletar, setModalCompletar] = useState(false);
  const [codigoDesconocido, setCodigoDesconocido] = useState('');
  const [generandoPdf, setGenerandoPdf] = useState(false);

  const buscadorRef = useRef(null);

  const cargarExtras = useCallback(async () => {
    if (verCostos) {
      try {
        const raw = await api.get('/api/costos');
        if (raw && typeof raw === 'object') {
          const mapa = new Map();
          for (const [k, v] of Object.entries(raw)) {
            if (v !== null && v !== undefined) mapa.set(Number(k), Number(v));
          }
          setCostosMap(mapa);
        }
      } catch {
        // Módulo apagado o sin conexión
      }
    } else {
      setCostosMap(new Map());
    }

    if (verStock) {
      try {
        const lista = await api.get('/api/stock');
        if (Array.isArray(lista)) {
          setStockMap(new Map(lista.map((s) => [s.idProductoTipoPresentacion, s])));
        }
      } catch {
        // Módulo apagado o sin conexión
      }
    } else {
      setStockMap(new Map());
    }
  }, [verCostos, verStock]);

  useEffect(() => {
    cargarExtras();
  }, [cargarExtras, productos.length]);

  const refrescarTodo = useCallback(async () => {
    await Promise.all([refrescar({ trasCambio: true }), cargarExtras()]);
  }, [refrescar, cargarExtras]);

  // Atajo F2 para enfocar el buscador
  useEffect(() => {
    const alTeclear = (e) => {
      if (e.key === 'F2') {
        e.preventDefault();
        buscadorRef.current?.focus();
        buscadorRef.current?.select();
      }
    };
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  }, []);

  const conteos = useMemo(
    () => contarFiltros(productos, costosMap, verCostos),
    [productos, costosMap, verCostos]
  );

  const filtrados = useMemo(
    () =>
      filtrarProductos(productos, {
        texto: consulta,
        filtroRapido,
        codCategoria: codCategoria || null,
        costosMap,
      }),
    [productos, consulta, filtroRapido, codCategoria, costosMap]
  );

  const totalPresentaciones = useMemo(
    () => productos.reduce((acc, p) => acc + (p.presentaciones?.length || 0), 0),
    [productos]
  );

  const sinCodigoPresentaciones = useMemo(
    () =>
      productos.reduce(
        (acc, p) =>
          acc + (p.presentaciones || []).filter((ptp) => !String(ptp.sku || '').trim()).length,
        0
      ),
    [productos]
  );

  // Manejo de escaneo por lector USB/Bluetooth o cámara
  const procesarCodigoEscaneado = useCallback(
    (codigo) => {
      const limpio = String(codigo || '').trim();
      if (!limpio) return;
      const hallado = buscarPorCodigo(productos, limpio);
      if (hallado) {
        reproducirBeepEscaneo(true);
        setFicha({
          producto: hallado.producto,
          duplicarDe: null,
          codigoInicial: '',
          focoSku: hallado.presentacion?.sku || limpio,
        });
      } else {
        reproducirBeepEscaneo(false);
        if (soloLectura) {
          avisar.error(`El código ${limpio} no existe. Sin conexión no se pueden crear productos.`);
        } else {
          setCodigoDesconocido(limpio);
        }
      }
    },
    [productos, soloLectura]
  );

  const hayModalAbierto = Boolean(
    ficha || modalAumento || modalPapelera || modalCompletar || codigoDesconocido
  );
  useLector(procesarCodigoEscaneado, { activo: !hayModalAbierto });

  const escanearConCamara = async () => {
    try {
      const codigo = await escanear();
      if (codigo) procesarCodigoEscaneado(codigo);
    } catch (e) {
      avisar.error(`No se pudo usar la cámara: ${e.message || e}`);
    }
  };

  // Edición en celda (PATCH)
  const editarCelda = async (producto, presentacion, cambios) => {
    await api.patch(
      `/api/productos/${producto.id}/presentaciones/${presentacion.codTipoPresentacion}`,
      cambios
    );
    refrescarTodo(); // sin esperar: la celda ya muestra lo guardado y se sigue tipeando
  };

  // Baja directa sin ventana de confirmación + aviso con "Deshacer"
  const darDeBaja = async (producto) => {
    if (soloLectura) return;
    try {
      await api.delete(`/api/productos/${producto.id}`);
      setSeleccionados((prev) => {
        if (!prev.has(producto.id)) return prev;
        const next = new Set(prev);
        next.delete(producto.id);
        return next;
      });
      await refrescarTodo();
      avisar(`«${producto.nombre}» fue dado de baja`, {
        accion: 'Deshacer',
        onAccion: async () => {
          try {
            await api.post(`/api/productos/${producto.id}/restaurar`, {});
            await refrescarTodo();
            avisar(`«${producto.nombre}» restaurado`);
          } catch (e) {
            avisar.error(e.message || 'No se pudo restaurar el producto.');
          }
        },
      });
    } catch (e) {
      avisar.error(e.message || 'No se pudo dar de baja el producto.');
    }
  };

  const descargarEtiquetas = async () => {
    setGenerandoPdf(true);
    try {
      const token = localStorage.getItem('TAKANA_TOKEN');
      const respuesta = await fetch(`${getApiUrl()}/api/productos/etiquetas-internas.pdf`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!respuesta.ok) throw new Error(`No se pudo generar el PDF (HTTP ${respuesta.status})`);
      const url = URL.createObjectURL(await respuesta.blob());
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = 'etiquetas-codigos-internos.pdf';
      document.body.appendChild(enlace);
      enlace.click();
      enlace.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      await refrescar();
    } catch (e) {
      avisar.error(e.message || 'No se pudieron generar las etiquetas.');
    } finally {
      setGenerandoPdf(false);
    }
  };

  const toggleSeleccion = (id) => {
    setSeleccionados((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleTodos = () => {
    const todos = filtrados.length > 0 && filtrados.every((p) => seleccionados.has(p.id));
    if (todos) {
      setSeleccionados((prev) => {
        const next = new Set(prev);
        filtrados.forEach((p) => next.delete(p.id));
        return next;
      });
    } else {
      setSeleccionados((prev) => {
        const next = new Set(prev);
        filtrados.forEach((p) => next.add(p.id));
        return next;
      });
    }
  };

  const chipsFiltro = [
    { id: null, texto: 'Todos', cuenta: conteos.todos },
    { id: 'sinCodigo', texto: 'Sin código', cuenta: conteos.sinCodigo },
    { id: 'sinPrecio', texto: 'Sin precio', cuenta: conteos.sinPrecio },
    { id: 'sinCategoria', texto: 'Sin categoría', cuenta: conteos.sinCategoria },
    { id: 'sinFoto', texto: 'Sin foto', cuenta: conteos.sinFoto },
    ...(verCostos ? [{ id: 'sinCosto', texto: 'Sin costo', cuenta: conteos.sinCosto }] : []),
  ];

  const hayFiltrosActivos = Boolean(texto.trim() || codCategoria || filtroRapido);

  return (
    <div className="flex flex-col h-full min-h-0">
      <Encabezado
        titulo="Productos"
        detalle={`${productos.length} productos · ${totalPresentaciones} presentaciones`}
      >
        <Boton
          variante="secundario"
          icono={Percent}
          disabled={soloLectura || productos.length === 0}
          onClick={() => setModalAumento(true)}
          aria-label={seleccionados.size > 0 ? `Aumento de precios a ${seleccionados.size} productos` : 'Aumento de precios'}
          className="!min-h-[38px] md:!min-h-[44px] !px-2.5 md:!px-3 text-xs sm:text-sm"
        >
          <span><span className="hidden sm:inline">Aumento</span>{seleccionados.size > 0 && ` (${seleccionados.size})`}</span>
        </Boton>
        <Boton
          variante="secundario"
          icono={Barcode}
          disabled={soloLectura || sinCodigoPresentaciones === 0}
          onClick={() => setModalCompletar(true)}
          title="Cargar códigos de barras faltantes uno por uno"
          aria-label={`Completar códigos: faltan ${sinCodigoPresentaciones}`}
          className="!min-h-[38px] md:!min-h-[44px] !px-2.5 md:!px-3 text-xs sm:text-sm"
        >
          <span className="hidden lg:inline">Completar códigos</span>
          <span className="hidden sm:inline lg:hidden">Códigos</span>
          {sinCodigoPresentaciones > 0 && (
            <span className="px-1.5 py-0.5 rounded-full text-xs font-bold bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-100 tabular-nums">
              {sinCodigoPresentaciones}
            </span>
          )}
        </Boton>
        <Boton
          variante="secundario"
          icono={FileDown}
          ocupado={generandoPdf}
          disabled={soloLectura}
          onClick={descargarEtiquetas}
          title="Descargar PDF de etiquetas con códigos internos"
          className="hidden sm:inline-flex !min-h-[38px] md:!min-h-[44px] !px-2.5 md:!px-3 text-xs sm:text-sm"
        >
          <span className="hidden xl:inline">Etiquetas PDF</span>
          <span className="xl:hidden">PDF</span>
        </Boton>
        <Boton
          variante="secundario"
          icono={Trash2}
          disabled={soloLectura}
          onClick={() => setModalPapelera(true)}
          aria-label="Papelera"
          className="!min-h-[38px] md:!min-h-[44px] !px-2.5 md:!px-3 text-xs sm:text-sm"
        >
          <span className="hidden sm:inline">Papelera</span>
        </Boton>
        <Boton
          variante="primario"
          icono={Plus}
          disabled={soloLectura}
          onClick={() =>
            setFicha({ producto: null, duplicarDe: null, codigoInicial: '', focoSku: null })
          }
          className="!min-h-[38px] md:!min-h-[44px] !px-3 md:!px-4 text-sm"
        >
          <span>Nuevo</span>
        </Boton>
      </Encabezado>

      {/* Aviso de modo sin conexión (solo lectura) */}
      {soloLectura && (
        <div
          role="status"
          className="shrink-0 flex items-center gap-2.5 px-4 md:px-6 py-2 bg-slate-200 dark:bg-slate-800 border-b border-slate-300 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-200"
        >
          <WifiOff size={16} className="shrink-0" aria-hidden="true" />
          <span>
            Sin conexión: podés consultar todos los productos, pero para crear, editar o dar de
            baja necesitás internet.
          </span>
        </div>
      )}

      {/* Buscador + categoría + chips de filtros con contador */}
      <div className="shrink-0 px-3 md:px-6 pt-2.5 pb-2 bg-white dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 space-y-2">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <div className="relative flex-1 min-w-0">
              <Search
                size={18}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400 pointer-events-none"
                aria-hidden="true"
              />
              <input
                ref={buscadorRef}
                type="text"
                autoComplete="off"
                aria-label="Buscar producto por nombre, tamaño o código"
                placeholder="Buscar por nombre, tamaño o código (F2)…"
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && texto.trim()) {
                    const hallado = buscarPorCodigo(productos, texto.trim());
                    if (hallado) {
                      e.preventDefault();
                      procesarCodigoEscaneado(texto.trim());
                    }
                  }
                }}
                className="input-base h-11 pl-10 pr-11"
              />
              {texto && (
                <BotonIcono
                  icono={X}
                  etiqueta="Borrar búsqueda"
                  onClick={() => {
                    setTexto('');
                    buscadorRef.current?.focus();
                  }}
                  className="absolute right-0 top-0"
                />
              )}
            </div>

            <Boton
              variante="secundario"
              icono={ScanLine}
              onClick={escanearConCamara}
              aria-label="Escanear código con cámara"
              className="!px-3 shrink-0 sm:order-3"
            >
              <span className="hidden md:inline">Escanear</span>
            </Boton>
          </div>

          <select
            aria-label="Filtrar por categoría"
            value={codCategoria}
            onChange={(e) => setCodCategoria(e.target.value)}
            className="input-base h-11 w-full sm:w-52 shrink-0"
          >
            <option value="">Todas las categorías</option>
            {categorias.map((c) => (
              <option key={c.codCategoria} value={c.codCategoria}>
                {c.nombreCategoria}
              </option>
            ))}
          </select>
        </div>

        <div
          role="group"
          aria-label="Filtros rápidos"
          className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] pb-0.5"
        >
          {chipsFiltro.map((f) => {
            const activoChip = filtroRapido === f.id;
            return (
              <button
                key={String(f.id)}
                type="button"
                aria-pressed={activoChip}
                onClick={() => setFiltroRapido(activoChip && f.id !== null ? null : f.id)}
                className={`shrink-0 min-h-[34px] px-3 rounded-full text-xs sm:text-sm font-medium whitespace-nowrap inline-flex items-center gap-1.5 transition-colors ${
                  activoChip
                    ? 'bg-brand-700 text-white dark:bg-brand-300 dark:text-tinta'
                    : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-600'
                }`}
              >
                <span>{f.texto}</span>
                <span
                  className={`tabular-nums text-xs ${
                    activoChip ? 'opacity-90' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {f.cuenta}
                </span>
              </button>
            );
          })}

          {seleccionados.size > 0 && (
            <button
              type="button"
              onClick={() => setSeleccionados(new Set())}
              className="ml-auto shrink-0 text-xs font-semibold text-brand-700 dark:text-brand-300 hover:underline px-2"
            >
              Limpiar selección ({seleccionados.size})
            </button>
          )}
        </div>
      </div>

      {/* Cuerpo principal */}
      {cargando && productos.length === 0 ? (
        <Cargando texto="Cargando productos…" />
      ) : !productos.length && desactualizado ? (
        <div className="p-4 md:p-6">
          <MensajeError onReintentar={refrescarTodo}>
            No se pudieron cargar los productos. Revisá tu conexión e intentá de nuevo.
          </MensajeError>
        </div>
      ) : !productos.length ? (
        <Vacio
          icono={Package}
          titulo="Todavía no hay productos cargados"
          accion={
            !soloLectura && (
              <Boton
                variante="primario"
                icono={Plus}
                onClick={() =>
                  setFicha({ producto: null, duplicarDe: null, codigoInicial: '', focoSku: null })
                }
              >
                Cargar el primer producto
              </Boton>
            )
          }
        >
          Empezá cargando tus alimentos y presentaciones para vender desde el mostrador.
        </Vacio>
      ) : filtrados.length === 0 ? (
        <Vacio
          icono={SearchX}
          titulo="No hay productos con esos filtros"
          accion={
            hayFiltrosActivos && (
              <Boton
                onClick={() => {
                  setTexto('');
                  setCodCategoria('');
                  setFiltroRapido(null);
                }}
              >
                Limpiar filtros
              </Boton>
            )
          }
        >
          Probá borrando la búsqueda o cambiando el filtro seleccionado.
        </Vacio>
      ) : (
        <PlanillaProductos
          productos={filtrados}
          categorias={categorias}
          costosMap={costosMap}
          stockMap={stockMap}
          verCostos={verCostos}
          verStock={verStock}
          seleccionados={seleccionados}
          onToggleSeleccion={toggleSeleccion}
          onToggleTodos={toggleTodos}
          onEditarCelda={editarCelda}
          onAbrirFicha={(prod) =>
            setFicha({ producto: prod, duplicarDe: null, codigoInicial: '', focoSku: null })
          }
          onDuplicar={(prod) =>
            setFicha({ producto: null, duplicarDe: prod, codigoInicial: '', focoSku: null })
          }
          onBaja={darDeBaja}
          soloLectura={soloLectura}
        />
      )}

      {/* Modales y hojas */}
      <FichaProducto
        abierta={Boolean(ficha)}
        producto={ficha?.producto || null}
        duplicarDe={ficha?.duplicarDe || null}
        codigoInicial={ficha?.codigoInicial || ''}
        focoSku={ficha?.focoSku || null}
        productos={productos}
        categorias={categorias}
        presentaciones={presentaciones}
        costosMap={costosMap}
        stockMap={stockMap}
        verCostos={verCostos}
        verStock={verStock}
        soloLectura={soloLectura}
        onCerrar={() => setFicha(null)}
        onGuardado={refrescarTodo}
        onAbrirExistente={(prod) =>
          setFicha({ producto: prod, duplicarDe: null, codigoInicial: '', focoSku: null })
        }
        onDuplicar={(prod) =>
          setFicha({ producto: null, duplicarDe: prod, codigoInicial: '', focoSku: null })
        }
        onBaja={darDeBaja}
        onRefrescarCatalogo={refrescar}
      />

      <ModalAumento
        abierta={modalAumento}
        onCerrar={() => setModalAumento(false)}
        productosFiltrados={filtrados}
        seleccionados={seleccionados}
        totalProductos={productos.length}
        onAplicado={refrescarTodo}
      />

      <ModalPapelera
        abierta={modalPapelera}
        onCerrar={() => setModalPapelera(false)}
        onRestaurado={refrescarTodo}
        soloLectura={soloLectura}
      />

      <ModalCompletarCodigos
        abierta={modalCompletar}
        onCerrar={() => setModalCompletar(false)}
        productos={productos}
        onActualizado={refrescarTodo}
      />

      <ModalCodigoDesconocido
        codigo={codigoDesconocido}
        onCerrar={() => setCodigoDesconocido('')}
        productos={productos}
        onCrearNuevo={(cod) => {
          setCodigoDesconocido('');
          setFicha({ producto: null, duplicarDe: null, codigoInicial: cod, focoSku: null });
        }}
        onAsignado={refrescarTodo}
      />
    </div>
  );
}
