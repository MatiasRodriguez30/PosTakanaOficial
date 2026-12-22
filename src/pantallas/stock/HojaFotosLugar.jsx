import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, Camera, ImagePlus, Minus, Plus, Search, Sparkles, Trash2, X,
} from 'lucide-react';
import { api, getApiUrl } from '../../api';
import { buscar, buscarPorCodigo } from '../../buscarLocal';
import { useCatalogo } from '../../catalogo';
import { useLector } from '../../escaner';
import { reproducirBeepEscaneo } from '../../formato';
import { achicarImagenEnCliente } from '../../fotos';
import { avisar, Boton, BotonIcono, Hoja, MensajeError } from '../../ui';
import ElegirEstante from './ElegirEstante';
import FotoMarcada from './FotoMarcada';
import { guardarUltimoLugar, leerUltimoLugar, loQueHabia, parteDeLaFoto } from './helpersLugares';

const MAX_FOTOS = 6;

export default function HojaFotosLugar({ abierta, onCerrar, lugares, estantes = [], esAdmin = false, onGuardado }) {
  const { productos } = useCatalogo();

  const [codLugar, setCodLugar] = useState(null);
  const [codEstante, setCodEstante] = useState(undefined); // null = todo el lugar; undefined = falta elegir
  const [paso, setPaso] = useState('fotos'); // 'fotos' | 'analizando' | 'revisar'
  const [fotosLocales, setFotosLocales] = useState([]); // [{ id, file, url }]
  const [rutasSubidas, setRutasSubidas] = useState([]); // ['/static/uploads/revisiones/...']
  const [items, setItems] = useState([]); // [{ idProductoTipoPresentacion, producto, presentacion, cantidad, confianza }]
  const [dudas, setDudas] = useState([]);
  const [vistas, setVistas] = useState([]); // cada bolsa vista: [{ foto, caja, texto, kg, idProducto }]
  const [mirando, setMirando] = useState(null);
  const [completa, setCompleta] = useState(false);
  const [errorIA, setErrorIA] = useState('');
  const [errorGuardar, setErrorGuardar] = useState('');
  const [guardando, setGuardando] = useState(false);

  // Buscador para agregar un producto que la IA no vio o en carga manual
  const [busqueda, setBusqueda] = useState('');

  const camaraRef = useRef(null);
  const galeriaRef = useRef(null);
  const abortRef = useRef(null);

  // Elegir el último lugar usado o el primero disponible al abrir
  useEffect(() => {
    if (!abierta) return;
    const ultimo = leerUltimoLugar();
    const valido = lugares.find((l) => l.codLugar === ultimo) || lugares[0];
    setCodLugar(valido ? valido.codLugar : null);
  }, [abierta, lugares]);

  // Limpiar URLs de miniaturas al desmontar
  useEffect(() => () => {
    fotosLocales.forEach((f) => URL.revokeObjectURL(f.url));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const lugarActual = useMemo(
    () => lugares.find((l) => l.codLugar === codLugar) || lugares[0] || null,
    [lugares, codLugar]
  );

  const estantesLugar = useMemo(() => estantes.filter((e) => e.codLugar === lugarActual?.codLugar), [estantes, lugarActual]);
  const estante = estantesLugar.find((e) => e.codEstante === codEstante) || null;
  const faltaEstante = estantesLugar.length > 0 && !estante && codEstante !== null;
  const destino = estante?.nombre || lugarActual?.nombre || 'este lugar';

  // Lo reconocido es de un lugar o estante: si se cambia, no puede quedar anotado en el otro.
  const olvidarReconocido = () => { setItems([]); setRutasSubidas([]); setDudas([]); setVistas([]); setCompleta(false); };
  const elegirEstante = (cod) => {
    if (cod !== codEstante) olvidarReconocido();
    setCodEstante(cod);
  };
  const elegirLugar = (cod) => {
    if (cod !== codLugar) { olvidarReconocido(); setCodEstante(undefined); }
    setCodLugar(cod);
    guardarUltimoLugar(cod);
  };

  const resetearYcerrar = () => {
    abortRef.current?.abort();
    fotosLocales.forEach((f) => URL.revokeObjectURL(f.url));
    setFotosLocales([]);
    setRutasSubidas([]);
    setItems([]);
    setDudas([]);
    setVistas([]);
    setMirando(null);
    setCompleta(false);
    setErrorIA('');
    setErrorGuardar('');
    setBusqueda('');
    setPaso('fotos');
    setCodEstante(undefined);
    onCerrar();
  };

  const agregarArchivos = (fileList) => {
    const nuevos = Array.from(fileList || []).filter((f) => f.type.startsWith('image/') || !f.type);
    if (!nuevos.length) return;
    setErrorIA('');
    setFotosLocales((prev) => {
      const espacio = Math.max(0, MAX_FOTOS - prev.length);
      const aSumar = nuevos.slice(0, espacio).map((file) => ({
        id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        file,
        url: URL.createObjectURL(file),
      }));
      if (nuevos.length > espacio) {
        avisar(`Máximo ${MAX_FOTOS} fotos por tanda`);
      }
      return [...prev, ...aSumar];
    });
  };

  const quitarFoto = (id) => {
    setFotosLocales((prev) => {
      const target = prev.find((f) => f.id === id);
      if (target) URL.revokeObjectURL(target.url);
      return prev.filter((f) => f.id !== id);
    });
  };

  const analizarConIA = async () => {
    if (!lugarActual || fotosLocales.length === 0) return;
    setErrorIA('');
    setPaso('analizando');

    const ctrl = new AbortController();
    abortRef.current = ctrl;

    try {
      const achicadas = await Promise.all(
        fotosLocales.map((f) => achicarImagenEnCliente(f.file, 1600))
      );
      if (ctrl.signal.aborted) return;

      const fd = new FormData();
      achicadas.forEach((f) => fd.append('fotos', f, f.name || 'foto.webp'));

      const token = localStorage.getItem('TAKANA_TOKEN');
      const resp = await fetch(`${getApiUrl()}/api/lugares/${lugarActual.codLugar}/analizar`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: fd,
        signal: ctrl.signal,
      });

      const data = await resp.json().catch(() => null);
      if (!resp.ok) {
        throw new Error(data?.detail || `No se pudieron analizar las fotos (error ${resp.status})`);
      }

      const propuestos = Array.isArray(data?.items) ? data.items : [];
      // Lo que estaba en el estante y ahora no se ve puede estar tapado: se pregunta, no se borra solo.
      for (const antes of loQueHabia(estante)) {
        if (!propuestos.some((p) => p.idProductoTipoPresentacion === antes.idProductoTipoPresentacion)) propuestos.push({ ...antes, confianza: 0, noSeVe: true });
      }
      // Lo de confianza < 0.6 siempre arriba
      propuestos.sort((a, b) => Number(a.confianza >= 0.6) - Number(b.confianza >= 0.6));

      setRutasSubidas(Array.isArray(data?.fotos) ? data.fotos : []);
      setItems((prev) => {
        // Conserva correcciones previas si la persona reintentó
        if (prev.length === 0) return propuestos;
        const mapa = new Map(prev.map((i) => [i.idProductoTipoPresentacion, i]));
        for (const it of propuestos) {
          if (!mapa.has(it.idProductoTipoPresentacion)) mapa.set(it.idProductoTipoPresentacion, it);
        }
        return Array.from(mapa.values()).sort(
          (a, b) => Number((a.confianza ?? 1) >= 0.6) - Number((b.confianza ?? 1) >= 0.6)
        );
      });
      setDudas(Array.isArray(data?.dudas) ? data.dudas : []);
      setVistas(Array.isArray(data?.vistas) ? data.vistas : []);
      setMirando(null);
      setPaso('revisar');
    } catch (e) {
      if (e?.name === 'AbortError') {
        setPaso('fotos');
        return;
      }
      // Si falla IA o red: no se pierden las fotos ni lo corregido
      setErrorIA(
        e?.message || 'Sin conexión o error al reconocer las fotos. Podés seguir cargando a mano.'
      );
      setPaso('fotos');
    } finally {
      abortRef.current = null;
    }
  };

  const cargarAMano = () => {
    if (estante && !items.length) setItems(loQueHabia(estante));
    setPaso('revisar');
  };

  const cancelarAnalisis = () => {
    abortRef.current?.abort();
    setPaso('fotos');
  };

  const agregarPresentacion = (prod, ptp) => {
    setItems((prev) => {
      const idx = prev.findIndex((i) => i.idProductoTipoPresentacion === ptp.id);
      if (idx >= 0) {
        return prev.map((i, k) => (k === idx ? { ...i, cantidad: i.cantidad + 1 } : i));
      }
      return [
        ...prev,
        {
          idProductoTipoPresentacion: ptp.id,
          id: ptp.id,
          idProducto: prod.id,
          producto: prod.nombre,
          presentacion: ptp.tipo_presentacion?.nombreTipoPresentacion || '',
          cantidad: 1,
          confianza: 1,
        },
      ];
    });
    setBusqueda('');
  };

  useLector(
    (codigo) => {
      const hallado = buscarPorCodigo(productos, codigo);
      reproducirBeepEscaneo(!!hallado);
      if (!hallado) {
        avisar.error(`El código ${codigo} no está cargado en ningún producto`);
        return;
      }
      agregarPresentacion(hallado.producto, hallado.presentacion);
      avisar(`Agregado ${hallado.producto.nombre}`);
    },
    { activo: abierta && paso === 'revisar' }
  );

  const resultadosBusqueda = useMemo(() => {
    const q = busqueda.trim();
    if (!q) return [];
    return buscar(productos, q, { limite: 6 });
  }, [productos, busqueda]);

  const cambiarCantidad = (idPtp, nueva) => {
    const n = Number(nueva);
    if (!Number.isFinite(n) || n < 0) return;
    setItems((prev) =>
      prev.map((i) => (i.idProductoTipoPresentacion === idPtp ? { ...i, cantidad: n } : i))
    );
  };

  const quitarItem = (idPtp) => {
    setItems((prev) => prev.filter((i) => i.idProductoTipoPresentacion !== idPtp));
  };

  const guardarRevision = async () => {
    if (!lugarActual) return;
    if (items.length === 0 && !completa && !estante) {
      setErrorGuardar('Agregá al menos un producto o marcá la revisión completa.');
      return;
    }
    setErrorGuardar('');
    setGuardando(true);
    try {
      await api.post(`/api/lugares/${lugarActual.codLugar}/revision`, {
        items: items.map((i) => ({
          idProductoTipoPresentacion: i.idProductoTipoPresentacion,
          cantidad: i.cantidad,
        })),
        completa: completa && !estante,
        codEstante: estante?.codEstante ?? null,
        fotos: rutasSubidas,
      });
      avisar(`Guardado en ${destino}`);
      await onGuardado();
      resetearYcerrar();
    } catch (e) {
      // No pierde lo corregido si falla la red
      setErrorGuardar(e?.message || 'No se pudo guardar la revisión. Revisá tu conexión e intentá de nuevo.');
    } finally {
      setGuardando(false);
    }
  };

  const titulo =
    paso === 'analizando'
      ? 'Reconociendo fotos…'
      : paso === 'revisar'
        ? `Revisá lo que hay en ${destino}`
        : 'Sacar fotos por lugar';

  return (
    <Hoja
      abierta={abierta}
      onCerrar={resetearYcerrar}
      titulo={titulo}
      ancho="38rem"
      bloqueada={guardando}
      pie={
        paso === 'fotos' ? (
          <div className="w-full flex flex-wrap items-center justify-between gap-2">
            <Boton variante="plano" disabled={faltaEstante} onClick={cargarAMano} className="!px-3 text-sm">
              Cargar a mano
            </Boton>
            <div className="flex gap-2 ml-auto">
              <Boton onClick={resetearYcerrar}>Cancelar</Boton>
              <Boton
                variante="primario"
                icono={Sparkles}
                disabled={!lugarActual || faltaEstante || fotosLocales.length === 0}
                onClick={analizarConIA}
              >
                Reconocer ({fotosLocales.length})
              </Boton>
            </div>
          </div>
        ) : paso === 'analizando' ? (
          <Boton onClick={cancelarAnalisis} className="w-full sm:w-auto">
            Cancelar
          </Boton>
        ) : (
          <div className="w-full flex flex-wrap items-center justify-between gap-2">
            <Boton variante="plano" onClick={() => setPaso('fotos')} disabled={guardando}>
              Volver a fotos
            </Boton>
            <Boton
              variante="primario"
              ocupado={guardando}
              onClick={guardarRevision}
              className="flex-1 sm:flex-initial"
            >
              Guardar en {destino}
            </Boton>
          </div>
        )
      }
    >
      {paso === 'fotos' && (
        <div className="space-y-4">
          {/* Paso 1: Elegir lugar */}
          <div>
            <span className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
              1. ¿Dónde estás sacando fotos?
            </span>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Lugar">
              {lugares.map((l) => (
                <button
                  key={l.codLugar}
                  type="button"
                  role="radio"
                  aria-checked={lugarActual?.codLugar === l.codLugar}
                  onClick={() => elegirLugar(l.codLugar)}
                  className={`min-h-[44px] px-4 rounded-md border-2 font-semibold text-sm transition-colors ${
                    lugarActual?.codLugar === l.codLugar
                      ? 'border-brand-700 bg-brand-700 text-white'
                      : 'border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  {l.nombre}
                  {l.vende ? ' (vende)' : ''}
                </button>
              ))}
            </div>
          </div>

          {lugarActual && (
            <ElegirEstante key={lugarActual.codLugar} lugar={lugarActual} estantes={estantesLugar} valor={estantesLugar.length ? codEstante : undefined} onElegir={elegirEstante} esAdmin={esAdmin} onCambio={onGuardado} />
          )}

          {/* Cámara y galería */}
          <div>
            <span className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
              {estantesLugar.length || esAdmin ? 3 : 2}. Sacá hasta {MAX_FOTOS} fotos de las bolsas{estante && ` de ${estante.nombre}`}
            </span>
            <input
              ref={camaraRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => {
                agregarArchivos(e.target.files);
                e.target.value = '';
              }}
              className="hidden"
              aria-label="Sacar foto con la cámara"
            />
            <input
              ref={galeriaRef}
              type="file"
              accept="image/*"
              multiple
              onChange={(e) => {
                agregarArchivos(e.target.files);
                e.target.value = '';
              }}
              className="hidden"
              aria-label="Elegir fotos de la galería"
            />
            <div className="grid grid-cols-2 gap-2">
              <Boton
                variante="primario"
                icono={Camera}
                disabled={fotosLocales.length >= MAX_FOTOS}
                onClick={() => camaraRef.current?.click()}
                className="!min-h-[52px]"
              >
                Sacar foto
              </Boton>
              <Boton
                variante="secundario"
                icono={ImagePlus}
                disabled={fotosLocales.length >= MAX_FOTOS}
                onClick={() => galeriaRef.current?.click()}
                className="!min-h-[52px]"
              >
                Galería
              </Boton>
            </div>
          </div>

          {fotosLocales.length > 0 && (
            <div className="grid grid-cols-3 gap-2">
              {fotosLocales.map((f, idx) => (
                <div key={f.id} className="relative aspect-square rounded-lg overflow-hidden border border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-900">
                  <img src={f.url} alt={`Foto ${idx + 1}`} className="w-full h-full object-cover" />
                  <button
                    type="button"
                    aria-label={`Quitar foto ${idx + 1}`}
                    onClick={() => quitarFoto(f.id)}
                    className="absolute top-1 right-1 w-8 h-8 rounded-full bg-tinta/85 text-white flex items-center justify-center"
                  >
                    <X size={16} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {errorIA && (
            <div className="space-y-2">
              <MensajeError>{errorIA}</MensajeError>
              <div className="flex gap-2">
                <Boton variante="secundario" onClick={cargarAMano} className="flex-1">
                  Seguir a mano
                </Boton>
              </div>
            </div>
          )}
        </div>
      )}

      {paso === 'analizando' && (
        <div role="status" className="py-12 flex flex-col items-center text-center gap-4">
          <span className="w-10 h-10 rounded-full border-4 border-brand-700 dark:border-etiqueta-400 border-t-transparent animate-spin" />
          <div>
            <p className="text-lg font-bold">Reconociendo…</p>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Analizando {fotosLocales.length} {fotosLocales.length === 1 ? 'foto' : 'fotos'} de{' '}
              {destino}. Puede tardar unos segundos.
            </p>
          </div>
        </div>
      )}

      {paso === 'revisar' && (
        <div className="space-y-4">
          {errorGuardar && <MensajeError>{errorGuardar}</MensajeError>}

          {dudas.length > 0 && (
            <div className="rounded-md border border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-900 px-3.5 py-2.5 text-sm">
              <p className="font-semibold flex items-center gap-1.5 mb-1">
                <AlertTriangle size={15} aria-hidden="true" /> Esto también se vio, pero no se puede anotar solo:
              </p>
              <ul className="list-disc pl-5 space-y-0.5 text-slate-700 dark:text-slate-300">
                {dudas.map((d, i) => (
                  <li key={i}>{d}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Lista para corregir */}
          {items.length > 0 ? (
            <ul
              aria-label="Productos a revisar"
              className="divide-y divide-slate-200 dark:divide-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden"
            >
              {items.map((it) => {
                const dudoso = (it.confianza ?? 1) < 0.6;
                const enFoto = vistas.filter((v) => v.idProducto === it.idProducto && v.foto === it.foto);
                const abierta = mirando === it.idProductoTipoPresentacion;
                return (
                  <li
                    key={it.idProductoTipoPresentacion}
                    className={`p-3 flex flex-wrap items-center justify-between gap-2 ${
                      dudoso ? 'bg-red-50/70 dark:bg-red-950/30' : 'bg-white dark:bg-slate-900/40'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold leading-snug">{it.producto}</span>
                        <span className="text-sm text-slate-600 dark:text-slate-400">
                          {it.presentacion}
                        </span>
                        {dudoso && (
                          <span className="badge-base bg-red-100 dark:bg-red-950 text-red-800 dark:text-red-200 font-semibold">
                            Revisá
                          </span>
                        )}
                      </div>
                      {it.noSeVe && <p className="text-sm">Antes estaba y en estas fotos no se ve. Si ya no está, sacalo.</p>}
                      {enFoto.length > 0 && rutasSubidas[it.foto] && (
                        <button type="button" aria-expanded={abierta} onClick={() => setMirando(abierta ? null : it.idProductoTipoPresentacion)}
                          className="min-h-[40px] text-left text-sm underline underline-offset-4">
                          {abierta ? 'Ocultar la foto' : `Foto ${it.foto + 1}: ${parteDeLaFoto(enFoto[0].caja)}`}
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <BotonIcono
                        icono={Minus}
                        etiqueta={`Restar 1 a ${it.producto}`}
                        onClick={() => cambiarCantidad(it.idProductoTipoPresentacion, Math.max(0, it.cantidad - 1))}
                        className="border border-slate-300 dark:border-slate-600 !w-10 !h-10"
                      />
                      <input
                        type="number"
                        min="0"
                        step="1"
                        inputMode="numeric"
                        aria-label={`Cantidad de ${it.producto} ${it.presentacion}`}
                        value={it.cantidad}
                        onChange={(e) =>
                          cambiarCantidad(it.idProductoTipoPresentacion, e.target.value === '' ? 0 : Number(e.target.value))
                        }
                        className="input-base h-10 !w-16 text-center font-mono font-bold tabular-nums !px-1"
                      />
                      <BotonIcono
                        icono={Plus}
                        etiqueta={`Sumar 1 a ${it.producto}`}
                        onClick={() => cambiarCantidad(it.idProductoTipoPresentacion, it.cantidad + 1)}
                        className="border border-slate-300 dark:border-slate-600 !w-10 !h-10"
                      />
                      <BotonIcono
                        icono={Trash2}
                        etiqueta={`Quitar ${it.producto}`}
                        onClick={() => quitarItem(it.idProductoTipoPresentacion)}
                        className="!w-10 !h-10 hover:!text-red-700 dark:hover:!text-red-300"
                      />
                    </div>
                    {abierta && enFoto.length > 0 && (
                      <div className="basis-full"><FotoMarcada ruta={rutasSubidas[it.foto]} cajas={enFoto.map((v) => v.caja)} alt={`${it.producto} en la foto ${it.foto + 1}`} /></div>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Todavía no hay productos en la lista. Buscá abajo o pasá el lector de códigos para agregar.
            </p>
          )}

          {/* Agregar producto faltante por buscador o lector */}
          <div className="space-y-2">
            <label htmlFor="buscar-agregar-lugar" className="block text-sm font-semibold">
              Agregar otro producto (o pasá el lector)
            </label>
            <div className="relative">
              <Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" aria-hidden="true" />
              <input
                id="buscar-agregar-lugar"
                type="text"
                autoComplete="off"
                placeholder="Buscar: dogui 15, sabrosito…"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                className="input-base h-11 !pl-9"
              />
            </div>
            {resultadosBusqueda.length > 0 && (
              <ul className="border border-slate-200 dark:border-slate-700 rounded-lg divide-y divide-slate-200 dark:divide-slate-700 max-h-48 overflow-y-auto">
                {resultadosBusqueda.map(({ producto }) => (
                  <li key={producto.id} className="p-2.5 space-y-1.5 bg-white dark:bg-slate-900">
                    <p className="text-sm font-semibold">{producto.nombre}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {(producto.presentaciones || []).map((ptp) => (
                        <button
                          key={ptp.id}
                          type="button"
                          onClick={() => agregarPresentacion(producto, ptp)}
                          className="min-h-[36px] px-2.5 rounded border border-slate-300 dark:border-slate-600 hover:border-brand-700 text-xs font-medium"
                        >
                          + {ptp.tipo_presentacion?.nombreTipoPresentacion || 'Presentación'}
                        </button>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Casilla de revisión completa */}
          {estante ? (
            <p className="text-sm text-slate-600 dark:text-slate-400">Al guardar, {estante.nombre} queda con esta lista. Lo que saques deja de figurar en este estante.</p>
          ) : <label className="flex items-start gap-3 p-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900/50 cursor-pointer">
            <input
              type="checkbox"
              checked={completa}
              onChange={(e) => setCompleta(e.target.checked)}
              className="mt-1 w-5 h-5 accent-brand-700 dark:accent-brand-400 dark:[color-scheme:dark] shrink-0"
            />
            <span className="text-sm">
              <strong className="block">
                En las fotos está todo lo que hay en {lugarActual?.nombre || 'este lugar'}
              </strong>
              <span className="text-slate-600 dark:text-slate-400">
                Si marcás esto, todo lo que antes figuraba en {lugarActual?.nombre || 'este lugar'}{' '}
                y no está en esta lista pasa a 0.
              </span>
            </span>
          </label>}
        </div>
      )}
    </Hoja>
  );
}
