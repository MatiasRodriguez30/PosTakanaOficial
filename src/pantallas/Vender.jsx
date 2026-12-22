import React, { useCallback, useContext, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, ScanLine, Search, SearchX, Tag, X } from 'lucide-react';
import { api } from '../api';
import { AuthContext } from '../context/AuthContext';
import { useCatalogo } from '../catalogo';
import { buscar, buscarPorCodigo } from '../buscarLocal';
import { escanear, useLector } from '../escaner';
import { conPrecio, filtrar, SIN_FILTROS, tienePrecio } from '../filtros';
import { useFlechas } from '../teclado';
import { CartContext } from '../context/CartContext';
import { useModulos } from '../context/ModulosContext';
import { AvisoBusqueda, ordenarPorBusqueda, useBusquedaInteligente } from '../busqueda';
import { formatearPesos, reproducirBeepEscaneo } from '../formato';
import { avisar, Boton, BotonIcono, Cargando, Hoja, MensajeError, Vacio } from '../ui';
import BarraFiltros from '../ui/BarraFiltros';
import { estaSoloEnOtroLugar } from './stock/helpersLugares';
import Atajos from './vender/Atajos';
import Catalogo, { tamanio } from './vender/Catalogo';
import Cobro from './vender/Cobro';
import ElegirCliente from './vender/ElegirCliente';
import Ticket from './vender/Ticket';

const CLAVE_USO = 'TAKANA_MAS_VENDIDOS';
const leerUso = () => { try { return JSON.parse(localStorage.getItem(CLAVE_USO)) || {}; } catch { return {}; } };
const conMouse = () => !!window.matchMedia?.('(pointer: fine)').matches;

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

// Lo que no está en el negocio pero sí en otro lado: id de presentación → "2 en Casa".
function useEnOtroLado(activo, version) {
  const [mapa, setMapa] = useState(null);
  useEffect(() => {
    if (!activo) { setMapa(null); return undefined; }
    let vigente = true;
    api.get('/api/lugares/existencias').then((l) => vigente && setMapa(new Map(l.filter(estaSoloEnOtroLugar).map((e) => [e.idProductoTipoPresentacion,
      e.lugares.filter((x) => !x.vende && x.cantidad > 0).map((x) => `${String(x.cantidad).replace('.', ',')} en ${x.nombre}`).join(', ')])))).catch(() => {});
    return () => { vigente = false; };
  }, [activo, version]);
  return mapa;
}

