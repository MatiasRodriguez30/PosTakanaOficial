import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AlertCircle, Check, Copy, Pencil, Trash2 } from 'lucide-react';
import { getApiUrl } from '../../api';
import { formatearCantidad, formatearPesos, redondearCentavos } from '../../formato';
import { avisar, Precio } from '../../ui';
import {
  construirFilasPlanilla,
  errorDeNumero,
  nombreCategoriaDe,
  nombrePresentacion,
  ordenarPresentaciones,
  parsearNumeroEntrada,
} from './helpers';
import {
  formatearPesosLimpio,
  formatearPorcentaje,
  formatearRecargoEditable,
  leerPasoRedondeo,
  parsearRecargoEntrada,
  precioConRecargo,
  recargoDe,
} from './recargo';

const formatearEditable = (valor, tipo) => {
  if (valor === null || valor === undefined || valor === '') return '';
  if (tipo === 'texto') return String(valor);
  const num = Number(valor);
  if (!Number.isFinite(num)) return '';
  return String(num).replace('.', ',');
};

function CeldaEditable({
  filaIdx,
  colIdx,
  valor: valorServidor,
  tipo = 'numero', // 'precio' | 'numero' | 'texto'
  etiqueta,
  placeholder = '—',
  deshabilitada = false,
  onGuardar,
  onNavegar,
}) {
  const [editando, setEditando] = useState(false);
  const [borrador, setBorrador] = useState('');
  const [estado, setEstado] = useState('reposo'); // 'reposo' | 'guardando' | 'guardado' | 'error'
  const [mensajeError, setMensajeError] = useState('');
  const botonRef = useRef(null);
  const inputRef = useRef(null);
  const timerOkRef = useRef(null);
  const cancelarRef = useRef(false);
  const seleccionarRef = useRef(false);
  const guardandoRef = useRef(false); // al bloquearse, el campo dispara blur: sin esto guarda dos veces
  // Lo recién guardado se muestra ya, mientras el catálogo se refresca por detrás.
  const [recien, setRecien] = useState(undefined);
  useEffect(() => setRecien(undefined), [valorServidor]);
  const valor = recien === undefined ? valorServidor : recien;

  useEffect(() => () => clearTimeout(timerOkRef.current), []);

  const iniciarEdicion = (textoInicial = null) => {
    if (deshabilitada) return;
    cancelarRef.current = false;
    setMensajeError('');
    setEstado('reposo');
    setBorrador(textoInicial !== null ? textoInicial : formatearEditable(valor, tipo));
    seleccionarRef.current = textoInicial === null;
    setEditando(true);
  };

  // Enfoca antes de pintar: si no, escribiendo rápido se pierde una tecla.
  useLayoutEffect(() => {
    if (!editando || !inputRef.current) return;
    inputRef.current.focus();
    if (seleccionarRef.current) inputRef.current.select();
  }, [editando]);

  const confirmar = async (siguienteMov = null, porBlur = false) => {
    if (guardandoRef.current || (porBlur && estado === 'error')) return;
    if (cancelarRef.current) {
      cancelarRef.current = false;
      return;
    }

    const originalFormateado = formatearEditable(valor, tipo);
    const limpio = borrador.trim();

    if (limpio === originalFormateado && estado !== 'error') {
      setEditando(false);
      if (siguienteMov) onNavegar(filaIdx, colIdx, siguienteMov);
      return;
    }

    let valorEnviar;
    if (tipo === 'texto') {
      valorEnviar = limpio || null;
    } else {
      if (!limpio) {
        if (tipo === 'precio') {
          setEstado('error');
          setMensajeError('Ingresá un precio');
          return;
        }
        valorEnviar = null;
      } else {
        const parsed = parsearNumeroEntrada(limpio);
        const malo = errorDeNumero(parsed);
        if (malo) {
          setEstado('error');
          setMensajeError(malo);
          return;
        }
        valorEnviar = parsed;
      }
    }

    guardandoRef.current = true;
    setEstado('guardando');
    setMensajeError('');
    try {
      await onGuardar(valorEnviar);
      setRecien(valorEnviar);
      setEditando(false);
      setEstado('guardado');
      clearTimeout(timerOkRef.current);
      timerOkRef.current = setTimeout(() => setEstado('reposo'), 1600);
      if (siguienteMov) {
        onNavegar(filaIdx, colIdx, siguienteMov);
      } else if (!porBlur) {
        requestAnimationFrame(() => botonRef.current?.focus());
      }
    } catch (e) {
      // Mantiene lo escrito en el input para que no se pierda y muestra el error claro
      setEstado('error');
      setMensajeError(e?.message || 'No se pudo guardar');
      if (!porBlur) requestAnimationFrame(() => inputRef.current?.focus());
    } finally {
      guardandoRef.current = false;
    }
  };

  const handleKeyDownInput = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      cancelarRef.current = true;
      setEditando(false);
      setEstado('reposo');
      setMensajeError('');
      requestAnimationFrame(() => botonRef.current?.focus());
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      confirmar('abajo');
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      confirmar(e.shiftKey ? 'izquierda' : 'derecha');
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      confirmar('abajo');
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      confirmar('arriba');
    }
  };

  const handleKeyDownBoton = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      iniciarEdicion();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      onNavegar(filaIdx, colIdx, 'abajo');
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      onNavegar(filaIdx, colIdx, 'arriba');
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      onNavegar(filaIdx, colIdx, 'derecha');
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      onNavegar(filaIdx, colIdx, 'izquierda');
    } else if (
      !deshabilitada &&
      e.key.length === 1 &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      e.key !== ' '
    ) {
      e.preventDefault();
      iniciarEdicion(e.key);
    }
  };

  if (editando) {
    return (
      <div className="min-w-0">
        <div className="relative flex items-center">
          <input
            ref={inputRef}
            type="text"
            inputMode={tipo === 'texto' ? 'text' : 'decimal'}
            aria-label={etiqueta}
            aria-invalid={estado === 'error' ? true : undefined}
            aria-busy={estado === 'guardando' ? true : undefined}
            readOnly={estado === 'guardando'}
            data-lector-propio
            value={borrador}
            onChange={(e) => {
              setBorrador(e.target.value);
              if (estado === 'error') {
                setEstado('reposo');
                setMensajeError('');
              }
            }}
            onKeyDown={handleKeyDownInput}
            onBlur={() => confirmar(null, true)}
            className={`w-full h-9 px-2 rounded border text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-50 focus:outline-none focus:ring-2 ${
              tipo === 'texto' ? 'font-mono' : 'text-right tabular-nums'
            } ${
              estado === 'error'
                ? 'border-red-700 dark:border-red-400 focus:ring-red-600/30'
                : 'border-brand-700 dark:border-etiqueta-400 focus:ring-brand-700/30 dark:focus:ring-etiqueta-400/30'
            }`}
          />
          {estado === 'guardando' && (
            <span
              aria-label="Guardando"
              className="absolute right-2 w-3.5 h-3.5 rounded-full border-2 border-brand-700 dark:border-etiqueta-400 border-t-transparent animate-spin"
            />
          )}
        </div>
        {estado === 'error' && mensajeError && (
          <p
            role="alert"
            className="mt-1 text-xs font-medium text-red-700 dark:text-red-300 flex items-start gap-1 leading-tight"
          >
            <AlertCircle size={13} className="shrink-0 mt-0.5" aria-hidden="true" />
            <span>{mensajeError}</span>
          </p>
        )}
      </div>
    );
  }

  const tieneValor = valor !== null && valor !== undefined && valor !== '';
  const contenido = () => {
    if (tipo === 'precio') {
      return Number(valor) > 0 ? (
        <Precio valor={valor} className="text-[15px]" />
      ) : (
        <span className="text-xs font-medium text-red-700 dark:text-red-300">Sin precio</span>
      );
    }
    if (tipo === 'texto') {
      return tieneValor ? (
        <span className="font-mono text-[13px] text-slate-800 dark:text-slate-200 truncate">{valor}</span>
      ) : (
        <span className="text-xs text-slate-500 dark:text-slate-400 italic">{placeholder}</span>
      );
    }
    return tieneValor ? (
      <span className="tabular-nums text-sm text-slate-800 dark:text-slate-200">
        {etiqueta.toLowerCase().includes('costo') ? formatearPesos(valor) : formatearCantidad(valor)}
      </span>
    ) : (
      <span className="text-xs text-slate-500 dark:text-slate-400">{placeholder}</span>
    );
  };

  return (
    <button
      ref={botonRef}
      type="button"
      data-celda={`${filaIdx}:${colIdx}`}
      disabled={deshabilitada}
      onClick={() => iniciarEdicion()}
      onKeyDown={handleKeyDownBoton}
      className={`w-full min-h-[36px] px-2 py-1 rounded flex items-center gap-1.5 transition-colors border border-transparent ${
        tipo === 'texto' ? 'justify-start text-left' : 'justify-end text-right'
      } ${
        deshabilitada
          ? 'cursor-default'
          : 'hover:bg-slate-100 dark:hover:bg-slate-700/70 hover:border-slate-300 dark:hover:border-slate-600'
      } ${estado === 'guardado' ? 'bg-brand-50 dark:bg-brand-950/50 border-brand-400 dark:border-brand-600' : ''}`}
    >
      <span className="sr-only">{etiqueta}: </span>
      {contenido()}
      {estado === 'guardado' && (
        <Check size={14} className="shrink-0 text-brand-700 dark:text-brand-300" aria-label="Guardado" />
      )}
    </button>
  );
}

