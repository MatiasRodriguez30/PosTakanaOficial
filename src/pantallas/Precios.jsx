import React, { useContext, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { ScanBarcode, ScanLine, Search, SearchX, X } from 'lucide-react';
import { getApiUrl } from '../api';
import { useCatalogo } from '../catalogo';
import { buscar, buscarPorCodigo } from '../buscarLocal';
import { escanear, useLector } from '../escaner';
import { AuthContext } from '../context/AuthContext';
import { CartContext } from '../context/CartContext';
import { ordenarPorBusqueda, useBusquedaInteligente } from '../busqueda';
import { formatearPesos, reproducirBeepEscaneo } from '../formato';
import { avisar, Boton, BotonIcono, Cargando, MensajeError, Vacio } from '../ui';
import { kilosDe, ordenadas, tamanio } from './vender/Catalogo';

const entero = (valor) => formatearPesos(valor).replace(/,00$/, '');

// "¿Cuánto sale?" con el cliente enfrente: se lee a un metro de la pantalla.
function Grande({ producto, presentacion, onAgregar }) {
  const lista = ordenadas(producto.presentaciones);
  return (
    <article className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-5 md:p-7">
      <div className="flex items-start gap-4">
        {producto.imgUrlProducto && <img src={`${getApiUrl()}${producto.imgUrlProducto}`} alt="" onError={(e) => { e.currentTarget.hidden = true; }} className="w-20 h-20 md:w-28 md:h-28 rounded object-cover shrink-0" />}
        <h2 className="text-2xl md:text-4xl font-bold leading-tight [overflow-wrap:anywhere]">{producto.nombre}</h2>
      </div>
      {!lista.length && <p className="mt-4 text-lg">Sin precio cargado</p>}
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
  const { productos, cargando, refrescar } = useCatalogo();
  const { user } = useContext(AuthContext);
  const { addToCart } = useContext(CartContext);
  const [texto, setTexto] = useState('');
  const [elegido, setElegido] = useState(null); // { producto, presentacion }
  const [desconocido, setDesconocido] = useState('');
  const campo = useRef(null);
  const consulta = useDeferredValue(texto.trim());

  const porCodigo = (codigo) => {
    const hallado = buscarPorCodigo(productos, codigo);
    reproducirBeepEscaneo(!!hallado);
    setTexto(''); setElegido(hallado); setDesconocido(hallado ? '' : codigo);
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
  const resultados = locales.length || !inteligente ? locales : ordenarPorBusqueda(productos, inteligente).map((producto) => ({ producto, presentacion: null }));
  const mostrar = consulta ? (resultados.length === 1 ? resultados[0] : null) : elegido;

  const agregar = user?.rol === 'invitado' ? null : (producto, presentacion) => {
    addToCart({ ...producto, selectedPtp: presentacion });
    avisar(`${producto.nombre} está en el ticket`, { accion: 'Ir a vender', onAccion: () => { window.location.hash = '#/vender'; } });
  };

  const cambiar = (valor) => { setTexto(valor); setElegido(null); setDesconocido(''); };
  useEffect(() => { if (window.matchMedia?.('(pointer: fine)').matches) campo.current?.focus(); }, []);

  const alEnter = (e) => {
    e.preventDefault();
    const q = texto.trim();
    if (!q) return;
    if (buscarPorCodigo(productos, q) || /^\d{6,}$/.test(q)) porCodigo(q);
    else if (resultados.length) { setElegido(resultados[0]); setTexto(''); }
  };

  return (
    <div className="h-full min-h-0 flex flex-col">
      <h1 className="sr-only">Precios</h1>
      <form role="search" onSubmit={alEnter} className="shrink-0 flex gap-2 p-3 md:px-6 md:pt-6">
        <div className="relative flex-1">
          <Search size={21} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-600 dark:text-slate-400 pointer-events-none" aria-hidden="true" />
          <input ref={campo} type="text" enterKeyHint="search" autoComplete="off" aria-label="Buscar precio por nombre, tamaño o código" placeholder="¿Cuánto sale…?" value={texto} onChange={(e) => cambiar(e.target.value)} className="input-base !h-14 !pl-12 !pr-12 !text-xl" />
          {texto && <BotonIcono icono={X} etiqueta="Borrar búsqueda" onClick={() => { cambiar(''); campo.current?.focus(); }} className="absolute right-1 top-1.5" />}
        </div>
        <Boton variante="primario" icono={ScanLine} onClick={usarCamara} aria-label="Escanear con la cámara" className="!min-h-[56px]"><span className="hidden sm:inline">Escanear</span></Boton>
      </form>
      <div aria-live="polite" className="flex-1 min-h-0 overflow-y-auto overscroll-contain flex flex-col px-3 md:px-6 pb-6">
        {mostrar ? <Grande {...mostrar} onAgregar={agregar} />
          : consulta && resultados.length ? (
            <ul className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 divide-y divide-slate-200 dark:divide-slate-700">
              {resultados.map((r) => (
                <li key={r.producto.id}>
                  <button type="button" onClick={() => { cambiar(''); setElegido(r); }} className="w-full min-h-[60px] px-4 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-left hover:bg-slate-50 dark:hover:bg-slate-700">
                    <span className="flex-1 min-w-[9rem] text-lg font-semibold">{r.producto.nombre}</span>
                    {ordenadas(r.producto.presentaciones).map((p) => <span key={p.id} className="flex items-center gap-2"><span className="text-slate-600 dark:text-slate-300">{tamanio(p)}</span><span className="etiqueta !text-2xl">{entero(p.precio)}</span></span>)}
                  </button>
                </li>
              ))}
            </ul>
          )
            : cargando && !productos.length ? <Cargando texto="Trayendo los precios…" />
              : !productos.length ? <MensajeError onReintentar={refrescar}>No hay precios para mostrar. Puede ser la conexión.</MensajeError>
                : consulta || desconocido ? <Vacio icono={SearchX} titulo={desconocido ? `El código ${desconocido} no está cargado` : `Nada con “${consulta}”`}>Probá con otra palabra o buscalo por la marca.</Vacio>
                  : <Vacio icono={ScanBarcode} titulo="Pasá el lector o escribí el nombre">El precio aparece acá, bien grande.</Vacio>}
      </div>
    </div>
  );
}