export default function Vender() {
  const { productos: todos, categorias, mediosPago, cargando, refrescar } = useCatalogo();
  const { user } = useContext(AuthContext);
  const productos = useMemo(() => conPrecio(todos), [todos]);
  const cart = useContext(CartContext);
  const { activo } = useModulos();
  const [texto, setTexto] = useState('');
  const [filtros, setFiltros] = useState(SIN_FILTROS);
  const [ventana, setVentana] = useState(null); // 'cobro' | 'cliente' | 'ticket' | 'atajos'
  const [uso, setUso] = useState(leerUso);
  const [ventas, setVentas] = useState(0);
  const campo = useRef(null);
  const lista = useRef(null);
  const ultimo = useRef(null); // id de lo último que se agregó, para F6
  const flechas = useFlechas(lista, campo);
  const consulta = useDeferredValue(texto.trim());
  const stock = useStock(activo('stock'), ventas);
  const enOtroLado = useEnOtroLado(activo('lugares'), ventas);

  const agregar = useCallback((producto, presentacion) => {
    cart.addToCart({ ...producto, selectedPtp: presentacion });
    ultimo.current = presentacion.id;
    navigator.vibrate?.(15);
  }, [cart.addToCart]); // eslint-disable-line react-hooks/exhaustive-deps

  const porCodigo = useCallback((codigo) => {
    const hallado = buscarPorCodigo(todos, codigo);
    const vendible = !!hallado && tienePrecio(hallado.presentacion);
    reproducirBeepEscaneo(vendible);
    if (!hallado) { avisar.error(`El código ${codigo} no está cargado en ningún producto`); return false; }
    if (!vendible) { avisar.error(`${hallado.producto.nombre} ${tamanio(hallado.presentacion)} no tiene precio: cargáselo en Productos para venderlo`); return false; }
    agregar(hallado.producto, hallado.presentacion);
    avisar(`${hallado.producto.nombre} · ${formatearPesos(hallado.presentacion.precio)}`);
    return true;
  }, [todos, agregar]);

  useLector((codigo) => { if (ventana === null || ventana === 'ticket') { setTexto(''); porCodigo(codigo); } });

  const usarCamara = async () => {
    try {
      const codigo = await escanear();
      if (codigo) porCodigo(codigo);
    } catch (e) {
      avisar.error(`No se pudo usar la cámara: ${e.message || e}`);
    }
  };

  const hallados = useMemo(() => {
    if (consulta) return buscar(productos, consulta, { limite: 60 });
    return productos.map((producto) => ({ producto, presentacion: null }));
  }, [productos, consulta]);
  // La búsqueda por significado del servidor entra sólo cuando la local no encuentra nada ("comida para gato bebé").
  const inteligente = useBusquedaInteligente(consulta && !hallados.length ? consulta : '');
  const base = useMemo(() => (hallados.length || !inteligente ? hallados.map((r) => r.producto) : ordenarPorBusqueda(productos, inteligente)), [hallados, inteligente, productos]);
  const visibles = useMemo(() => filtrar(base, filtros, { uso, conservarOrden: !!consulta }), [base, filtros, uso, consulta]);
  const enTicket = useMemo(() => new Map(cart.cartItems.map((i) => [i.selectedPtp?.id, i.cantidad])), [cart.cartItems]);
  const cobrarYa = () => cart.cartItems.length && setVentana('cobro');

  useEffect(() => {
    const tecla = (e) => {
      if (e.key === 'F2') { e.preventDefault(); campo.current?.focus(); campo.current?.select(); }
      if (e.key === 'F9') { e.preventDefault(); if (ventana !== 'cobro') cobrarYa(); }
      if (e.key === 'F1') { e.preventDefault(); if (ventana !== 'cobro') setVentana('atajos'); }
      if (ventana || document.querySelector('dialog[open]')) return;
      if (e.key === 'F4' && !e.altKey && activo('clientes')) { e.preventDefault(); setVentana('cliente'); }
      if (e.key === 'F8') { e.preventDefault(); if (cart.cartItems.length) { cart.estacionar(); avisar('La venta quedó en espera'); campo.current?.focus(); } }
      if (e.key === 'F6') {
        e.preventDefault();
        const renglones = [...document.querySelectorAll('[data-renglon]')];
        const cantidad = (renglones.find((r) => r.dataset.renglon === String(ultimo.current)) || renglones.at(-1))?.querySelector('input');
        cantidad?.focus(); cantidad?.select();
      }
      if (e.key === 'Escape') { setTexto(''); campo.current?.focus(); }
      // En la cantidad del ticket, Enter vuelve al buscador para seguir cargando.
      if (e.key === 'Enter' && e.target.closest?.('[data-renglon]') && e.target.tagName === 'INPUT') { e.preventDefault(); campo.current?.focus(); campo.current?.select(); }
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  });

  // En PC el cursor arranca en el buscador; en pantallas táctiles no, para que no salte el teclado.
  useEffect(() => { if (conMouse()) campo.current?.focus(); }, []);

  // Al cerrar cualquier ventana se vuelve al buscador. Va en un efecto: hasta que el diálogo no se saca, nada de atrás recibe el foco.
  const habiaVentana = useRef(false);
  useEffect(() => {
    if (!ventana && habiaVentana.current && conMouse()) campo.current?.focus();
    habiaVentana.current = !!ventana;
  }, [ventana]);

  // + y − sobre un precio: de a una unidad, sin pasar por el ticket.
  const alTeclearLista = (e) => {
    if (e.key === 'Enter' && e.repeat) { e.preventDefault(); return; } // apretado de más no agrega diez
    if (e.key === '+' || e.key === '-') {
      const id = Number(e.target.closest?.('[data-flecha]')?.dataset.flecha);
      const item = cart.cartItems.find((i) => i.selectedPtp?.id === id);
      const producto = base.find((p) => p.presentaciones?.some((x) => x.id === id));
      if (!producto) return;
      e.preventDefault();
      if (e.key === '+') agregar(producto, producto.presentaciones.find((x) => x.id === id));
      else if (item?.cantidad > 1) cart.updateQuantity(item._key, Math.round((item.cantidad - 1) * 1000) / 1000);
      else if (item) cart.removeFromCart(item._key);
      return;
    }
    flechas.enLista(e);
  };

  useEffect(() => {
    if (!cart.cambiosDePrecio?.length) return;
    avisar(cart.cambiosDePrecio.length === 1 ? 'Cambió un precio del ticket: ya está actualizado' : `Cambiaron ${cart.cambiosDePrecio.length} precios del ticket: ya están actualizados`);
  }, [cart.cambiosDePrecio]);

  const alEnter = (e) => {
    e.preventDefault();
    const q = texto.trim();
    if (!q) return;
    if (buscarPorCodigo(todos, q) || /^\d{6,}$/.test(q)) { setTexto(''); porCodigo(q); return; }
    const primero = buscar(productos, q, { limite: 1 })[0];
    const presentacion = primero?.presentacion || (primero?.producto.presentaciones?.length === 1 ? primero.producto.presentaciones[0] : null);
    if (presentacion) { agregar(primero.producto, presentacion); campo.current?.select(); } else if (primero) flechas.alPrimero(); // varios tamaños: se elige con las flechas
  };

  const alCobrar = (items) => {
    const nuevo = { ...uso };
    items.forEach((i) => { nuevo[i.id] = (nuevo[i.id] || 0) + 1; });
    setUso(nuevo); setVentas((v) => v + 1);
    try { localStorage.setItem(CLAVE_USO, JSON.stringify(nuevo)); } catch { /* sin espacio: sólo se pierde el orden */ }
  };

  const cantidadItems = cart.cartItems.length;

  return (
    <div className="flex h-full min-h-0">
      <div className="flex-1 min-w-0 flex flex-col">
        <form role="search" onSubmit={alEnter} className="shrink-0 flex gap-2 px-3 pt-3 pb-2">
          <div className="relative flex-1">
            <Search size={19} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-600 dark:text-slate-400 pointer-events-none" aria-hidden="true" />
            <input ref={campo} type="text" enterKeyHint="search" autoComplete="off" aria-label="Buscar producto por nombre, tamaño o código" placeholder="Buscar: dogui 15" value={texto} onChange={(e) => setTexto(e.target.value)} onKeyDown={flechas.enCampo} className="input-base !h-12 !pl-11 !pr-12 !text-lg" />
            {texto && <BotonIcono icono={X} etiqueta="Borrar búsqueda" onClick={() => { setTexto(''); campo.current?.focus(); }} className="absolute right-0.5 top-0.5" />}
          </div>
          <Boton variante="primario" icono={ScanLine} onClick={usarCamara} aria-label="Escanear con la cámara" className="!min-h-[48px]"><span className="hidden sm:inline">Escanear</span></Boton>
          <BotonIcono icono={Keyboard} etiqueta="Atajos del teclado (F1)" onClick={() => setVentana('atajos')} className="hidden lg:inline-flex !w-12 !h-12" />
        </form>
        <BarraFiltros productos={base} categorias={categorias} valor={filtros} onCambiar={setFiltros} className="shrink-0 px-3 pb-2" />
        <div ref={lista} onKeyDown={alTeclearLista} className="flex-1 min-h-0 overflow-y-auto overscroll-contain flex flex-col">
          {inteligente && !hallados.length && <div className="px-4 pt-1"><AvisoBusqueda resultado={inteligente} /></div>}
          {visibles.length > 0 && <Catalogo productos={visibles} enTicket={enTicket} onAgregar={agregar} stock={stock} enOtroLado={enOtroLado} tamanos={filtros.tamanos} porKilo={filtros.orden === 'kilo'} />}
          {!visibles.length && (cargando ? <Cargando texto="Trayendo los productos…" />
            : todos.length && !productos.length ? <Vacio icono={Tag} titulo="Todavía no hay productos con precio" accion={user?.rol === 'admin' && <Boton variante="primario" onClick={() => { window.location.hash = '#/productos'; }}>Cargar precios en Productos</Boton>} />
              : !productos.length ? <div className="p-4"><MensajeError onReintentar={refrescar}>No hay productos para mostrar. Puede ser la conexión.</MensajeError></div>
              : <Vacio icono={SearchX} titulo={consulta && !base.length ? `Nada con “${consulta}”` : 'Nada con esos filtros'} accion={<Boton onClick={() => { setTexto(''); setFiltros(SIN_FILTROS); }}>Ver todos</Boton>} />)}
        </div>
        <div className="md:hidden shrink-0 flex items-center gap-2 p-2 bg-white dark:bg-slate-800 border-t border-slate-200 dark:border-slate-700">
          <button type="button" onClick={() => setVentana('ticket')} className="flex-1 min-h-[52px] px-2 text-left">
            <span className="block text-sm text-slate-600 dark:text-slate-400 underline underline-offset-2">{cantidadItems ? `Ver ticket (${cantidadItems})` : 'Ticket vacío'}</span>
            <span className="font-precio font-bold text-2xl leading-none tabular-nums">{formatearPesos(cart.total)}</span>
          </button>
          <Boton variante="cobrar" disabled={!cantidadItems} onClick={cobrarYa} className="!min-h-[52px] !text-lg !px-7">Cobrar</Boton>
        </div>
      </div>

      <div className="hidden md:block shrink-0 w-[19rem] lg:w-[25rem] 3xl:w-[29rem] border-l border-slate-200 dark:border-slate-700">
        <Ticket onCobrar={cobrarYa} onElegirCliente={() => setVentana('cliente')} />
      </div>
      <Hoja abierta={ventana === 'ticket'} onCerrar={() => setVentana(null)} titulo="Ticket">
        <div className="-mx-5 -my-4 h-[72dvh]"><Ticket enHoja onCobrar={cobrarYa} onElegirCliente={() => setVentana('cliente')} /></div>
      </Hoja>
      <ElegirCliente abierta={ventana === 'cliente'} onCerrar={() => setVentana(null)} onElegir={(c) => { cart.setCliente(c); setVentana(null); avisar(`Venta de ${c.nombre}`); }} />
      <Atajos abierta={ventana === 'atajos'} onCerrar={() => { setVentana(null); campo.current?.focus(); }} />
      <Cobro abierta={ventana === 'cobro'} onCerrar={() => { setVentana(null); if (conMouse()) campo.current?.focus(); }} mediosPago={mediosPago} onCobrada={alCobrar} />
    </div>
  );
}
