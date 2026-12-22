import React, { useCallback, useContext, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { ScanLine, Search, SearchX, X } from 'lucide-react';
import { api } from '../api';
import { useCatalogo } from '../catalogo';
import { buscar, buscarPorCodigo } from '../buscarLocal';
import { escanear, useLector } from '../escaner';
import { CartContext } from '../context/CartContext';
import { useModulos } from '../context/ModulosContext';
import { AvisoBusqueda, ordenarPorBusqueda, useBusquedaInteligente } from '../busqueda';
import { formatearPesos, reproducirBeepEscaneo } from '../formato';
import { avisar, Boton, BotonIcono, Cargando, Hoja, MensajeError, Vacio } from '../ui';
import Catalogo from './vender/Catalogo';
import Cobro from './vender/Cobro';
import ElegirCliente from './vender/ElegirCliente';
import Ticket from './vender/Ticket';

const CLAVE_USO = 'TAKANA_MAS_VENDIDOS';
const leerUso = () => { try { return JSON.parse(localStorage.getItem(CLAVE_USO)) || {}; } catch { return {}; } };
const SIN_ACENTOS = new Intl.Collator('es', { sensitivity: 'base', numeric: true });

function useStock(activo, version) {
  const [stock, setStock] = useState(null);
  useEffect(() => {
    if (!activo) { setStock(null); return undefined; }
    let vigente = true;
    api.get('/api/stock').then((l) => vigente && setStock(new Map(l.map((s) => [s.idProductoTipoPresentacion, s.stock])))).catch(() => {});
    return () => { vigente = false; };
  }, [activo, version]);
  return stock;
}

export default function Vender() {
  const { productos, categorias, mediosPago, cargando, refrescar } = useCatalogo();
  const cart = useContext(CartContext);
  const { activo } = useModulos();
  const [texto, setTexto] = useState('');
  const [filtro, setFiltro] = useState(null); // null = todos, 'frecuentes' o codCategoria
  const [ventana, setVentana] = useState(null); // 'cobro' | 'cliente' | 'ticket'
  const [uso, setUso] = useState(leerUso);
  const [ventas, setVentas] = useState(0);
  const campo = useRef(null);
  const consulta = useDeferredValue(texto.trim());
  const stock = useStock(activo('stock'), ventas);
  const frecuentes = Object.keys(uso).length >= 4;

  const agregar = useCallback((producto, presentacion) => {
    cart.addToCart({ ...producto, selectedPtp: presentacion });
    navigator.vibrate?.(15);
  }, [cart.addToCart]); // eslint-disable-line react-hooks/exhaustive-deps

  const porCodigo = useCallback((codigo) => {
    const hallado = buscarPorCodigo(productos, codigo);
    reproducirBeepEscaneo(!!hallado);
    if (!hallado) { avisar.error(`El código ${codigo} no está cargado en ningún producto`); return false; }
    agregar(hallado.producto, hallado.presentacion);
    avisar(`${hallado.producto.nombre} · ${formatearPesos(hallado.presentacion.precio)}`);
    return true;
  }, [productos, agregar]);

  useLector((codigo) => { if (ventana === null || ventana === 'ticket') { setTexto(''); porCodigo(codigo); } });

  const usarCamara = async () => {
    try {
      const codigo = await escanear();
      if (codigo) porCodigo(codigo);
    } catch (e) {
      avisar.error(`No se pudo usar la cámara: ${e.message || e}`);
    }
  };

  const locales = useMemo(() => {
    if (consulta) return buscar(productos, consulta, { limite: 60 });
    let lista = productos;
    if (filtro === 'frecuentes') lista = productos.filter((p) => uso[p.id]).sort((a, b) => uso[b.id] - uso[a.id]).slice(0, 40);
    else {
      if (filtro) lista = productos.filter((p) => p.categorias_asociadas?.some((c) => c.codCategoria === filtro));
      lista = [...lista].sort((a, b) => SIN_ACENTOS.compare(a.nombre, b.nombre));
    }
    return lista.map((producto) => ({ producto, presentacion: null }));
  }, [productos, consulta, filtro, uso]);
  // La búsqueda por significado del servidor entra sólo cuando la local no encuentra nada ("comida para gato bebé").
  const inteligente = useBusquedaInteligente(consulta && !locales.length ? consulta : '');
  const visibles = useMemo(() => (locales.length || !inteligente ? locales.map((r) => r.producto) : ordenarPorBusqueda(productos, inteligente)), [locales, inteligente, productos]);
  const enTicket = useMemo(() => new Map(cart.cartItems.map((i) => [i.selectedPtp?.id, i.cantidad])), [cart.cartItems]);
  const cobrarYa = () => cart.cartItems.length && setVentana('cobro');

  useEffect(() => {
    const tecla = (e) => {
      if (e.key === 'F2') { e.preventDefault(); campo.current?.focus(); campo.current?.select(); }
      if (e.key === 'F9') { e.preventDefault(); if (ventana !== 'cobro') cobrarYa(); }
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  });

  // En PC el cursor arranca en el buscador; en pantallas táctiles no, para que no salte el teclado.
  useEffect(() => { if (window.matchMedia?.('(pointer: fine)').matches) campo.current?.focus(); }, []);

  useEffect(() => {
    if (!cart.cambiosDePrecio?.length) return;
    avisar(cart.cambiosDePrecio.length === 1 ? 'Cambió un precio del ticket: ya está actualizado' : `Cambiaron ${cart.cambiosDePrecio.length} precios del ticket: ya están actualizados`);
  }, [cart.cambiosDePrecio]);

  const alEnter = (e) => {
    e.preventDefault();
    const q = texto.trim();
    if (!q) return;
    if (buscarPorCodigo(productos, q) || /^\d{6,}$/.test(q)) { setTexto(''); porCodigo(q); return; }
    const primero = buscar(productos, q, { limite: 1 })[0];
    const presentacion = primero?.presentacion || (primero?.producto.presentaciones?.length === 1 ? primero.producto.presentaciones[0] : null);
    if (presentacion) { agregar(primero.producto, presentacion); campo.current?.select(); } else if (primero) avisar(`${primero.producto.nombre} tiene varios tamaños: tocá uno o escribí, por ejemplo, "${q} 15"`);
  };

  const alCobrar = (items) => {
    const nuevo = { ...uso };
    items.forEach((i) => { nuevo[i.id] = (nuevo[i.id] || 0) + 1; });
    setUso(nuevo); setVentas((v) => v + 1);
    try { localStorage.setItem(CLAVE_USO, JSON.stringify(nuevo)); } catch { /* sin espacio: sólo se pierde el orden */ }
  };

  const chip = (id, nombre) => (
    <button key={String(id)} type="button" aria-pressed={filtro === id} onClick={() => setFiltro(id)}
      className={`shrink-0 min-h-[40px] px-3.5 rounded-full font-medium text-sm whitespace-nowrap ${filtro === id ? 'bg-brand-700 text-white dark:bg-brand-300 dark:text-tinta' : 'text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'}`}>{nombre}</button>
  );
  const cantidadItems = cart.cartItems.length;

  return (
    <div className="flex h-full min-h-0">
      <div className="flex-1 min-w-0 flex flex-col">
        <form role="search" onSubmit={alEnter} className="shrink-0 flex gap-2 px-3 pt-3 pb-2">
          <div className="relative flex-1">
            <Search size={19} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-600 dark:text-slate-400 pointer-events-none" aria-hidden="true" />
            <input ref={campo} type="text" enterKeyHint="search" autoComplete="off" aria-label="Buscar producto por nombre, tamaño o código" placeholder="Buscar: dogui 15" value={texto} onChange={(e) => setTexto(e.target.value)} className="input-base !h-12 !pl-11 !pr-12 !text-lg" />
            {texto && <BotonIcono icono={X} etiqueta="Borrar búsqueda" onClick={() => { setTexto(''); campo.current?.focus(); }} className="absolute right-0.5 top-0.5" />}
          </div>
          <Boton variante="primario" icono={ScanLine} onClick={usarCamara} aria-label="Escanear con la cámara" className="!min-h-[48px]"><span className="hidden sm:inline">Escanear</span></Boton>
        </form>
        {!consulta && (
          <div role="group" aria-label="Filtrar" className="shrink-0 flex gap-1 px-3 pb-2 overflow-x-auto [scrollbar-width:none]">
            {chip(null, 'Todos')}{frecuentes && chip('frecuentes', 'Más vendidos')}{categorias.map((c) => chip(c.codCategoria, c.nombreCategoria))}
          </div>
        )}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain flex flex-col">
          {inteligente && !locales.length && <div className="px-4 pt-1"><AvisoBusqueda resultado={inteligente} /></div>}
          {visibles.length > 0 && <Catalogo productos={visibles} enTicket={enTicket} onAgregar={agregar} stock={stock} />}
          {!visibles.length && (cargando ? <Cargando texto="Trayendo los productos…" />
            : !productos.length ? <div className="p-4"><MensajeError onReintentar={refrescar}>No hay productos para mostrar. Puede ser la conexión.</MensajeError></div>
              : <Vacio icono={SearchX} titulo={consulta ? `Nada con “${consulta}”` : 'No hay productos en esta categoría'} accion={<Boton onClick={() => { setTexto(''); setFiltro(null); }}>Ver todos</Boton>} />)}
        </div>
        <div className="md:hidden shrink-0 flex items-center gap-2 p-2 bg-white dark:bg-slate-800 border-t border-slate-200 dark:border-slate-700">
          <button type="button" onClick={() => setVentana('ticket')} className="flex-1 min-h-[52px] px-2 text-left" aria-label={`Ver ticket: ${cantidadItems} productos, ${formatearPesos(cart.total)}`}>
            <span className="block text-sm text-slate-600 dark:text-slate-400 underline underline-offset-2">{cantidadItems ? `Ver ticket (${cantidadItems})` : 'Ticket vacío'}</span>
            <span className="font-precio font-bold text-2xl leading-none tabular-nums">{formatearPesos(cart.total)}</span>
          </button>
          <Boton variante="cobrar" disabled={!cantidadItems} onClick={cobrarYa} className="!min-h-[52px] !text-lg !px-7">Cobrar</Boton>
        </div>
      </div>

      <div className="hidden md:block shrink-0 w-[19rem] lg:w-[25rem] 3xl:w-[29rem] border-l border-slate-200 dark:border-slate-700">
        <Ticket onCobrar={cobrarYa} onElegirCliente={() => setVentana('cliente')} />
      </div>
      <Hoja abierta={ventana === 'ticket'} onCerrar={() => setVentana(null)} titulo="Venta en curso">
        <div className="-mx-5 -my-4 h-[72dvh]"><Ticket onCobrar={cobrarYa} onElegirCliente={() => setVentana('cliente')} /></div>
      </Hoja>
      <ElegirCliente abierta={ventana === 'cliente'} onCerrar={() => setVentana(null)} onElegir={(c) => { cart.setCliente(c); setVentana(null); avisar(`Venta de ${c.nombre}`); }} />
      <Cobro abierta={ventana === 'cobro'} onCerrar={() => { setVentana(null); if (window.matchMedia?.('(pointer: fine)').matches) campo.current?.focus(); }} mediosPago={mediosPago} onCobrada={alCobrar} />
    </div>
  );
}
