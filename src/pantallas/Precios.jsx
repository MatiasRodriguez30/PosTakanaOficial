import React, { useContext, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { MapPin, ScanBarcode, ScanLine, Search, SearchX, Tag, X } from 'lucide-react';
import { FotoProducto } from '../fotos';
import { useCatalogo } from '../catalogo';
import { buscar, buscarPorCodigo } from '../buscarLocal';
import { escanear, useLector } from '../escaner';
import { AuthContext } from '../context/AuthContext';
import { CartContext } from '../context/CartContext';
import { ModulosContext } from '../context/ModulosContext';
import { conPrecio, cuantosFiltros, entraEnTamano, filtrar, ORDENES, precioPorKilo, SIN_FILTROS, tienePrecio } from '../filtros';
import { useFlechas } from '../teclado';
import BarraFiltros from '../ui/BarraFiltros';
import { ordenarPorBusqueda, useBusquedaInteligente } from '../busqueda';
import { formatearPesos, reproducirBeepEscaneo } from '../formato';
import { avisar, Boton, BotonIcono, Cargando, MensajeError, Vacio } from '../ui';
import { HojaDondeEstaProducto } from './stock/HojaDondeEsta';
import { kilosDe, ordenadas, tamanio } from './vender/Catalogo';

const ORDENES_PRECIOS = ORDENES.filter(([id]) => id !== 'vendidos');
const entero = (valor) => formatearPesos(valor).replace(/,00$/, '');

// "¿Cuánto sale?" con el cliente enfrente: se lee a un metro de la pantalla.
function Grande({ producto, presentacion, onAgregar, onDonde }) {
  const lista = ordenadas(producto.presentaciones).filter(tienePrecio);
  const sinPrecio = lista.length ? [] : ordenadas(producto.presentaciones);
  return (
    <article className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-5 md:p-7">
      <div className="flex items-start gap-4">
        <FotoProducto url={producto.imgUrlProducto} className="w-20 h-20 md:w-28 md:h-28 rounded object-contain bg-white shrink-0" />
        <div className="min-w-0">
          <h2 className="text-2xl md:text-4xl font-bold leading-tight [overflow-wrap:anywhere]">{producto.nombre}</h2>
          {onDonde && <Boton icono={MapPin} onClick={() => onDonde(producto)} className="mt-3">Ver dónde está</Boton>}
        </div>
      </div>
      {!lista.length && <p className="mt-4 text-lg"><strong>Sin precio cargado</strong>{sinPrecio.length > 0 && ` · ${sinPrecio.map(tamanio).join(', ')}`}</p>}
      <ul className="mt-5 flex flex-wrap gap-x-10 gap-y-6">
        {lista.map((p) => {
          const kilos = kilosDe(p.tipo_presentacion?.nombreTipoPresentacion);
          const buscada = presentacion?.id === p.id && lista.length > 1;
          return (
            <li key={p.id} aria-current={buscada || undefined}>
              <p className="mb-1 text-lg font-semibold">{tamanio(p)}{buscada && <span className="ml-2 text-base font-medium text-slate-600 dark:text-slate-300">(el que buscaste)</span>}</p>
              <span className={`etiqueta !px-4 !py-1 ${buscada || lista.length === 1 ? '!text-6xl md:!text-8xl' : '!text-4xl md:!text-6xl'}`}>{entero(p.precio)}</span>
              <div className="mt-1.5 min-h-[1.5rem] flex items-center gap-4">
                {kilos > 0 && kilos !== 1 && <span className="text-slate-600 dark:text-slate-300 tabular-nums">El kilo sale {entero(Math.round(p.precio / kilos))}</span>}
                {onAgregar && <button type="button" onClick={() => onAgregar(producto, p)} className="min-h-[44px] font-semibold underline underline-offset-4">Agregar al ticket</button>}
              </div>
            </li>
          );
        })}
      </ul>
    </article>
  );
}

export default function Precios() {
  const { productos: todos, categorias, cargando, refrescar } = useCatalogo();
  // Lo que no tiene ningún precio también se encuentra: sirve para ver qué es y dónde está.
  const productos = useMemo(() => todos.map((p) => conPrecio([p])[0] || p), [todos]);
  const hayPrecios = useMemo(() => todos.some((p) => (p.presentaciones || []).some(tienePrecio)), [todos]);
  const { user } = useContext(AuthContext);
  const { addToCart } = useContext(CartContext);
  const modulos = useContext(ModulosContext);
  const [donde, setDonde] = useState(null); // producto del que se mira dónde está
  const [texto, setTexto] = useState('');
  const [elegido, setElegido] = useState(null); // { producto, presentacion }
  const [desconocido, setDesconocido] = useState(''); // título del aviso cuando un código no da precio
  const [filtros, setFiltros] = useState(SIN_FILTROS);
  const campo = useRef(null);
  const lista = useRef(null);
  const flechas = useFlechas(lista, campo);
  const consulta = useDeferredValue(texto.trim());

  const porCodigo = (codigo) => {
    const hallado = buscarPorCodigo(todos, codigo);
    const conAlguno = hallado && conPrecio([hallado.producto])[0];
    const sirve = !!hallado && (tienePrecio(hallado.presentacion) || !conAlguno);
    reproducirBeepEscaneo(!!hallado && tienePrecio(hallado.presentacion));
    setTexto('');
    setDonde(null);
    setElegido(sirve ? { producto: conAlguno || hallado.producto, presentacion: hallado.presentacion } : null);
    setDesconocido(sirve ? '' : hallado ? `${hallado.producto.nombre} ${tamanio(hallado.presentacion)} no tiene precio cargado` : `El código ${codigo} no está cargado`);
  };
  useLector(porCodigo);

  const usarCamara = async () => {
    try {
      const codigo = await escanear();
      if (codigo) porCodigo(codigo);
    } catch (e) {
      avisar.error(`No se pudo usar la cámara: ${e.message || e}`);
    }
  };

  const locales = useMemo(() => (consulta ? buscar(productos, consulta, { limite: 40 }) : []), [productos, consulta]);
  const inteligente = useBusquedaInteligente(consulta && !locales.length ? consulta : '');
  const recorriendo = cuantosFiltros(filtros) > 0; // con un filtro puesto se recorre la lista sin escribir nada
  const hallados = !consulta ? productos.map((producto) => ({ producto, presentacion: null })) : locales.length || !inteligente ? locales : ordenarPorBusqueda(productos, inteligente).map((producto) => ({ producto, presentacion: null }));
  const base = hallados.map((r) => r.producto);
  const porProducto = new Map(hallados.map((r) => [r.producto, r]));
  const resultados = consulta || recorriendo ? filtrar(base, filtros, { conservarOrden: !!consulta }).map((p) => porProducto.get(p)) : [];
  const mostrar = consulta ? (resultados.length === 1 ? resultados[0] : null) : elegido;

  const agregar = user?.rol === 'invitado' ? null : (producto, presentacion) => {
    addToCart({ ...producto, selectedPtp: presentacion });
    avisar(`${producto.nombre} está en el ticket`, { accion: 'Ir a vender', onAccion: () => { window.location.hash = '#/vender'; } });
  };

  const verDonde = user?.rol !== 'invitado' && modulos?.activo?.('lugares') ? setDonde : null;

  const cambiar = (valor) => { setTexto(valor); setElegido(null); setDesconocido(''); };
  useEffect(() => { if (window.matchMedia?.('(pointer: fine)').matches) campo.current?.focus(); }, []);

  const alEnter = (e) => {
    e.preventDefault();
    const q = texto.trim();
    if (!q) return;
    if (buscarPorCodigo(todos, q) || /^\d{6,}$/.test(q)) porCodigo(q);
    else if (resultados.length) { setElegido(resultados[0]); setTexto(''); }
  };

  return (
    <div className="h-full min-h-0 flex flex-col">
      <h1 className="sr-only">Precios</h1>
      <form role="search" onSubmit={alEnter} className="shrink-0 flex gap-2 p-3 md:px-6 md:pt-6">
        <div className="relative flex-1">
          <Search size={21} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-600 dark:text-slate-400 pointer-events-none" aria-hidden="true" />
          <input ref={campo} type="text" enterKeyHint="search" autoComplete="off" aria-label="Buscar precio por nombre, tamaño o código" placeholder="¿Cuánto sale…?" value={texto} onChange={(e) => cambiar(e.target.value)} onKeyDown={flechas.enCampo} className="input-base !h-14 !pl-12 !pr-12 !text-xl" />
          {texto && <BotonIcono icono={X} etiqueta="Borrar búsqueda" onClick={() => { cambiar(''); campo.current?.focus(); }} className="absolute right-1 top-1.5" />}
        </div>
        <Boton variante="primario" icono={ScanLine} onClick={usarCamara} aria-label="Escanear con la cámara" className="!min-h-[56px]"><span className="hidden sm:inline">Escanear</span></Boton>
      </form>
      <BarraFiltros productos={base} categorias={categorias} valor={filtros} ordenes={ORDENES_PRECIOS} onCambiar={(f) => { setFiltros(f); setElegido(null); setDesconocido(''); }} className="shrink-0 px-3 md:px-6 pb-3" />
      <div ref={lista} onKeyDown={flechas.enLista} aria-live="polite" className="flex-1 min-h-0 overflow-y-auto overscroll-contain flex flex-col px-3 md:px-6 pb-6">
        {mostrar ? <Grande {...mostrar} onAgregar={agregar} onDonde={verDonde} />
          : !desconocido && resultados.length ? (
            <ul className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 divide-y divide-slate-200 dark:divide-slate-700">
              {resultados.map((r) => (
                <li key={r.producto.id}>
                  <button type="button" data-flecha onClick={() => { cambiar(''); setElegido(r); }} className="w-full min-h-[60px] px-4 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-left hover:bg-slate-50 dark:hover:bg-slate-700">
                    <span className="flex-1 min-w-[9rem] text-lg font-semibold">{r.producto.nombre}</span>
                    {!r.producto.presentaciones?.some(tienePrecio) && <span className="text-slate-600 dark:text-slate-300">Sin precio cargado</span>}
                    {ordenadas(r.producto.presentaciones).filter((p) => tienePrecio(p) && entraEnTamano(p, filtros.tamanos)).map((p) => <span key={p.id} className="flex items-center gap-2"><span className="text-slate-600 dark:text-slate-300">{tamanio(p)}{filtros.orden === 'kilo' && precioPorKilo(p) && ` · ${entero(Math.round(precioPorKilo(p)))} el kg`}</span><span className="etiqueta !text-2xl">{entero(p.precio)}</span></span>)}
                  </button>
                </li>
              ))}
            </ul>
          )
            : cargando && !productos.length ? <Cargando texto="Trayendo los precios…" />
              : todos.length && !hayPrecios && !consulta && !desconocido && !recorriendo ? <Vacio icono={Tag} titulo="Todavía no hay productos con precio" accion={user?.rol === 'admin' && <Boton variante="primario" onClick={() => { window.location.hash = '#/productos'; }}>Cargar precios en Productos</Boton>}>Igual podés buscar un producto{verDonde && ' y ver dónde está'}.</Vacio>
              : !productos.length ? <MensajeError onReintentar={refrescar}>No hay precios para mostrar. Puede ser la conexión.</MensajeError>
                : consulta || desconocido || recorriendo ? <Vacio icono={SearchX} titulo={desconocido || (consulta ? `Nada con “${consulta}”` : 'Nada con esos filtros')}>Probá con otra palabra o buscalo por la marca.</Vacio>
                  : <Vacio icono={ScanBarcode} titulo="Pasá el lector o escribí el nombre">El precio aparece acá, bien grande.</Vacio>}
      </div>
      {donde && <HojaDondeEstaProducto key={donde.id} producto={donde} onCerrar={() => setDonde(null)} onSacarFotos={() => { window.location.hash = '#/stock'; }} />}
    </div>
  );
}
