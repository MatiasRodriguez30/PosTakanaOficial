import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Camera, Copy, Plus, ScanLine, Trash2, Upload, X } from 'lucide-react';
import { api, getApiUrl } from '../../api';
import { buscar } from '../../buscarLocal';
import { escanear } from '../../escaner';
import { redondearCentavos, reproducirBeepEscaneo } from '../../formato';
import { avisar, Boton, BotonIcono, Campo, Hoja } from '../../ui';
import { errorDeNumero, ordenarPresentaciones, parsearNumeroEntrada, PRECIO_MAXIMO } from './helpers';
import {
  PASOS_REDONDEO,
  formatearNumeroEditable,
  formatearPesosLimpio,
  formatearPorcentaje,
  formatearRecargoEditable,
  guardarPasoRedondeo,
  leerPasoRedondeo,
  parsearRecargoEntrada,
  precioConRecargo,
  recargoDe,
} from './recargo';

const ORDEN = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });

// Resumen siempre visible debajo de Costo -> Recargo % -> Precio.
function ResumenRecargo({ precio, costo, brutoSinRedondeo, recargoTocado }) {
  const p = parsearNumeroEntrada(precio);
  const c = parsearNumeroEntrada(costo);

  if (Number.isFinite(p) && p > PRECIO_MAXIMO) {
    return (
      <p className="text-xs font-semibold text-red-700 dark:text-red-300 tabular-nums">
        El precio supera el máximo permitido ({formatearPesosLimpio(PRECIO_MAXIMO)}).
      </p>
    );
  }

  if (Number.isFinite(c) && c > 0 && Number.isFinite(p) && p > 0) {
    const ganancia = redondearCentavos(p - c);
    const recargoReal = recargoDe(p, c);
    const seRedondeo =
      brutoSinRedondeo != null &&
      Number.isFinite(brutoSinRedondeo) &&
      Math.abs(brutoSinRedondeo - p) >= 0.005;
    const textoBruto = seRedondeo ? ` · daba ${formatearPesosLimpio(brutoSinRedondeo)}` : '';

    if (ganancia < 0) {
      return (
        <p className="text-xs font-semibold text-red-700 dark:text-red-300 tabular-nums">
          Vendés bajo costo: perdés {formatearPesosLimpio(-ganancia)} · recargo real{' '}
          {formatearPorcentaje(recargoReal)} %{textoBruto}
        </p>
      );
    }
    if (ganancia === 0) {
      return (
        <p className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
          Al costo · recargo real 0 %{textoBruto}
        </p>
      );
    }
    return (
      <p className="text-xs text-slate-700 dark:text-slate-300 tabular-nums">
        Ganás <strong className="font-semibold text-brand-700 dark:text-brand-300">{formatearPesosLimpio(ganancia)}</strong> · recargo real{' '}
        <strong className="font-semibold">{formatearPorcentaje(recargoReal)} %</strong>
        {textoBruto && <span className="text-slate-600 dark:text-slate-400">{textoBruto}</span>}
      </p>
    );
  }

  if (String(costo ?? '').trim() && Number.isFinite(c) && c === 0) {
    return (
      <p className="text-xs text-slate-600 dark:text-slate-400">
        Con costo $ 0 no se puede calcular el recargo.
      </p>
    );
  }

  if (recargoTocado) {
    return (
      <p className="text-xs text-slate-600 dark:text-slate-400">
        Ingresá el costo para calcular el precio.
      </p>
    );
  }

  return (
    <p className="text-xs text-slate-600 dark:text-slate-400">
      Cargá el costo para calcular recargo y ganancia.
    </p>
  );
}

const crearRenglonVacio = (presentaciones = [], skuInicial = '') => ({
  _uid: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
  _recargoTocado: false,
  _brutoSinRedondeo: null,
  codTipoPresentacion: presentaciones[0]?.codTipoPresentacion
    ? String(presentaciones[0].codTipoPresentacion)
    : '',
  precio: '',
  recargo: '',
  sku: skuInicial,
  costo: '',
  stockMinimo: '',
});

const serializarFormulario = (f) =>
  JSON.stringify({
    nombre: f.nombre.trim(),
    categorias: [...f.categorias].sort((a, b) => a - b),
    presentaciones: f.presentaciones.map((p) => ({
      c: String(p.codTipoPresentacion),
      p: String(p.precio).trim(),
      s: String(p.sku).trim(),
      co: String(p.costo).trim(),
      sm: String(p.stockMinimo).trim(),
    })),
    tieneArchivo: Boolean(f.imagenArchivo),
    imgUrl: f.imgUrlExistente || '',
  });

