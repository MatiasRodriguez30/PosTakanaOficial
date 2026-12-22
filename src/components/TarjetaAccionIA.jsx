import React, { useEffect, useState } from 'react';
import {
  Check,
  X,
  Plus,
  Trash2,
  RotateCcw,
  ScanLine,
  AlertTriangle,
  Loader2,
  PackagePlus,
  Pencil,
  Archive,
  AlertCircle,
} from 'lucide-react';
import { api, getApiUrl } from '../api';
import { formatearPesos, reproducirBeepEscaneo } from '../formato';
import CampoCodigoBarras from './CampoCodigoBarras';
import ImagenAmpliable from './asistente/ImagenAmpliable';

const NUEVO_VALOR_PREFIX = '__nuevo__:';

export default function TarjetaAccionIA({
  propuesta,
  borrador, // lo que ya se había editado en esta tarjeta, si se fue y volvió
  estado, // 'pendiente' | 'confirmada' | 'cancelada'
  resultado, // { mensaje, producto }
  categoriasCatalogo,
  presentacionesCatalogo,
  onConfirmada,
  onCancelada,
  onSolicitarEscaneo, // (callbackCodigo) => void
  onCatalogoCambio,
  onEditar, // (borrador) => void: lo que el usuario cambió, para que la IA lo tenga en cuenta
}) {
  const inicial = { ...propuesta, ...borrador };
  const [nombre, setNombre] = useState(inicial.nombre || '');
  const [categorias, setCategorias] = useState(() =>
    Array.isArray(inicial.categorias) ? [...inicial.categorias] : []
  );
  const [nuevas, setNuevas] = useState(() => (inicial.categoriasNuevas || []).map((n) => ({ nombre: n, activa: true })));
  const [categoriaEscrita, setCategoriaEscrita] = useState(null); // null = cerrado
  const [presentaciones, setPresentaciones] = useState(() =>
    (inicial.presentaciones || []).map((p, idx) => ({
      _key: `${p.codTipoPresentacion ?? 'n'}-${idx}`,
      codTipoPresentacion: p.codTipoPresentacion ?? null,
      nombreTipoNuevo: p.nombreTipoNuevo ?? null,
      requiereCodigoInterno: Boolean(p.requiereCodigoInterno),
      precio: p.precio ? String(p.precio) : '', // vacío = sin precio
      precioAnterior: p.precioAnterior ?? null,
      sku: p.sku || '',
      estado: p.estado || 'nueva',
      quitar: p.quitar ?? p.estado === 'quitar',
    }))
  );
  const categoriasNuevas = nuevas.filter((n) => n.activa).map((n) => n.nombre);
  const [conFoto, setConFoto] = useState(Boolean(inicial.foto));
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');

  // Estado para escaneo rápido post-confirmación
  const [productoGuardado, setProductoGuardado] = useState(resultado?.producto || null);
  const [guardandoSkuCod, setGuardandoSkuCod] = useState(null);
  const [errorSku, setErrorSku] = useState('');

  const esCrear = propuesta.tipo === 'crear';
  const esModificar = propuesta.tipo === 'modificar';
  const esBaja = propuesta.tipo === 'baja';

  useEffect(() => {
    if (estado !== 'pendiente' || propuesta.tipo === 'baja') return;
    onEditar?.({
      nombre, categorias, categoriasNuevas, foto: conFoto ? propuesta.foto : null,
      presentaciones: presentaciones.map((p) => ({ ...p, nombreTipo: presentacionesCatalogo.find((t) => t.codTipoPresentacion === p.codTipoPresentacion)?.nombreTipoPresentacion, precio: Number(String(p.precio).replace(',', '.')) || 0 })),
    });
  });

  const agregarCategoria = () => {
    const escrita = (categoriaEscrita || '').trim().replace(/\s+/g, ' ');
    setCategoriaEscrita(null);
    if (!escrita) return;
    const igual = (a) => a.localeCompare(escrita, 'es', { sensitivity: 'base' }) === 0;
    const existente = categoriasCatalogo.find((c) => igual(c.nombreCategoria));
    if (existente) setCategorias((prev) => [...new Set([...prev, existente.codCategoria])]);
    else setNuevas((prev) => [...prev.filter((n) => !igual(n.nombre)), { nombre: escrita, activa: true }]);
  };

  const buscarTipo = (cod) =>
    presentacionesCatalogo.find((t) => t.codTipoPresentacion === Number(cod));

  const toggleCategoria = (cod) => {
    setCategorias((prev) =>
      prev.includes(cod) ? prev.filter((c) => c !== cod) : [...prev, cod]
    );
  };

  const actualizarFila = (key, cambios) => {
    setPresentaciones((prev) =>
      prev.map((fila) => (fila._key === key ? { ...fila, ...cambios } : fila))
    );
  };

  const agregarFila = () => {
    const usados = new Set(
      presentaciones.filter((p) => !p.quitar && p.codTipoPresentacion).map((p) => p.codTipoPresentacion)
    );
    const libre = presentacionesCatalogo.find((t) => !usados.has(t.codTipoPresentacion));
    setPresentaciones((prev) => [
      ...prev,
      {
        _key: `add-${Date.now()}-${prev.length}`,
        codTipoPresentacion: libre ? libre.codTipoPresentacion : null,
        nombreTipoNuevo: null,
        requiereCodigoInterno: libre ? Boolean(libre.requiereCodigoInterno) : false,
        precio: '',
        precioAnterior: null,
        sku: '',
        estado: 'nueva',
        quitar: false,
      },
    ]);
  };

  const eliminarORestaurar = (fila) => {
    if (esCrear || (esModificar && fila.estado === 'nueva')) {
      setPresentaciones((prev) => prev.filter((p) => p._key !== fila._key));
      return;
    }
    actualizarFila(fila._key, { quitar: !fila.quitar });
  };

  const cambiarTipoFila = (fila, valor) => {
    if (!valor) {
      actualizarFila(fila._key, {
        codTipoPresentacion: null,
        nombreTipoNuevo: null,
        requiereCodigoInterno: false,
      });
      return;
    }
    if (valor.startsWith(NUEVO_VALOR_PREFIX)) {
      const nom = valor.slice(NUEVO_VALOR_PREFIX.length);
      actualizarFila(fila._key, {
        codTipoPresentacion: null,
        nombreTipoNuevo: nom,
        requiereCodigoInterno: false,
      });
      return;
    }
    const cod = Number(valor);
    const tipo = buscarTipo(cod);
    actualizarFila(fila._key, {
      codTipoPresentacion: cod,
      nombreTipoNuevo: null,
      requiereCodigoInterno: Boolean(tipo?.requiereCodigoInterno),
    });
  };

  const confirmar = async () => {
    setError('');
    if (esBaja) {
      setEnviando(true);
      try {
        const res = await api.post('/api/ai/ejecutar', {
          tipo: 'baja',
          idProducto: propuesta.idProducto,
        });
        onCatalogoCambio?.();
        onConfirmada({ mensaje: res.mensaje, producto: null });
      } catch (e) {
        setError(e.message || 'No se pudo dar de baja el producto.');
      } finally {
        setEnviando(false);
      }
      return;
    }

    const nombreLimpio = nombre.trim();
    if (!nombreLimpio) {
      setError('El nombre del producto no puede estar vacío.');
      return;
    }

    const activas = presentaciones.filter((p) => !p.quitar);
    if (activas.length === 0) {
      setError('Agregá al menos una presentación.');
      return;
    }

    const codsVistos = new Set();
    for (const p of activas) {
      if (!p.codTipoPresentacion && !(p.nombreTipoNuevo || '').trim()) {
        setError('Elegí un tipo para cada presentación.');
        return;
      }
      if (p.codTipoPresentacion) {
        if (codsVistos.has(p.codTipoPresentacion)) {
          setError('Hay dos presentaciones con el mismo tipo.');
          return;
        }
        codsVistos.add(p.codTipoPresentacion);
      }
      const num = Number(String(p.precio).replace(',', '.'));
      if (!Number.isFinite(num) || num < 0) {
        setError('Indicá un precio válido en cada presentación.');
        return;
      }
    }

    setEnviando(true);
    try {
      const res = await api.post('/api/ai/ejecutar', {
        tipo: propuesta.tipo,
        idProducto: esModificar ? propuesta.idProducto : null,
        nombre: nombreLimpio,
        categorias,
        categoriasNuevas,
        foto: conFoto ? propuesta.foto : null,
        presentaciones: activas.map((p) => ({
          codTipoPresentacion: p.codTipoPresentacion,
          nombreTipoNuevo: p.codTipoPresentacion ? null : (p.nombreTipoNuevo || '').trim(),
          precio: Number(String(p.precio).replace(',', '.')),
          sku: (p.sku || '').trim() || null,
          quitar: false,
        })),
      });
      onCatalogoCambio?.();
      setProductoGuardado(res.producto || null);
      onConfirmada({ mensaje: res.mensaje, producto: res.producto || null });
    } catch (e) {
      setError(e.message || 'No se pudieron guardar los cambios.');
    } finally {
      setEnviando(false);
    }
  };

  const guardarSkuPosterior = async (idProducto, codTipoPresentacion, codigo) => {
    const limpio = (codigo || '').trim();
    if (!limpio) return;
    setErrorSku('');
    setGuardandoSkuCod(codTipoPresentacion);
    try {
      const actualizado = await api.patch(
        `/api/productos/${idProducto}/presentaciones/${codTipoPresentacion}/sku`,
        { sku: limpio }
      );
      reproducirBeepEscaneo(true);
      onCatalogoCambio?.();
      setProductoGuardado((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          presentaciones: (prev.presentaciones || []).map((pp) =>
            pp.codTipoPresentacion === codTipoPresentacion ? { ...pp, sku: actualizado.sku } : pp
          ),
        };
      });
    } catch (e) {
      setErrorSku(e.message || 'No se pudo guardar el código de barras.');
    } finally {
      setGuardandoSkuCod(null);
    }
  };

  // --- Estado: CANCELADA ---
  if (estado === 'cancelada') {
    return (
      <div className="mt-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 px-3 py-2 text-xs text-slate-500 dark:text-slate-400">
        {resultado?.mensaje || 'Acción cancelada. No se modificó ningún dato.'}
      </div>
    );
  }

  // --- Estado: CONFIRMADA ---
  if (estado === 'confirmada') {
    const prod = productoGuardado || resultado?.producto;
    return (
      <div className="mt-3 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 p-3 space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-emerald-900 dark:text-emerald-200">
          <Check size={15} className="shrink-0 text-emerald-700 dark:text-emerald-400" />
          <span>{resultado?.mensaje || 'Cambios aplicados.'}</span>
        </div>

        {prod && (prod.presentaciones || []).length > 0 && (
          <div className="space-y-1.5 pt-1 border-t border-emerald-200 dark:border-emerald-800/70">
            {prod.presentaciones.map((pp) => {
              const nomTipo = pp.tipo_presentacion?.nombreTipoPresentacion || `#${pp.codTipoPresentacion}`;
              const ocupada = guardandoSkuCod === pp.codTipoPresentacion;
              return (
                <div
                  key={pp.codTipoPresentacion}
                  className="flex flex-wrap items-center justify-between gap-2 text-xs bg-white/80 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1.5"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-semibold text-slate-800 dark:text-slate-100">{nomTipo}</span>
                    <span className="text-slate-600 dark:text-slate-300 tabular-nums">
                      {pp.precio > 0 ? formatearPesos(pp.precio) : 'Sin precio'}
                    </span>
                  </div>
                  {pp.sku ? (
                    <span className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
                      {pp.sku}
                    </span>
                  ) : (
                    <div className="flex items-center gap-1.5 w-full sm:w-auto sm:min-w-[240px]">
                      <CampoCodigoBarras
                        valor=""
                        onCambiar={(codigo) =>
                          guardarSkuPosterior(prod.id, pp.codTipoPresentacion, codigo)
                        }
                      />
                      <button
                        type="button"
                        disabled={ocupada}
                        onClick={() =>
                          onSolicitarEscaneo((codigo) =>
                            guardarSkuPosterior(prod.id, pp.codTipoPresentacion, codigo)
                          )
                        }
                        title="Escanear código con la cámara"
                        className="shrink-0 h-[38px] inline-flex items-center gap-1 px-2.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-brand-700 dark:hover:border-brand-400 text-[11px] font-medium transition-colors"
                      >
                        {ocupada ? <Loader2 size={12} className="animate-spin" /> : <ScanLine size={12} />}
                        Escanear
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
            {errorSku && (
              <p className="text-[11px] text-red-700 dark:text-red-300 flex items-center gap-1">
                <AlertCircle size={12} /> {errorSku}
              </p>
            )}
          </div>
        )}
      </div>
    );
  }

  // --- Estado: PENDIENTE (BAJA) ---
  if (esBaja) {
    return (
      <div className="mt-3 rounded-lg border border-red-300 dark:border-red-800 bg-red-50/70 dark:bg-red-950/30 p-3.5 space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-red-800 dark:text-red-300">
          <Archive size={14} />
          Dar de baja producto
        </div>

        <div className="space-y-1">
          <p className="text-sm font-bold text-slate-900 dark:text-slate-100">{propuesta.nombre}</p>
          {(propuesta.presentaciones || []).length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {propuesta.presentaciones.map((pp, idx) => (
                <span
                  key={idx}
                  className="badge-base bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                >
                  {pp.nombreTipo}: {pp.precio > 0 ? formatearPesos(pp.precio) : 'Sin precio'}
                </span>
              ))}
            </div>
          )}
          <p className="text-xs text-slate-600 dark:text-slate-400 pt-1">
            Es una baja lógica: dejará de aparecer en el POS pero se conserva en el historial de ventas.
          </p>
        </div>

        {error && (
          <div className="text-xs text-red-800 dark:text-red-200 bg-red-100 dark:bg-red-900/40 border border-red-300 dark:border-red-700 rounded-md px-2.5 py-2 flex items-center gap-1.5">
            <AlertCircle size={14} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            disabled={enviando}
            onClick={confirmar}
            className="btn-danger px-3.5 py-2 text-xs inline-flex items-center gap-1.5"
          >
            {enviando ? <Loader2 size={14} className="animate-spin" /> : <Archive size={14} />}
            Confirmar baja
          </button>
          <button
            type="button"
            disabled={enviando}
            onClick={onCancelada}
            className="btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5"
          >
            <X size={14} />
            Cancelar
          </button>
        </div>
      </div>
    );
  }

  // --- Estado: PENDIENTE (CREAR / MODIFICAR) ---
  const borde = esCrear
    ? 'border-brand-300 dark:border-brand-800 bg-slate-50/80 dark:bg-slate-900/50'
    : 'border-amber-300 dark:border-amber-800 bg-amber-50/40 dark:bg-amber-950/20';

  const nombreCambio =
    esModificar && propuesta.nombreAnterior && nombre.trim() !== propuesta.nombreAnterior;

  return (
    <div className={`mt-3 rounded-lg border p-3.5 space-y-3 ${borde}`}>
      <div className="flex items-center justify-between gap-2">
        <div
          className={`flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide ${
            esCrear
              ? 'text-brand-800 dark:text-brand-300'
              : 'text-amber-800 dark:text-amber-300'
          }`}
        >
          {esCrear ? <PackagePlus size={14} /> : <Pencil size={14} />}
          {esCrear ? 'Nuevo producto' : 'Modificar producto'}
        </div>
        <span className="text-[11px] text-slate-500 dark:text-slate-400">
          Revisá antes de guardar
        </span>
      </div>

      {propuesta.foto && (
        <div className="flex items-center gap-3">
          <ImagenAmpliable src={`${getApiUrl()}${propuesta.foto}`} alt={`Foto propuesta para ${nombre}`} className={`w-28 h-28 max-w-none rounded-lg object-contain bg-white border border-slate-300 dark:border-slate-600 ${conFoto ? '' : 'opacity-40'}`} />
          <div>
            {propuesta.fotoCreada && <p className="text-sm">Imagen creada con IA: comparala con la bolsa, puede inventar detalles.</p>}
            <label className="min-h-[44px] flex items-center gap-2 text-sm font-medium cursor-pointer">
              <input type="checkbox" checked={conFoto} disabled={enviando} onChange={(e) => setConFoto(e.target.checked)} className="w-5 h-5 accent-brand-700" />
              Usar esta foto
            </label>
          </div>
        </div>
      )}

      {/* Nombre */}
      <div className="space-y-1">
        <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
          Nombre
          {nombreCambio && (
            <span className="ml-2 font-normal text-amber-700 dark:text-amber-300">
              (antes: {propuesta.nombreAnterior})
            </span>
          )}
        </label>
        <input
          type="text"
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          disabled={enviando}
          className="input-base h-9 text-sm"
          placeholder="Nombre del producto"
        />
      </div>

      {/* Categorías */}
        <div className="space-y-1">
          <span className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
            Categorías
          </span>
          <div className="flex flex-wrap gap-1.5">
            {categoriasCatalogo.map((cat) => {
              const activa = categorias.includes(cat.codCategoria);
              return (
                <button
                  key={cat.codCategoria}
                  type="button"
                  disabled={enviando}
                  onClick={() => toggleCategoria(cat.codCategoria)}
                  className={`px-2 py-1 rounded text-[11px] font-medium border transition-colors ${
                    activa
                      ? 'bg-brand-700 text-white border-brand-700'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-600 hover:border-brand-700 dark:hover:border-brand-400'
                  }`}
                >
                  {cat.nombreCategoria}
                </button>
              );
            })}
            {nuevas.map((n) => (
              <button key={n.nombre} type="button" disabled={enviando} aria-pressed={n.activa}
                onClick={() => setNuevas((prev) => prev.map((x) => (x === n ? { ...x, activa: !x.activa } : x)))}
                className={`px-2 py-1 rounded text-[11px] font-medium border border-dashed transition-colors ${n.activa ? 'bg-brand-700 text-white border-white' : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-400 dark:border-slate-500'}`}>
                {n.nombre} (nueva)
              </button>
            ))}
            {categoriaEscrita === null ? (
              <button type="button" disabled={enviando} onClick={() => setCategoriaEscrita('')} className="px-2 py-1 rounded text-[11px] font-medium inline-flex items-center gap-1 text-brand-700 dark:text-brand-400 hover:underline">
                <Plus size={12} /> Nueva categoría
              </button>
            ) : (
              <input autoFocus type="text" maxLength={60} value={categoriaEscrita} aria-label="Nombre de la categoría nueva" placeholder="Nombre y Enter"
                onChange={(e) => setCategoriaEscrita(e.target.value)} onBlur={agregarCategoria}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); agregarCategoria(); } if (e.key === 'Escape') setCategoriaEscrita(null); }}
                className="input-base h-8 text-xs w-44" />
            )}
          </div>
        </div>

      {/* Presentaciones */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
            Presentaciones
          </span>
          <button
            type="button"
            disabled={enviando}
            onClick={agregarFila}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-brand-700 dark:text-brand-400 hover:underline"
          >
            <Plus size={12} /> Agregar presentación
          </button>
        </div>

        <div className="space-y-2">
          {presentaciones.map((fila) => {
            const selectVal = fila.codTipoPresentacion
              ? String(fila.codTipoPresentacion)
              : fila.nombreTipoNuevo
              ? `${NUEVO_VALOR_PREFIX}${fila.nombreTipoNuevo}`
              : '';
            const precioNum = Number(String(fila.precio).replace(',', '.'));
            const precioCambio =
              esModificar &&
              !fila.quitar &&
              fila.precioAnterior !== null &&
              Number.isFinite(precioNum) &&
              precioNum !== fila.precioAnterior;

            const esTipoDesconocido = !fila.codTipoPresentacion && Boolean(fila.nombreTipoNuevo);

            return (
              <div
                key={fila._key}
                className={`rounded-md border p-2.5 space-y-2 bg-white dark:bg-slate-900/80 ${
                  fila.quitar
                    ? 'border-red-300 dark:border-red-800 opacity-65'
                    : esTipoDesconocido
                    ? 'border-amber-400 dark:border-amber-700'
                    : fila.estado === 'nueva' && esModificar
                    ? 'border-emerald-300 dark:border-emerald-800'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={selectVal}
                    disabled={enviando || fila.quitar}
                    onChange={(e) => cambiarTipoFila(fila, e.target.value)}
                    aria-label="Tipo de presentación"
                    className={`input-base h-9 text-xs flex-1 min-w-[120px] ${
                      fila.quitar ? 'line-through' : ''
                    }`}
                  >
                    <option value="">Elegir tipo…</option>
                    {fila.nombreTipoNuevo && (
                      <option value={`${NUEVO_VALOR_PREFIX}${fila.nombreTipoNuevo}`}>
                        Crear «{fila.nombreTipoNuevo}»
                      </option>
                    )}
                    {presentacionesCatalogo.map((t) => (
                      <option key={t.codTipoPresentacion} value={String(t.codTipoPresentacion)}>
                        {t.nombreTipoPresentacion}
                      </option>
                    ))}
                  </select>

                  <div className="relative w-32 shrink-0">
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-500">
                      $
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={fila.precio}
                      disabled={enviando || fila.quitar}
                      onChange={(e) => actualizarFila(fila._key, { precio: e.target.value })}
                      aria-label="Precio"
                      placeholder="Precio"
                      className={`input-base h-9 text-xs pl-6 tabular-nums ${
                        fila.quitar ? 'line-through' : ''
                      }`}
                    />
                  </div>

                  <button
                    type="button"
                    disabled={enviando}
                    onClick={() => eliminarORestaurar(fila)}
                    title={fila.quitar ? 'Restaurar presentación' : 'Quitar presentación'}
                    aria-label={fila.quitar ? 'Restaurar presentación' : 'Quitar presentación'}
                    className="p-2 rounded-md text-slate-500 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                  >
                    {fila.quitar ? <RotateCcw size={14} /> : <Trash2 size={14} />}
                  </button>
                </div>

                {/* Indicadores de diff / tipo nuevo */}
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  {fila.quitar && (
                    <span className="badge-base bg-red-100 dark:bg-red-950/60 text-red-800 dark:text-red-300">
                      Se quitará
                    </span>
                  )}
                  {!fila.quitar && esModificar && fila.estado === 'nueva' && (
                    <span className="badge-base bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300">
                      Nueva
                    </span>
                  )}
                  {precioCambio && (
                    <span className="text-amber-700 dark:text-amber-300 tabular-nums">
                      Antes: {fila.precioAnterior > 0 ? formatearPesos(fila.precioAnterior) : 'sin precio'}
                    </span>
                  )}
                  {!fila.quitar && esTipoDesconocido && (
                    <span className="inline-flex items-center gap-1 text-amber-800 dark:text-amber-300">
                      <AlertTriangle size={12} /> «{fila.nombreTipoNuevo}» no existe: se creará al confirmar o elegí una existente.
                    </span>
                  )}
                </div>

                {/* Código de barras */}
                {!fila.quitar && (
                  <div className="flex items-center gap-1.5">
                    {fila.requiereCodigoInterno && !fila.sku ? (
                      <div className="flex-1 min-w-0 flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300">
                        <span>Código interno automático al guardar</span>
                      </div>
                    ) : (
                      <CampoCodigoBarras
                        valor={fila.sku}
                        onCambiar={(codigo) => actualizarFila(fila._key, { sku: codigo })}
                      />
                    )}
                    <button
                      type="button"
                      disabled={enviando}
                      onClick={() =>
                        onSolicitarEscaneo((codigo) => actualizarFila(fila._key, { sku: codigo }))
                      }
                      title="Escanear código de barras con la cámara"
                      className="shrink-0 h-[38px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:border-brand-700 dark:hover:border-brand-400 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                    >
                      <ScanLine size={14} />
                      <span>Escanear</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="text-xs text-red-800 dark:text-red-200 bg-red-100 dark:bg-red-900/40 border border-red-300 dark:border-red-700 rounded-md px-2.5 py-2 flex items-center gap-1.5">
          <AlertCircle size={14} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          disabled={enviando}
          onClick={confirmar}
          className="btn-brand px-3.5 py-2 text-xs inline-flex items-center gap-1.5"
        >
          {enviando ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
          {esCrear ? 'Confirmar y crear' : 'Confirmar cambios'}
        </button>
        <button
          type="button"
          disabled={enviando}
          onClick={onCancelada}
          className="btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5"
        >
          <X size={14} />
          Cancelar
        </button>
      </div>
    </div>
  );
}