function CeldaRecargo({
  filaIdx,
  colIdx,
  precio,
  costo,
  etiqueta,
  deshabilitada = false,
  onGuardarPrecio,
  onNavegar,
}) {
  const [editando, setEditando] = useState(false);
  const [borrador, setBorrador] = useState('');
  const [estado, setEstado] = useState('reposo'); // 'reposo' | 'guardando' | 'guardado' | 'error'
  const [mensajeError, setMensajeError] = useState('');
  const [avisoSinCosto, setAvisoSinCosto] = useState(false);
  const botonRef = useRef(null);
  const inputRef = useRef(null);
  const timerOkRef = useRef(null);
  const cancelarRef = useRef(false);
  const seleccionarRef = useRef(false);
  const guardandoRef = useRef(false);

  useEffect(() => () => clearTimeout(timerOkRef.current), []);

  const costoNum = Number(costo);
  const tieneCosto = costo !== null && costo !== undefined && Number.isFinite(costoNum) && costoNum > 0;
  const precioNum = Number(precio);
  const recargoReal = tieneCosto ? recargoDe(precioNum, costoNum) : null;
  const ganancia = tieneCosto && Number.isFinite(precioNum) && precioNum > 0 ? redondearCentavos(precioNum - costoNum) : null;

  useEffect(() => {
    if (tieneCosto) setAvisoSinCosto(false);
  }, [tieneCosto]);

  const iniciarEdicion = (textoInicial = null) => {
    if (deshabilitada) return;
    if (!tieneCosto) {
      setAvisoSinCosto(true);
      return;
    }
    cancelarRef.current = false;
    setMensajeError('');
    setEstado('reposo');
    const actual = recargoReal !== null ? formatearRecargoEditable(recargoReal) : '';
    setBorrador(textoInicial !== null ? textoInicial : actual);
    seleccionarRef.current = textoInicial === null;
    setEditando(true);
  };

  useLayoutEffect(() => {
    if (!editando || !inputRef.current) return;
    inputRef.current.focus();
    if (seleccionarRef.current) inputRef.current.select();
  }, [editando]);

  const confirmar = async (siguienteMov = null, porBlur = false) => {
    if (guardandoRef.current || (porBlur && estado === 'error')) return;
    if (cancelarRef.current) {
      cancelarRef.current = false;
      return;
    }

    const originalFormateado = recargoReal !== null ? formatearRecargoEditable(recargoReal) : '';
    const limpio = borrador.trim();

    if (limpio === originalFormateado && estado !== 'error') {
      setEditando(false);
      if (siguienteMov) onNavegar(filaIdx, colIdx, siguienteMov);
      return;
    }

    if (!limpio) {
      setEstado('error');
      setMensajeError('Ingresá un recargo');
      return;
    }

    const pct = parsearRecargoEntrada(limpio);
    if (!Number.isFinite(pct)) {
      setEstado('error');
      setMensajeError('Número inválido');
      return;
    }

    const paso = leerPasoRedondeo();
    const nuevoPrecio = precioConRecargo(costoNum, pct, paso);
    const malo = errorDeNumero(nuevoPrecio);
    if (malo) {
      setEstado('error');
      setMensajeError(malo);
      return;
    }

    guardandoRef.current = true;
    setEstado('guardando');
    setMensajeError('');
    try {
      await onGuardarPrecio(nuevoPrecio);
      setEditando(false);
      setEstado('guardado');
      avisar(
        nuevoPrecio < costoNum
          ? `Precio: ${formatearPesosLimpio(nuevoPrecio)} (bajo costo)`
          : `Precio: ${formatearPesosLimpio(nuevoPrecio)}`
      );
      clearTimeout(timerOkRef.current);
      timerOkRef.current = setTimeout(() => setEstado('reposo'), 1600);
      if (siguienteMov) {
        onNavegar(filaIdx, colIdx, siguienteMov);
      } else if (!porBlur) {
        requestAnimationFrame(() => botonRef.current?.focus());
      }
    } catch (e) {
      setEstado('error');
      setMensajeError(e?.message || 'No se pudo guardar');
      if (!porBlur) requestAnimationFrame(() => inputRef.current?.focus());
    } finally {
      guardandoRef.current = false;
    }
  };

  const handleKeyDownInput = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      cancelarRef.current = true;
      setEditando(false);
      setEstado('reposo');
      setMensajeError('');
      requestAnimationFrame(() => botonRef.current?.focus());
      return;
    }
    if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault();
      confirmar('abajo');
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      confirmar(e.shiftKey ? 'izquierda' : 'derecha');
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      confirmar('arriba');
    }
  };

  const handleKeyDownBoton = (e) => {
    if (e.key === 'Escape' && avisoSinCosto) {
      e.preventDefault();
      setAvisoSinCosto(false);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      iniciarEdicion();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      onNavegar(filaIdx, colIdx, 'abajo');
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      onNavegar(filaIdx, colIdx, 'arriba');
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      onNavegar(filaIdx, colIdx, 'derecha');
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      onNavegar(filaIdx, colIdx, 'izquierda');
    } else if (
      !deshabilitada &&
      e.key.length === 1 &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      e.key !== ' '
    ) {
      e.preventDefault();
      iniciarEdicion(e.key);
    }
  };

  if (editando) {
    return (
      <div className="min-w-0">
        <div className="relative flex items-center">
          <input
            ref={inputRef}
            type="text"
            inputMode="decimal"
            aria-label={etiqueta}
            aria-invalid={estado === 'error' ? true : undefined}
            aria-busy={estado === 'guardando' ? true : undefined}
            readOnly={estado === 'guardando'}
            data-lector-propio
            value={borrador}
            onChange={(e) => {
              setBorrador(e.target.value);
              if (estado === 'error') {
                setEstado('reposo');
                setMensajeError('');
              }
            }}
            onKeyDown={handleKeyDownInput}
            onBlur={() => confirmar(null, true)}
            className={`w-full h-9 pl-2 pr-6 rounded border text-sm text-right tabular-nums bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-50 focus:outline-none focus:ring-2 ${
              estado === 'error'
                ? 'border-red-700 dark:border-red-400 focus:ring-red-600/30'
                : 'border-brand-700 dark:border-etiqueta-400 focus:ring-brand-700/30 dark:focus:ring-etiqueta-400/30'
            }`}
          />
          {estado === 'guardando' ? (
            <span
              aria-label="Guardando"
              className="absolute right-1.5 w-3.5 h-3.5 rounded-full border-2 border-brand-700 dark:border-etiqueta-400 border-t-transparent animate-spin"
            />
          ) : (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute right-2 text-xs font-semibold text-slate-500 dark:text-slate-400"
            >
              %
            </span>
          )}
        </div>
        {estado === 'error' && mensajeError && (
          <p
            role="alert"
            className="mt-1 text-xs font-medium text-red-700 dark:text-red-300 flex items-start gap-1 leading-tight"
          >
            <AlertCircle size={13} className="shrink-0 mt-0.5" aria-hidden="true" />
            <span>{mensajeError}</span>
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="min-w-0">
      <button
        ref={botonRef}
        type="button"
        data-celda={`${filaIdx}:${colIdx}`}
        disabled={deshabilitada}
        title={!tieneCosto ? 'Cargá el costo primero para calcular por recargo' : undefined}
        onClick={() => iniciarEdicion()}
        onBlur={() => setAvisoSinCosto(false)}
        onKeyDown={handleKeyDownBoton}
        className={`w-full min-h-[36px] px-2 py-1 rounded flex items-center justify-end text-right gap-1.5 transition-colors border border-transparent ${
          deshabilitada
            ? 'cursor-default'
            : 'hover:bg-slate-100 dark:hover:bg-slate-700/70 hover:border-slate-300 dark:hover:border-slate-600'
        } ${estado === 'guardado' ? 'bg-brand-50 dark:bg-brand-950/50 border-brand-400 dark:border-brand-600' : ''}`}
      >
        <span className="sr-only">{etiqueta}: </span>
        {!tieneCosto ? (
          <span className="text-xs text-slate-600 dark:text-slate-400">Falta costo</span>
        ) : recargoReal !== null ? (
          <span
            className={`text-xs font-semibold tabular-nums leading-tight ${
              recargoReal < 0
                ? 'text-red-700 dark:text-red-300'
                : recargoReal < 15
                  ? 'text-slate-700 dark:text-slate-300'
                  : 'text-brand-700 dark:text-brand-300'
            }`}
          >
            {formatearPorcentaje(recargoReal)}%
            <span
              className={`block text-[11px] font-normal ${
                ganancia < 0
                  ? 'text-red-700 dark:text-red-300'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {formatearPesos(ganancia)}
            </span>
          </span>
        ) : (
          <span className="text-xs text-slate-600 dark:text-slate-400 italic">Poner %</span>
        )}
        {estado === 'guardado' && (
          <Check size={14} className="shrink-0 text-brand-700 dark:text-brand-300" aria-label="Guardado" />
        )}
      </button>
      {avisoSinCosto && !tieneCosto && (
        <p role="status" className="mt-0.5 text-[11px] text-right font-medium text-slate-700 dark:text-slate-300 leading-tight">
          Cargá el costo primero
        </p>
      )}
    </div>
  );
}

export default function PlanillaProductos({
  productos,
  categorias,
  costosMap,
  stockMap,
  verCostos,
  verStock,
  seleccionados,
  onToggleSeleccion,
  onToggleTodos,
  onEditarCelda,
  onAbrirFicha,
  onDuplicar,
  onBaja,
  soloLectura = false,
}) {
  const filas = construirFilasPlanilla(productos);
  const todosSeleccionados =
    productos.length > 0 && productos.every((p) => seleccionados.has(p.id));

  // Refleja al instante cambios de precio/costo entre celdas de la misma fila mientras se refresca.
  const [recienFila, setRecienFila] = useState(() => new Map());
  useEffect(() => {
    setRecienFila(new Map());
  }, [productos, costosMap]);

  const guardarConSync = async (producto, presentacion, cambios) => {
    await onEditarCelda(producto, presentacion, cambios);
    if (presentacion?.id != null) {
      setRecienFila((prev) => {
        const next = new Map(prev);
        next.set(presentacion.id, { ...(next.get(presentacion.id) || {}), ...cambios });
        return next;
      });
    }
  };

  // Columnas editables (índices conservados: 0=precio, 1=código, 2=costo, 3=stockMinimo; 4=recargo)
  const colsEditables = [0, 1];
  if (verCostos) colsEditables.push(2, 4);
  if (verStock) colsEditables.push(3);

  const navegar = (filaIdx, colIdx, direccion) => {
    const posCol = colsEditables.indexOf(colIdx);
    let nf = filaIdx;
    let ncPos = posCol;

    const intentarEnfocar = (f, c) => {
      const el = document.querySelector(`[data-celda="${f}:${c}"]`);
      if (el) {
        el.focus();
        return true;
      }
      return false;
    };

    if (direccion === 'derecha') {
      for (let step = 0; step < filas.length * colsEditables.length; step += 1) {
        ncPos += 1;
        if (ncPos >= colsEditables.length) {
          ncPos = 0;
          nf += 1;
        }
        if (nf >= filas.length) return;
        if (intentarEnfocar(nf, colsEditables[ncPos])) return;
      }
    } else if (direccion === 'izquierda') {
      for (let step = 0; step < filas.length * colsEditables.length; step += 1) {
        ncPos -= 1;
        if (ncPos < 0) {
          ncPos = colsEditables.length - 1;
          nf -= 1;
        }
        if (nf < 0) return;
        if (intentarEnfocar(nf, colsEditables[ncPos])) return;
      }
    } else if (direccion === 'abajo') {
      for (let f = filaIdx + 1; f < filas.length; f += 1) {
        if (intentarEnfocar(f, colIdx)) return;
      }
    } else if (direccion === 'arriba') {
      for (let f = filaIdx - 1; f >= 0; f -= 1) {
        if (intentarEnfocar(f, colIdx)) return;
      }
    }
  };

  return (
    <>
      {/* Monitor y tablet: planilla densa con edición en celda */}
      <div className="hidden md:block flex-1 min-h-0 overflow-auto">
        <table className="w-full border-collapse text-sm">
          <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 border-b border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200">
            <tr>
              <th className="w-10 px-3 py-2.5 text-center">
                <input
                  type="checkbox"
                  aria-label="Seleccionar todos los productos visibles"
                  checked={todosSeleccionados}
                  onChange={onToggleTodos}
                  className="w-4 h-4 accent-brand-700 dark:accent-brand-400 dark:[color-scheme:dark] cursor-pointer"
                />
              </th>
              <th className="px-3 py-2.5 text-left font-semibold min-w-[10rem]">Producto</th>
              <th className="px-3 py-2.5 text-left font-semibold w-24">Tamaño</th>
              <th className="px-3 py-2.5 text-right font-semibold w-32">Precio</th>
              <th className="px-3 py-2.5 text-left font-semibold w-36 lg:w-44">Código</th>
              {verCostos && (
                <>
                  <th className="hidden lg:table-cell px-3 py-2.5 text-right font-semibold w-32">Costo</th>
                  <th className="hidden lg:table-cell px-3 py-2.5 text-right font-semibold w-28">Recargo</th>
                </>
              )}
              {verStock && (
                <th className="hidden lg:table-cell px-3 py-2.5 text-right font-semibold w-28">Stock mín.</th>
              )}
              <th className="px-3 py-2.5 text-right font-semibold w-32">Acciones</th>
            </tr>
          </thead>
          <tbody className="bg-white dark:bg-slate-900/40 divide-y divide-slate-200 dark:divide-slate-800">
            {filas.map((fila, filaIdx) => {
              const { producto, presentacion, esPrimeraDelProducto } = fila;
              const override = presentacion?.id != null ? recienFila.get(presentacion.id) : null;
              const precioActual =
                presentacion && override && 'precio' in override
                  ? override.precio
                  : presentacion?.precio;
              const costoServidor = presentacion ? costosMap?.get(presentacion.id) ?? null : null;
              const costo =
                presentacion && override && 'costo' in override ? override.costo : costoServidor;
              const stockInfo = presentacion ? stockMap?.get(presentacion.id) ?? null : null;
              const cats = (producto.categorias_asociadas || [])
                .map((c) => nombreCategoriaDe(c, categorias))
                .filter(Boolean);
              const presLabel = presentacion ? nombrePresentacion(presentacion) : 'Sin tamaño';

              return (
                <tr
                  key={fila.key}
                  className={`group transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60 ${
                    esPrimeraDelProducto && filaIdx > 0
                      ? 'border-t-2 border-t-slate-200 dark:border-t-slate-700'
                      : ''
                  } ${seleccionados.has(producto.id) ? 'bg-brand-50/50 dark:bg-brand-950/30' : ''}`}
                >
                  <td className="px-3 py-1.5 text-center align-middle">
                    {esPrimeraDelProducto && (
                      <input
                        type="checkbox"
                        aria-label={`Seleccionar ${producto.nombre}`}
                        checked={seleccionados.has(producto.id)}
                        onChange={() => onToggleSeleccion(producto.id)}
                        className="w-4 h-4 accent-brand-700 dark:accent-brand-400 dark:[color-scheme:dark] cursor-pointer"
                      />
                    )}
                  </td>

                  <td className="px-3 py-1.5 align-middle">
                    {esPrimeraDelProducto ? (
                      <div className="flex items-center gap-2.5 min-w-0">
                        {producto.imgUrlProducto && (
                          <img
                            src={`${getApiUrl()}${producto.imgUrlProducto}`}
                            alt=""
                            loading="lazy"
                            onError={(e) => {
                              e.currentTarget.hidden = true;
                            }}
                            className="w-8 h-8 rounded object-cover shrink-0 bg-slate-100"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() => onAbrirFicha(producto)}
                            className="font-semibold text-left text-slate-900 dark:text-slate-100 hover:text-brand-700 dark:hover:text-brand-300 hover:underline leading-snug [overflow-wrap:anywhere]"
                          >
                            {producto.nombre}
                          </button>
                          {cats.length > 0 ? (
                            <div className="flex flex-wrap gap-1 mt-0.5">
                              {cats.map((c) => (
                                <span
                                  key={c}
                                  className="inline-block px-1.5 py-0 rounded text-[11px] font-medium bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300"
                                >
                                  {c}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                              Sin categoría
                            </span>
                          )}
                        </div>
                      </div>
                    ) : (
                      <span className="pl-3 text-xs text-slate-600 dark:text-slate-400 select-none">
                        ↳ mismo producto
                      </span>
                    )}
                  </td>

                  <td className="px-3 py-1.5 align-middle font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap">
                    {presentacion ? (
                      presLabel
                    ) : (
                      <span className="text-xs text-slate-500 italic">Sin presentación</span>
                    )}
                  </td>

                  <td className="px-2 py-1 align-middle">
                    {presentacion ? (
                      <CeldaEditable
                        filaIdx={filaIdx}
                        colIdx={0}
                        valor={precioActual}
                        tipo="precio"
                        etiqueta={`Precio de ${producto.nombre} ${presLabel}`}
                        deshabilitada={soloLectura}
                        onGuardar={(v) => guardarConSync(producto, presentacion, { precio: v })}
                        onNavegar={navegar}
                      />
                    ) : (
                      <span className="px-2 text-xs text-slate-400">—</span>
                    )}
                  </td>

                  <td className="px-2 py-1 align-middle">
                    {presentacion ? (
                      <CeldaEditable
                        filaIdx={filaIdx}
                        colIdx={1}
                        valor={presentacion.sku || ''}
                        tipo="texto"
                        placeholder="Sin código"
                        etiqueta={`Código de ${producto.nombre} ${presLabel}`}
                        deshabilitada={soloLectura}
                        onGuardar={(v) => onEditarCelda(producto, presentacion, { sku: v })}
                        onNavegar={navegar}
                      />
                    ) : (
                      <span className="px-2 text-xs text-slate-400">—</span>
                    )}
                  </td>

                  {verCostos && (
                    <>
                      <td className="hidden lg:table-cell px-2 py-1 align-middle">
                        {presentacion ? (
                          <CeldaEditable
                            filaIdx={filaIdx}
                            colIdx={2}
                            valor={costo}
                            tipo="numero"
                            placeholder="Sin costo"
                            etiqueta={`Costo de ${producto.nombre} ${presLabel}`}
                            deshabilitada={soloLectura}
                            onGuardar={(v) => guardarConSync(producto, presentacion, { costo: v })}
                            onNavegar={navegar}
                          />
                        ) : (
                          <span className="px-2 text-xs text-slate-400">—</span>
                        )}
                      </td>
                      <td className="hidden lg:table-cell px-2 py-1 align-middle whitespace-nowrap">
                        {presentacion ? (
                          <CeldaRecargo
                            filaIdx={filaIdx}
                            colIdx={4}
                            precio={precioActual}
                            costo={costo}
                            etiqueta={`Recargo de ${producto.nombre} ${presLabel}`}
                            deshabilitada={soloLectura}
                            onGuardarPrecio={(v) =>
                              guardarConSync(producto, presentacion, { precio: v })
                            }
                            onNavegar={navegar}
                          />
                        ) : (
                          <span className="px-2 text-xs text-slate-400">—</span>
                        )}
                      </td>
                    </>
                  )}

                  {verStock && (
                    <td className="hidden lg:table-cell px-2 py-1 align-middle">
                      {presentacion ? (
                        <CeldaEditable
                          filaIdx={filaIdx}
                          colIdx={3}
                          valor={stockInfo?.stockMinimo ?? null}
                          tipo="numero"
                          placeholder="—"
                          etiqueta={`Stock mínimo de ${producto.nombre} ${presLabel}`}
                          deshabilitada={soloLectura}
                          onGuardar={(v) =>
                            onEditarCelda(producto, presentacion, { stockMinimo: v })
                          }
                          onNavegar={navegar}
                        />
                      ) : (
                        <span className="px-2 text-xs text-slate-400">—</span>
                      )}
                    </td>
                  )}

                  <td className="px-2 py-1 align-middle text-right whitespace-nowrap">
                    {esPrimeraDelProducto && (
                      <div className="inline-flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => onAbrirFicha(producto)}
                          aria-label={`Editar ${producto.nombre}`}
                          title="Editar ficha"
                          className="w-9 h-9 inline-flex items-center justify-center rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                        >
                          <Pencil size={16} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={soloLectura}
                          onClick={() => onDuplicar(producto)}
                          aria-label={`Duplicar ${producto.nombre}`}
                          title="Duplicar producto"
                          className="w-9 h-9 inline-flex items-center justify-center rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40"
                        >
                          <Copy size={16} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={soloLectura}
                          onClick={() => onBaja(producto)}
                          aria-label={`Dar de baja ${producto.nombre}`}
                          title="Dar de baja"
                          className="w-9 h-9 inline-flex items-center justify-center rounded-md text-slate-600 dark:text-slate-300 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/50 dark:hover:text-red-300 disabled:opacity-40"
                        >
                          <Trash2 size={16} aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Celular: lista densa de una columna; tocar abre la ficha */}
      <ul className="md:hidden flex-1 min-h-0 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-700 bg-white dark:bg-slate-800">
        {productos.map((producto) => {
          const pres = ordenarPresentaciones(producto.presentaciones);
          const cats = (producto.categorias_asociadas || [])
            .map((c) => nombreCategoriaDe(c, categorias))
            .filter(Boolean);
          const faltaCodigo = pres.some((p) => !String(p.sku || '').trim());

          return (
            <li key={producto.id} className="flex items-stretch">
              <div className="flex items-center pl-3">
                <input
                  type="checkbox"
                  aria-label={`Seleccionar ${producto.nombre}`}
                  checked={seleccionados.has(producto.id)}
                  onChange={() => onToggleSeleccion(producto.id)}
                  className="w-5 h-5 accent-brand-700 dark:accent-brand-400 dark:[color-scheme:dark]"
                />
              </div>
              <button
                type="button"
                onClick={() => onAbrirFicha(producto)}
                className="flex-1 min-w-0 flex items-start gap-3 px-3 py-3 text-left active:bg-slate-100 dark:active:bg-slate-700/70"
              >
                {producto.imgUrlProducto && (
                  <img
                    src={`${getApiUrl()}${producto.imgUrlProducto}`}
                    alt=""
                    loading="lazy"
                    onError={(e) => {
                      e.currentTarget.hidden = true;
                    }}
                    className="w-11 h-11 rounded object-cover shrink-0 bg-slate-100 mt-0.5"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="font-semibold text-slate-900 dark:text-slate-100 leading-snug [overflow-wrap:anywhere]">
                      {producto.nombre}
                    </p>
                    {faltaCodigo && (
                      <span className="shrink-0 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        sin cód.
                      </span>
                    )}
                  </div>
                  {cats.length > 0 && (
                    <p className="text-xs text-slate-600 dark:text-slate-400 truncate mt-0.5">
                      {cats.join(' · ')}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {pres.length > 0 ? (
                      pres.map((p) => (
                        <span
                          key={p.id}
                          className="inline-flex items-center gap-1.5 rounded bg-slate-100 dark:bg-slate-700 pl-2 pr-0.5 py-0.5 text-xs font-medium"
                        >
                          <span>{nombrePresentacion(p)}</span>
                          <Precio valor={p.precio} className="text-sm" />
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-red-700 dark:text-red-300">
                        Sin presentaciones cargadas
                      </span>
                    )}
                  </div>
                </div>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}