export default function FichaProducto({
  abierta,
  producto, // null si es alta o duplicación
  duplicarDe = null,
  codigoInicial = '',
  focoSku = null,
  productos,
  categorias,
  presentaciones,
  costosMap,
  stockMap,
  verCostos,
  verStock,
  soloLectura = false,
  onCerrar,
  onGuardado,
  onAbrirExistente,
  onDuplicar,
  onBaja,
  onRefrescarCatalogo,
}) {
  const esEdicion = Boolean(producto);
  const [form, setForm] = useState(() => ({
    nombre: '',
    categorias: [],
    presentaciones: [crearRenglonVacio(presentaciones, codigoInicial)],
    imagenArchivo: null,
    previewUrl: null,
    imgUrlExistente: '',
  }));
  const [snapshotInicial, setSnapshotInicial] = useState('');
  const [errores, setErrores] = useState({});
  const [errorGeneral, setErrorGeneral] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [confirmarDescarte, setConfirmarDescarte] = useState(false);
  const [pasoRedondeo, setPasoRedondeo] = useState(leerPasoRedondeo);

  // Alta rápida de categoría
  const [nuevaCatAbierta, setNuevaCatAbierta] = useState(false);
  const [nuevaCatNombre, setNuevaCatNombre] = useState('');
  const [creandoCat, setCreandoCat] = useState(false);

  // Alta rápida de tamaño / presentación
  const [nuevoTamIdx, setNuevoTamIdx] = useState(null);
  const [nuevoTamNombre, setNuevoTamNombre] = useState('');
  const [creandoTam, setCreandoTam] = useState(false);

  const archivoRef = useRef(null);
  const camaraRef = useRef(null);

  const construirEstadoInicial = () => {
    const base = producto || duplicarDe;
    if (base) {
      const pres = ordenarPresentaciones(base.presentaciones).map((p) => {
        const costoNum = costosMap?.get(p.id);
        const recInicial =
          costoNum != null && p.precio != null ? recargoDe(p.precio, costoNum) : null;
        return {
          _costoAntes: costoNum != null,
          _minimoAntes: stockMap?.get(p.id)?.stockMinimo != null,
          _recargoTocado: false,
          _brutoSinRedondeo: null,
          _uid: `ptp-${p.id ?? p.codTipoPresentacion}-${Math.random().toString(36).slice(2)}`,
          codTipoPresentacion: String(p.codTipoPresentacion),
          precio: p.precio != null ? String(p.precio).replace('.', ',') : '',
          recargo: recInicial != null ? formatearRecargoEditable(recInicial) : '',
          // Al duplicar no copiamos códigos de barras para evitar colisiones
          sku: duplicarDe ? '' : p.sku || '',
          costo: costoNum != null ? String(costoNum).replace('.', ',') : '',
          stockMinimo:
            stockMap?.get(p.id)?.stockMinimo != null
              ? String(stockMap.get(p.id).stockMinimo).replace('.', ',')
              : '',
        };
      });
      return {
        nombre: duplicarDe ? `${base.nombre} (copia)` : base.nombre || '',
        categorias: (base.categorias_asociadas || []).map((c) => c.codCategoria),
        presentaciones: pres.length ? pres : [crearRenglonVacio(presentaciones)],
        imagenArchivo: null,
        previewUrl:
          !duplicarDe && base.imgUrlProducto ? `${getApiUrl()}${base.imgUrlProducto}` : null,
        imgUrlExistente: !duplicarDe ? base.imgUrlProducto || '' : '',
      };
    }
    return {
      nombre: '',
      categorias: [],
      presentaciones: [crearRenglonVacio(presentaciones, codigoInicial)],
      imagenArchivo: null,
      previewUrl: null,
      imgUrlExistente: '',
    };
  };

  useEffect(() => {
    if (!abierta) return;
    const inicial = construirEstadoInicial();
    setForm(inicial);
    setSnapshotInicial(serializarFormulario(inicial));
    setPasoRedondeo(leerPasoRedondeo());
    setErrores({});
    setErrorGeneral('');
    setConfirmarDescarte(false);
    setNuevaCatAbierta(false);
    setNuevaCatNombre('');
    setNuevoTamIdx(null);
    setNuevoTamNombre('');

    if (focoSku) {
      setTimeout(() => {
        const el = document.querySelector(`input[data-precio-sku="${CSS.escape(focoSku)}"]`);
        if (el) {
          el.focus();
          el.select();
        }
      }, 60);
    }
  }, [abierta, producto?.id, duplicarDe?.id, codigoInicial, focoSku]); // eslint-disable-line react-hooks/exhaustive-deps

  const sucio = useMemo(
    () => Boolean(snapshotInicial) && serializarFormulario(form) !== snapshotInicial,
    [form, snapshotInicial]
  );

  // Detecta productos existentes parecidos mientras se escribe el nombre
  const parecido = useMemo(() => {
    const q = form.nombre.trim();
    if (q.length < 3 || (producto?.id && q === producto.nombre?.trim())) return null;
    const candidatos = buscar(productos, q, { limite: 3 });
    const directo = candidatos.find((c) => c.producto.id !== producto?.id && c.puntaje >= 45);
    if (directo) return directo.producto;

    // Si escribió varias palabras (ej. "Dogui Cachorro"), buscar también por la primera palabra (>= 4 letras)
    const primera = q.split(/\s+/)[0];
    if (primera && primera.length >= 4 && primera !== q) {
      const porMarca = buscar(productos, primera, { limite: 3 }).find(
        (c) => c.producto.id !== producto?.id && c.puntaje >= 45
      );
      if (porMarca) return porMarca.producto;
    }
    return null;
  }, [form.nombre, productos, producto?.id]);

  const pedirCerrar = () => {
    if (guardando) return;
    if (sucio) {
      setConfirmarDescarte(true);
    } else {
      onCerrar();
    }
  };

  const toggleCategoria = (cod) => {
    setForm((f) => ({
      ...f,
      categorias: f.categorias.includes(cod)
        ? f.categorias.filter((c) => c !== cod)
        : [...f.categorias, cod],
    }));
  };

  const crearCategoriaRapida = async () => {
    const nombre = nuevaCatNombre.trim();
    if (!nombre) return;
    setCreandoCat(true);
    try {
      const creada = await api.post('/api/categorias', { nombreCategoria: nombre });
      await onRefrescarCatalogo();
      if (creada?.codCategoria != null) {
        setForm((f) => ({
          ...f,
          categorias: f.categorias.includes(creada.codCategoria)
            ? f.categorias
            : [...f.categorias, creada.codCategoria],
        }));
      }
      setNuevaCatNombre('');
      setNuevaCatAbierta(false);
      avisar(`Categoría «${nombre}» creada`);
    } catch (e) {
      avisar.error(e.message);
    } finally {
      setCreandoCat(false);
    }
  };

  const crearTamanoRapido = async (idx) => {
    const nombre = nuevoTamNombre.trim();
    if (!nombre) return;
    setCreandoTam(true);
    try {
      const creado = await api.post('/api/presentaciones', {
        nombreTipoPresentacion: nombre,
        requiereCodigoInterno: false,
      });
      await onRefrescarCatalogo();
      if (creado?.codTipoPresentacion != null) {
        actualizarRenglon(idx, 'codTipoPresentacion', String(creado.codTipoPresentacion));
      }
      setNuevoTamNombre('');
      setNuevoTamIdx(null);
      avisar(`Tamaño «${nombre}» creado`);
    } catch (e) {
      avisar.error(e.message);
    } finally {
      setCreandoTam(false);
    }
  };

  const actualizarRenglon = (idx, campo, valor) => {
    setForm((f) => {
      const lista = f.presentaciones.map((item, i) =>
        i === idx ? { ...item, [campo]: valor } : item
      );
      return { ...f, presentaciones: lista };
    });
    setErrores((prev) => {
      const copia = { ...prev };
      delete copia[`pres-${idx}-${campo}`];
      delete copia.presentaciones;
      return copia;
    });
  };

  const cambiarCosto = (idx, valor) => {
    setForm((f) => {
      const lista = f.presentaciones.map((item, i) => {
        if (i !== idx) return item;
        const c = parsearNumeroEntrada(valor);
        if (item._recargoTocado) {
          const pct = parsearRecargoEntrada(item.recargo);
          if (Number.isFinite(c) && c > 0 && Number.isFinite(pct)) {
            const bruto = precioConRecargo(c, pct, 0);
            const redondeado = precioConRecargo(c, pct, pasoRedondeo);
            return {
              ...item,
              costo: valor,
              precio: formatearNumeroEditable(redondeado),
              _brutoSinRedondeo: bruto,
            };
          }
          return { ...item, costo: valor, _brutoSinRedondeo: null };
        }
        // Si nunca se tocó el recargo, cambiar el costo NUNCA modifica el precio: sólo actualiza el recargo mostrado.
        const pr = parsearNumeroEntrada(item.precio);
        const nuevoRecargo =
          Number.isFinite(c) && c > 0 && Number.isFinite(pr) && pr > 0
            ? formatearRecargoEditable(recargoDe(pr, c))
            : '';
        return { ...item, costo: valor, recargo: nuevoRecargo, _brutoSinRedondeo: null };
      });
      return { ...f, presentaciones: lista };
    });
    setErrores((prev) => {
      const copia = { ...prev };
      delete copia[`pres-${idx}-costo`];
      delete copia[`pres-${idx}-precio`];
      return copia;
    });
  };

  const cambiarRecargo = (idx, valor) => {
    setForm((f) => {
      const lista = f.presentaciones.map((item, i) => {
        if (i !== idx) return item;
        const pct = parsearRecargoEntrada(valor);
        if (pct === null) {
          return { ...item, recargo: valor, _recargoTocado: false, _brutoSinRedondeo: null };
        }
        if (Number.isFinite(pct)) {
          const c = parsearNumeroEntrada(item.costo);
          if (Number.isFinite(c) && c > 0) {
            const bruto = precioConRecargo(c, pct, 0);
            const redondeado = precioConRecargo(c, pct, pasoRedondeo);
            return {
              ...item,
              recargo: valor,
              _recargoTocado: true,
              precio: formatearNumeroEditable(redondeado),
              _brutoSinRedondeo: bruto,
            };
          }
          return { ...item, recargo: valor, _recargoTocado: true, _brutoSinRedondeo: null };
        }
        return { ...item, recargo: valor, _brutoSinRedondeo: null };
      });
      return { ...f, presentaciones: lista };
    });
    setErrores((prev) => {
      const copia = { ...prev };
      delete copia[`pres-${idx}-recargo`];
      delete copia[`pres-${idx}-precio`];
      return copia;
    });
  };

  const cambiarPrecio = (idx, valor) => {
    setForm((f) => {
      const lista = f.presentaciones.map((item, i) => {
        if (i !== idx) return item;
        const pr = parsearNumeroEntrada(valor);
        const c = parsearNumeroEntrada(item.costo);
        const nuevoRecargo =
          Number.isFinite(c) && c > 0 && Number.isFinite(pr) && pr > 0
            ? formatearRecargoEditable(recargoDe(pr, c))
            : '';
        return {
          ...item,
          precio: valor,
          recargo: nuevoRecargo,
          _recargoTocado: false,
          _brutoSinRedondeo: null,
        };
      });
      return { ...f, presentaciones: lista };
    });
    setErrores((prev) => {
      const copia = { ...prev };
      delete copia[`pres-${idx}-precio`];
      delete copia[`pres-${idx}-recargo`];
      return copia;
    });
  };

  const cambiarPasoRedondeo = (nuevoPaso) => {
    const paso = Number(nuevoPaso);
    setPasoRedondeo(paso);
    guardarPasoRedondeo(paso);
    setForm((f) => ({
      ...f,
      presentaciones: f.presentaciones.map((item) => {
        if (!item._recargoTocado) return item;
        const c = parsearNumeroEntrada(item.costo);
        const pct = parsearRecargoEntrada(item.recargo);
        if (!Number.isFinite(c) || c <= 0 || !Number.isFinite(pct)) return item;
        const bruto = precioConRecargo(c, pct, 0);
        const redondeado = precioConRecargo(c, pct, paso);
        return {
          ...item,
          precio: formatearNumeroEditable(redondeado),
          _brutoSinRedondeo: bruto,
        };
      }),
    }));
  };

  const agregarRenglon = () => {
    const usados = new Set(form.presentaciones.map((p) => String(p.codTipoPresentacion)));
    const libre = presentaciones.find((p) => !usados.has(String(p.codTipoPresentacion)));
    const nuevo = {
      ...crearRenglonVacio(presentaciones),
      codTipoPresentacion: libre
        ? String(libre.codTipoPresentacion)
        : presentaciones[0]?.codTipoPresentacion
          ? String(presentaciones[0].codTipoPresentacion)
          : '',
    };
    setForm((f) => ({ ...f, presentaciones: [...f.presentaciones, nuevo] }));
  };

  const quitarRenglon = (idx) => {
    setForm((f) => ({
      ...f,
      presentaciones: f.presentaciones.filter((_, i) => i !== idx),
    }));
  };

  const escanearEnRenglon = async (idx) => {
    try {
      const codigo = await escanear();
      if (codigo) {
        reproducirBeepEscaneo(true);
        actualizarRenglon(idx, 'sku', codigo);
      }
    } catch (e) {
      avisar.error(`No se pudo usar la cámara: ${e.message || e}`);
    }
  };

  const elegirImagen = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setForm((f) => ({
      ...f,
      imagenArchivo: file,
      previewUrl: URL.createObjectURL(file),
    }));
    e.target.value = '';
  };

  const quitarImagen = () => {
    setForm((f) => ({
      ...f,
      imagenArchivo: null,
      previewUrl: null,
      imgUrlExistente: '',
    }));
  };

  const validar = () => {
    const nuevos = {};
    if (!form.nombre.trim()) {
      nuevos.nombre = 'Escribí el nombre del producto.';
    }
    if (form.presentaciones.length === 0) {
      nuevos.presentaciones = 'Agregá al menos un tamaño con precio.';
    }

    const codsVistos = new Set();
    form.presentaciones.forEach((p, idx) => {
      if (!p.codTipoPresentacion) {
        nuevos[`pres-${idx}-codTipoPresentacion`] = 'Elegí un tamaño.';
      } else if (codsVistos.has(String(p.codTipoPresentacion))) {
        nuevos[`pres-${idx}-codTipoPresentacion`] = 'Este tamaño ya está repetido.';
      } else {
        codsVistos.add(String(p.codTipoPresentacion));
      }

      const precio = parsearNumeroEntrada(p.precio);
      if (precio === null || errorDeNumero(precio)) {
        nuevos[`pres-${idx}-precio`] = precio > 0 ? errorDeNumero(precio) : 'Ingresá un precio válido.';
      }

      if (verCostos && p.costo.trim()) {
        const costo = parsearNumeroEntrada(p.costo);
        const maloCosto = errorDeNumero(costo);
        if (maloCosto) {
          nuevos[`pres-${idx}-costo`] = costo > 0 ? maloCosto : 'Costo inválido.';
        }
      }

      if (verCostos && p.recargo.trim()) {
        const rec = parsearRecargoEntrada(p.recargo);
        if (Number.isNaN(rec)) {
          nuevos[`pres-${idx}-recargo`] = 'Recargo inválido.';
        }
      }

      if (verStock && p.stockMinimo.trim()) {
        const sm = parsearNumeroEntrada(p.stockMinimo);
        if (!Number.isFinite(sm) || sm < 0) {
          nuevos[`pres-${idx}-stockMinimo`] = 'Stock mínimo inválido.';
        }
      }
    });

    setErrores(nuevos);
    return Object.keys(nuevos).length === 0;
  };

  const guardar = async ({ seguirCargando = false } = {}) => {
    setErrorGeneral('');
    if (!validar()) return;

    setGuardando(true);
    try {
      const fd = new FormData();
      fd.append('nombre', form.nombre.trim());
      fd.append('categorias', form.categorias.join(','));
      fd.append(
        'presentaciones',
        JSON.stringify(
          form.presentaciones.map((p) => {
            const item = {
              codTipoPresentacion: parseInt(p.codTipoPresentacion, 10),
              precio: parsearNumeroEntrada(p.precio) ?? 0,
              sku: p.sku.trim() || null,
            };
            // Vaciado a propósito = borrar el dato. Si nunca se cargó no se manda nada.
            if (verCostos && (p.costo.trim() || p._costoAntes)) item.costo = parsearNumeroEntrada(p.costo);
            if (verStock && (p.stockMinimo.trim() || p._minimoAntes)) item.stockMinimo = parsearNumeroEntrada(p.stockMinimo);
            return item;
          })
        )
      );

      if (form.imagenArchivo) {
        fd.append('imagen', form.imagenArchivo);
      } else if (esEdicion && form.imgUrlExistente) {
        fd.append('imgUrlExistente', form.imgUrlExistente);
      }

      if (esEdicion) {
        await api.upload(`/api/productos/${producto.id}`, fd, true);
      } else {
        await api.upload('/api/productos', fd);
      }

      await onGuardado();
      avisar(esEdicion ? `«${form.nombre.trim()}» actualizado` : `«${form.nombre.trim()}» creado`);

      if (seguirCargando) {
        const limpio = {
          nombre: '',
          categorias: form.categorias,
          presentaciones: [crearRenglonVacio(presentaciones)],
          imagenArchivo: null,
          previewUrl: null,
          imgUrlExistente: '',
        };
        setForm(limpio);
        setSnapshotInicial(serializarFormulario(limpio));
        setErrores({});
        requestAnimationFrame(() => {
          document.querySelector('[data-foco]')?.focus();
        });
      } else {
        onCerrar();
      }
    } catch (e) {
      setErrorGeneral(e.message || 'No se pudo guardar el producto.');
    } finally {
      setGuardando(false);
    }
  };

  const titulo = esEdicion
    ? `Editar ${producto.nombre}`
    : duplicarDe
      ? 'Duplicar producto'
      : 'Nuevo producto';

  return (
    <>
      <Hoja
        abierta={abierta}
        onCerrar={pedirCerrar}
        titulo={titulo}
        costado
        ancho="38rem"
        bloqueada={guardando}
        pie={
          soloLectura ? (
            <Boton onClick={pedirCerrar}>Cerrar</Boton>
          ) : (
            <div className="w-full flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                {esEdicion && (
                  <>
                    <Boton
                      variante="plano"
                      icono={Copy}
                      onClick={() => {
                        onCerrar();
                        onDuplicar(producto);
                      }}
                      className="!px-3"
                    >
                      Duplicar
                    </Boton>
                    <Boton
                      variante="plano"
                      icono={Trash2}
                      onClick={() => {
                        onCerrar();
                        onBaja(producto);
                      }}
                      className="!px-3 !text-red-700 dark:!text-red-300"
                    >
                      Baja
                    </Boton>
                  </>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 ml-auto">
                <Boton onClick={pedirCerrar} disabled={guardando} className="hidden sm:inline-flex">
                  Cancelar
                </Boton>
                {!esEdicion && (
                  <Boton
                    variante="secundario"
                    ocupado={guardando}
                    onClick={() => guardar({ seguirCargando: true })}
                  >
                    Guardar y cargar otro
                  </Boton>
                )}
                <Boton
                  variante="primario"
                  ocupado={guardando}
                  onClick={() => guardar({ seguirCargando: false })}
                >
                  Guardar
                </Boton>
              </div>
            </div>
          )
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!soloLectura) guardar({ seguirCargando: false });
          }}
          className="space-y-5"
        >
          {soloLectura && (
            <p className="text-sm rounded-md bg-slate-100 dark:bg-slate-700 px-3 py-2 text-slate-700 dark:text-slate-200">
              Sin conexión: estás viendo la ficha en modo lectura.
            </p>
          )}

          {errorGeneral && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-md border border-red-700/60 dark:border-red-400/60 bg-red-50 dark:bg-red-950/40 px-3 py-2.5 text-sm font-medium text-red-900 dark:text-red-100"
            >
              <AlertTriangle size={17} className="shrink-0 mt-0.5" aria-hidden="true" />
              <span>{errorGeneral}</span>
            </div>
          )}

          {/* Nombre + aviso de parecido */}
          <div>
            <Campo etiqueta="Nombre" error={errores.nombre}>
              <input
                type="text"
                data-foco
                disabled={soloLectura}
                placeholder="Ej: Sabrosito Perro Adulto"
                value={form.nombre}
                onChange={(e) => {
                  setForm((f) => ({ ...f, nombre: e.target.value }));
                  if (errores.nombre) setErrores((prev) => ({ ...prev, nombre: undefined }));
                }}
              />
            </Campo>
            {parecido && !soloLectura && (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-md border border-brand-300 dark:border-brand-700 bg-brand-50 dark:bg-brand-950/40 px-3 py-2 text-sm">
                <span>
                  Ya existe uno parecido: <strong>{parecido.nombre}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => onAbrirExistente(parecido)}
                  className="font-semibold text-brand-800 dark:text-brand-300 underline underline-offset-2"
                >
                  Abrir ese producto
                </button>
              </div>
            )}
          </div>

          {/* Categorías por chips con alta rápida */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                Categorías
              </span>
              {!soloLectura && (
                <button
                  type="button"
                  onClick={() => setNuevaCatAbierta((v) => !v)}
                  className="text-xs font-semibold text-brand-700 dark:text-brand-300 hover:underline inline-flex items-center gap-1"
                >
                  <Plus size={14} aria-hidden="true" /> Nueva categoría
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Categorías del producto">
              {categorias.map((c) => {
                const activa = form.categorias.includes(c.codCategoria);
                return (
                  <button
                    key={c.codCategoria}
                    type="button"
                    disabled={soloLectura}
                    aria-pressed={activa}
                    onClick={() => toggleCategoria(c.codCategoria)}
                    className={`min-h-[36px] px-3 rounded-full text-sm font-medium border transition-colors ${
                      activa
                        ? 'bg-brand-700 border-brand-700 text-white dark:bg-brand-300 dark:border-brand-300 dark:text-tinta'
                        : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    {c.nombreCategoria}
                  </button>
                );
              })}
              {categorias.length === 0 && (
                <span className="text-sm text-slate-500">Todavía no hay categorías cargadas.</span>
              )}
            </div>
            {nuevaCatAbierta && (
              <div className="mt-2 flex gap-2">
                <input
                  type="text"
                  aria-label="Nombre de la nueva categoría"
                  placeholder="Ej: Perro, Gato, Accesorios"
                  value={nuevaCatNombre}
                  onChange={(e) => setNuevaCatNombre(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      crearCategoriaRapida();
                    }
                  }}
                  className="input-base h-10 flex-1"
                />
                <Boton
                  variante="primario"
                  ocupado={creandoCat}
                  onClick={crearCategoriaRapida}
                  className="!min-h-[40px]"
                >
                  Crear
                </Boton>
              </div>
            )}
          </div>

          {/* Presentaciones como renglones */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                Tamaños y precios
              </span>
              <div className="flex items-center gap-3">
                {verCostos && (
                  <div className="flex items-center gap-1.5">
                    <label
                      htmlFor="ficha-redondeo"
                      className="text-xs font-semibold text-slate-600 dark:text-slate-300"
                    >
                      Redondeo
                    </label>
                    <select
                      id="ficha-redondeo"
                      disabled={soloLectura}
                      value={pasoRedondeo}
                      onChange={(e) => cambiarPasoRedondeo(e.target.value)}
                      className="input-base h-8 !w-auto !py-0 px-2 text-xs font-medium"
                    >
                      {PASOS_REDONDEO.map((op) => (
                        <option key={op.valor} value={op.valor}>
                          {op.texto}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                {!soloLectura && (
                  <button
                    type="button"
                    onClick={agregarRenglon}
                    className="text-xs font-semibold text-brand-700 dark:text-brand-300 hover:underline inline-flex items-center gap-1"
                  >
                    <Plus size={14} aria-hidden="true" /> Agregar tamaño
                  </button>
                )}
              </div>
            </div>

            {errores.presentaciones && (
              <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-300 mb-2">
                {errores.presentaciones}
              </p>
            )}

            <div className="space-y-3">
              {form.presentaciones.map((p, idx) => (
                <div
                  key={p._uid}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/50 p-3 space-y-2.5"
                >
                  <div className="flex items-start gap-2">
                    <div className="flex-1 min-w-0">
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Tamaño
                      </label>
                      <div className="flex gap-1.5">
                        <select
                          aria-label={`Tamaño renglón ${idx + 1}`}
                          disabled={soloLectura}
                          value={p.codTipoPresentacion}
                          onChange={(e) =>
                            actualizarRenglon(idx, 'codTipoPresentacion', e.target.value)
                          }
                          className={`input-base h-10 flex-1 ${
                            errores[`pres-${idx}-codTipoPresentacion`]
                              ? '!border-red-700 dark:!border-red-400'
                              : ''
                          }`}
                        >
                          <option value="">Elegir…</option>
                          {[...presentaciones].sort((a, b) => ORDEN.compare(a.nombreTipoPresentacion, b.nombreTipoPresentacion)).map((tp) => (
                            <option key={tp.codTipoPresentacion} value={tp.codTipoPresentacion}>
                              {tp.nombreTipoPresentacion}
                            </option>
                          ))}
                        </select>
                        {!soloLectura && (
                          <button
                            type="button"
                            onClick={() => setNuevoTamIdx(nuevoTamIdx === idx ? null : idx)}
                            title="Crear tamaño nuevo"
                            aria-label="Crear tamaño nuevo"
                            className="h-10 px-2.5 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs font-semibold text-brand-700 dark:text-brand-300 hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap"
                          >
                            + Nuevo
                          </button>
                        )}
                      </div>
                      {errores[`pres-${idx}-codTipoPresentacion`] && (
                        <p className="mt-1 text-xs font-medium text-red-700 dark:text-red-300">
                          {errores[`pres-${idx}-codTipoPresentacion`]}
                        </p>
                      )}
                    </div>

                    {!soloLectura && form.presentaciones.length > 1 && (
                      <BotonIcono
                        icono={Trash2}
                        etiqueta={`Quitar tamaño ${idx + 1}`}
                        onClick={() => quitarRenglon(idx)}
                        className="mt-5 !w-10 !h-10 hover:!text-red-700 dark:hover:!text-red-300"
                      />
                    )}
                  </div>

                  {nuevoTamIdx === idx && (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        aria-label="Nombre del tamaño nuevo"
                        placeholder="Ej: 7,5kg, Bolsa 20kg, Unidad"
                        value={nuevoTamNombre}
                        onChange={(e) => setNuevoTamNombre(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            crearTamanoRapido(idx);
                          }
                        }}
                        className="input-base h-9 flex-1 text-sm"
                      />
                      <Boton
                        variante="primario"
                        ocupado={creandoTam}
                        onClick={() => crearTamanoRapido(idx)}
                        className="!min-h-[36px] !px-3 text-sm"
                      >
                        Crear
                      </Boton>
                    </div>
                  )}

                  {verCostos ? (
                    <div className="space-y-2">
                      {/* Orden pedido: Costo -> Recargo % -> Precio */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div>
                          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                            Costo ($)
                          </label>
                          <input
                            type="text"
                            inputMode="decimal"
                            aria-label={`Costo renglón ${idx + 1}`}
                            disabled={soloLectura}
                            placeholder="Opcional"
                            value={p.costo}
                            onChange={(e) => cambiarCosto(idx, e.target.value)}
                            className={`input-base h-10 text-right tabular-nums ${
                              errores[`pres-${idx}-costo`]
                                ? '!border-red-700 dark:!border-red-400'
                                : ''
                            }`}
                          />
                          {errores[`pres-${idx}-costo`] && (
                            <p className="mt-1 text-xs font-medium text-red-700 dark:text-red-300">
                              {errores[`pres-${idx}-costo`]}
                            </p>
                          )}
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                            Recargo (%)
                          </label>
                          <div className="relative">
                            <input
                              type="text"
                              inputMode="decimal"
                              aria-label={`Recargo renglón ${idx + 1}`}
                              disabled={soloLectura}
                              placeholder="Ej: 30"
                              value={p.recargo}
                              onChange={(e) => cambiarRecargo(idx, e.target.value)}
                              className={`input-base h-10 pr-7 text-right tabular-nums ${
                                errores[`pres-${idx}-recargo`]
                                  ? '!border-red-700 dark:!border-red-400'
                                  : ''
                              }`}
                            />
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-500 dark:text-slate-400"
                            >
                              %
                            </span>
                          </div>
                          {errores[`pres-${idx}-recargo`] && (
                            <p className="mt-1 text-xs font-medium text-red-700 dark:text-red-300">
                              {errores[`pres-${idx}-recargo`]}
                            </p>
                          )}
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                            Precio ($)
                          </label>
                          <input
                            type="text"
                            inputMode="decimal"
                            data-precio-sku={p.sku || undefined}
                            aria-label={`Precio renglón ${idx + 1}`}
                            disabled={soloLectura}
                            placeholder="0"
                            value={p.precio}
                            onChange={(e) => cambiarPrecio(idx, e.target.value)}
                            className={`input-base h-10 text-right tabular-nums font-semibold ${
                              errores[`pres-${idx}-precio`]
                                ? '!border-red-700 dark:!border-red-400'
                                : ''
                            }`}
                          />
                          {errores[`pres-${idx}-precio`] && (
                            <p className="mt-1 text-xs font-medium text-red-700 dark:text-red-300">
                              {errores[`pres-${idx}-precio`]}
                            </p>
                          )}
                        </div>
                      </div>

                      <ResumenRecargo
                        precio={p.precio}
                        costo={p.costo}
                        brutoSinRedondeo={p._brutoSinRedondeo}
                        recargoTocado={p._recargoTocado}
                      />

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-0.5">
                        <div>
                          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                            Código de barras
                          </label>
                          <div className="flex gap-1.5">
                            <input
                              type="text"
                              aria-label={`Código renglón ${idx + 1}`}
                              disabled={soloLectura}
                              placeholder="Opcional"
                              value={p.sku}
                              onChange={(e) => actualizarRenglon(idx, 'sku', e.target.value)}
                              className="input-base h-10 flex-1 font-mono text-sm"
                            />
                            {!soloLectura && (
                              <BotonIcono
                                icono={ScanLine}
                                etiqueta={`Escanear código renglón ${idx + 1}`}
                                onClick={() => escanearEnRenglon(idx)}
                                className="!w-10 !h-10 border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800"
                              />
                            )}
                          </div>
                        </div>

                        {verStock && (
                          <div>
                            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                              Stock mínimo
                            </label>
                            <input
                              type="text"
                              inputMode="decimal"
                              aria-label={`Stock mínimo renglón ${idx + 1}`}
                              disabled={soloLectura}
                              placeholder="Opcional"
                              value={p.stockMinimo}
                              onChange={(e) => actualizarRenglon(idx, 'stockMinimo', e.target.value)}
                              className={`input-base h-10 text-right tabular-nums ${
                                errores[`pres-${idx}-stockMinimo`]
                                  ? '!border-red-700 dark:!border-red-400'
                                  : ''
                              }`}
                            />
                            {errores[`pres-${idx}-stockMinimo`] && (
                              <p className="mt-1 text-xs font-medium text-red-700 dark:text-red-300">
                                {errores[`pres-${idx}-stockMinimo`]}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          Precio ($)
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          data-precio-sku={p.sku || undefined}
                          aria-label={`Precio renglón ${idx + 1}`}
                          disabled={soloLectura}
                          placeholder="0"
                          value={p.precio}
                          onChange={(e) => actualizarRenglon(idx, 'precio', e.target.value)}
                          className={`input-base h-10 text-right tabular-nums font-semibold ${
                            errores[`pres-${idx}-precio`]
                              ? '!border-red-700 dark:!border-red-400'
                              : ''
                          }`}
                        />
                        {errores[`pres-${idx}-precio`] && (
                          <p className="mt-1 text-xs font-medium text-red-700 dark:text-red-300">
                            {errores[`pres-${idx}-precio`]}
                          </p>
                        )}
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          Código de barras
                        </label>
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            aria-label={`Código renglón ${idx + 1}`}
                            disabled={soloLectura}
                            placeholder="Opcional"
                            value={p.sku}
                            onChange={(e) => actualizarRenglon(idx, 'sku', e.target.value)}
                            className="input-base h-10 flex-1 font-mono text-sm"
                          />
                          {!soloLectura && (
                            <BotonIcono
                              icono={ScanLine}
                              etiqueta={`Escanear código renglón ${idx + 1}`}
                              onClick={() => escanearEnRenglon(idx)}
                              className="!w-10 !h-10 border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800"
                            />
                          )}
                        </div>
                      </div>

                      {verStock && (
                        <div>
                          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                            Stock mínimo
                          </label>
                          <input
                            type="text"
                            inputMode="decimal"
                            aria-label={`Stock mínimo renglón ${idx + 1}`}
                            disabled={soloLectura}
                            placeholder="Opcional"
                            value={p.stockMinimo}
                            onChange={(e) => actualizarRenglon(idx, 'stockMinimo', e.target.value)}
                            className={`input-base h-10 text-right tabular-nums ${
                              errores[`pres-${idx}-stockMinimo`]
                                ? '!border-red-700 dark:!border-red-400'
                                : ''
                            }`}
                          />
                          {errores[`pres-${idx}-stockMinimo`] && (
                            <p className="mt-1 text-xs font-medium text-red-700 dark:text-red-300">
                              {errores[`pres-${idx}-stockMinimo`]}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Foto opcional (sin caja vacía gigante) */}
          <div>
            <span className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
              Foto (opcional)
            </span>
            <div className="flex flex-wrap items-center gap-3">
              {form.previewUrl && (
                <div className="relative">
                  <img
                    src={form.previewUrl}
                    alt="Vista previa del producto"
                    className="w-16 h-16 rounded-md object-cover border border-slate-300 dark:border-slate-600"
                  />
                  {!soloLectura && (
                    <button
                      type="button"
                      onClick={quitarImagen}
                      aria-label="Quitar foto"
                      className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-tinta text-white flex items-center justify-center shadow"
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
              )}
              {!soloLectura && (
                <div className="flex flex-wrap gap-2">
                  <input
                    ref={archivoRef}
                    type="file"
                    accept="image/*"
                    onChange={elegirImagen}
                    className="hidden"
                  />
                  <input
                    ref={camaraRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={elegirImagen}
                    className="hidden"
                  />
                  <Boton
                    icono={Upload}
                    onClick={() => archivoRef.current?.click()}
                    className="!min-h-[40px] text-sm"
                  >
                    {form.previewUrl ? 'Cambiar foto' : 'Subir archivo'}
                  </Boton>
                  <Boton
                    icono={Camera}
                    onClick={() => camaraRef.current?.click()}
                    className="!min-h-[40px] text-sm"
                  >
                    Sacar foto
                  </Boton>
                </div>
              )}
            </div>
          </div>
        </form>
      </Hoja>

      {/* Aviso de cambios sin guardar */}
      <Hoja
        abierta={confirmarDescarte}
        onCerrar={() => setConfirmarDescarte(false)}
        titulo="Cambios sin guardar"
        ancho="26rem"
        pie={
          <>
            <Boton onClick={() => setConfirmarDescarte(false)}>Seguir editando</Boton>
            <Boton
              variante="peligro"
              onClick={() => {
                setConfirmarDescarte(false);
                onCerrar();
              }}
            >
              Descartar cambios
            </Boton>
          </>
        }
      >
        <p className="text-slate-700 dark:text-slate-300">
          Modificaste datos de este producto. Si cerrás ahora, vas a perder esos cambios.
        </p>
      </Hoja>
    </>
  );
}
