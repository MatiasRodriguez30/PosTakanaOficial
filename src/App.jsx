import React, { Suspense, lazy, useContext, useEffect, useState } from 'react';
import {
  BarChart3, Bot, Boxes, Image, ImageOff, LogOut, Menu, Moon, Package, ReceiptText, Search, Settings, ShoppingBasket, Sun, Truck, Users, Volume2, VolumeX, Wallet,
} from 'lucide-react';
import { AuthContext, AuthProvider } from './context/AuthContext';
import { CartProvider } from './context/CartContext';
import { ModulosProvider, useModulos } from './context/ModulosContext';
import Login from './components/Login';
import EstadoConexion from './components/EstadoConexion';
import { leerVentasPendientes } from './sinConexion';
import { guardarAhorro, useAhorro } from './fotos';
import { guardarSonidoEscaneo, leerSonidoEscaneo } from './formato';
import { traerComprobante } from './comprobante';
import { ir, useRuta } from './ruta';
import { EVENTO_ACTUALIZACION_SW } from './pwa';
import { Avisos, avisar, Boton, Cargando, Hoja } from './ui';
import Logo from './ui/Logo';
import Contencion from './ui/Contencion';

const TODOS = ['admin', 'vendedor', 'invitado'];
const VENDEN = ['admin', 'vendedor'];
const ADMIN = ['admin'];
// En el orden en que se usan en el mostrador. En el celular van las 4 primeras; el resto, en "Más".
const PANTALLAS = [
  { id: 'vender', nombre: 'Vender', icono: ShoppingBasket, roles: VENDEN, vista: lazy(() => import('./pantallas/Vender')) },
  { id: 'precios', nombre: 'Precios', icono: Search, roles: TODOS, vista: lazy(() => import('./pantallas/Precios')) },
  { id: 'productos', nombre: 'Productos', icono: Package, roles: ADMIN, vista: lazy(() => import('./pantallas/Productos')) },
  { id: 'ventas', nombre: 'Ventas', icono: ReceiptText, roles: VENDEN, vista: lazy(() => import('./pantallas/Ventas')) },
  { id: 'clientes', nombre: 'Clientes', icono: Users, roles: VENDEN, modulo: 'clientes', vista: lazy(() => import('./pantallas/Clientes')) },
  { id: 'caja', nombre: 'Caja', icono: Wallet, roles: VENDEN, modulo: 'caja', vista: lazy(() => import('./pantallas/Caja')) },
  { id: 'stock', nombre: 'Stock', icono: Boxes, roles: VENDEN, modulo: 'stock', vista: lazy(() => import('./pantallas/Stock')) },
  { id: 'compras', nombre: 'Compras', icono: Truck, roles: ADMIN, modulo: 'proveedores', vista: lazy(() => import('./pantallas/Compras')) },
  { id: 'panel', nombre: 'Panel', icono: BarChart3, roles: ADMIN, vista: lazy(() => import('./pantallas/Panel')) },
  { id: 'asistente', nombre: 'Asistente', icono: Bot, roles: ADMIN, vista: lazy(() => import('./components/ConsultaIA')) },
  { id: 'ajustes', nombre: 'Ajustes', icono: Settings, roles: ADMIN, vista: lazy(() => import('./pantallas/Ajustes')) },
];

function useTema() {
  const [oscuro, setOscuro] = useState(() => document.documentElement.classList.contains('dark'));
  useEffect(() => {
    document.documentElement.classList.toggle('dark', oscuro);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', oscuro ? '#07211a' : '#0d3426');
    try { localStorage.setItem('TAKANA_THEME', oscuro ? 'dark' : 'light'); } catch { /* modo privado */ }
  }, [oscuro]);
  return [oscuro, () => setOscuro((v) => !v)];
}

function Principal() {
  const { user, loading, logout } = useContext(AuthContext);
  const { activo } = useModulos();
  const ruta = useRuta();
  const [oscuro, alternarTema] = useTema();
  const [sonido, setSonido] = useState(leerSonidoEscaneo);
  const ahorro = useAhorro();
  const [menu, setMenu] = useState(false);
  const [saliendo, setSaliendo] = useState(false);

  useEffect(() => {
    const versionNueva = (e) => avisar('Hay una versión nueva de Takana', { accion: 'Actualizar', onAccion: e.detail.aplicar, fijo: true });
    window.addEventListener(EVENTO_ACTUALIZACION_SW, versionNueva);
    return () => window.removeEventListener(EVENTO_ACTUALIZACION_SW, versionNueva);
  }, []);

  // Los datos del comprobante se dejan listos en el equipo; sin conexión sirven los últimos.
  const usuario = user?.username;
  useEffect(() => {
    if (!usuario) return undefined;
    const traer = () => { traerComprobante().catch(() => {}); };
    traer();
    window.addEventListener('online', traer);
    return () => window.removeEventListener('online', traer);
  }, [usuario]);

  if (loading) return <div className="h-dvh flex bg-slate-50 dark:bg-slate-900"><Cargando texto="Abriendo Takana…" /></div>;
  if (!user) return <><Login temaOscuro={oscuro} onAlternarTema={alternarTema} /><Avisos /></>;

  const visibles = PANTALLAS.filter((p) => p.roles.includes(user.rol) && (!p.modulo || activo(p.modulo)));
  const actual = visibles.find((p) => p.id === ruta.pantalla) || visibles[0];
  const Vista = actual.vista;
  const enBarra = visibles.length <= 5 ? visibles : visibles.slice(0, 4);
  const enMenu = visibles.filter((p) => !enBarra.includes(p));
  const pendientes = leerVentasPendientes().filter((v) => v.usuario === user.username).length;

  const abrir = (id) => { setMenu(false); ir(id); };
  const cambiarSonido = () => { guardarSonidoEscaneo(!sonido); setSonido(!sonido); };
  const cambiarAhorro = () => { guardarAhorro(!ahorro); avisar(ahorro ? 'Este equipo vuelve a mostrar las fotos' : 'Ahorro de datos: este equipo no baja las fotos de productos'); };
  const pedirSalida = () => { setMenu(false); if (pendientes) setSaliendo(true); else logout(); };

  const herramientas = [
    { nombre: sonido ? 'Silenciar lector' : 'Activar sonido', icono: sonido ? Volume2 : VolumeX, accion: cambiarSonido },
    { nombre: ahorro ? 'Mostrar fotos' : 'Ahorrar datos', icono: ahorro ? ImageOff : Image, accion: cambiarAhorro },
    { nombre: oscuro ? 'Tema claro' : 'Tema oscuro', icono: oscuro ? Sun : Moon, accion: alternarTema },
    { nombre: 'Cerrar sesión', icono: LogOut, accion: pedirSalida },
  ];

  return (
    <div className="flex flex-col md:flex-row h-dvh overflow-hidden bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100">
      {/* Tablet: riel angosto con ícono y nombre. Monitor: barra con nombres al costado. */}
      <aside className="hidden md:flex flex-col shrink-0 w-[5.5rem] 2xl:w-52 bg-brand-900 dark:bg-brand-950 text-brand-100">
        <div className="flex flex-col 2xl:flex-row items-center gap-2 px-3 py-4">
          <Logo className="w-11 h-11 2xl:w-10 2xl:h-10" />
          <div className="hidden 2xl:block min-w-0"><p className="font-bold text-white leading-tight">Takana</p><p className="text-sm truncate">{user.username}</p></div>
        </div>
        <nav aria-label="Pantallas" className="flex-1 overflow-y-auto px-2 space-y-1">
          {visibles.map(({ id, nombre, icono: Icono }) => (
            <a key={id} href={`#/${id}`} aria-current={id === actual.id ? 'page' : undefined}
              className={`flex flex-col 2xl:flex-row items-center justify-center 2xl:justify-start gap-1 2xl:gap-3 min-h-[3.4rem] 2xl:min-h-[2.75rem] 2xl:px-3 rounded-md text-xs 2xl:text-[15px] font-medium transition-colors focus-visible:outline-etiqueta-400 ${id === actual.id ? 'bg-white text-brand-900 font-semibold' : 'hover:bg-brand-800 hover:text-white'}`}>
              <Icono size={21} aria-hidden="true" />{nombre}
            </a>
          ))}
        </nav>
        <div className="px-2 py-3 flex flex-col 2xl:flex-row items-center justify-around">
          {herramientas.map(({ nombre, icono: Icono, accion }) => (
            <button key={nombre} type="button" onClick={accion} aria-label={nombre} title={nombre}
              className="w-11 h-11 flex items-center justify-center rounded-md hover:bg-brand-800 hover:text-white focus-visible:outline-etiqueta-400"><Icono size={18} /></button>
          ))}
        </div>
      </aside>

      <main className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden relative">
        <EstadoConexion />
        <Contencion key={actual.id}><Suspense fallback={<Cargando />}><Vista /></Suspense></Contencion>
      </main>

      <nav aria-label="Pantallas" className="md:hidden shrink-0 flex bg-brand-900 dark:bg-brand-950 text-brand-100 pb-[env(safe-area-inset-bottom)]">
        {enBarra.map(({ id, nombre, icono: Icono }) => (
          <a key={id} href={`#/${id}`} aria-current={id === actual.id ? 'page' : undefined}
            className={`flex-1 flex flex-col items-center justify-center gap-0.5 min-h-[3.6rem] text-xs font-medium ${id === actual.id ? 'text-etiqueta-300 font-semibold' : ''}`}>
            <Icono size={21} aria-hidden="true" />{nombre}
          </a>
        ))}
        <button type="button" onClick={() => setMenu(true)} aria-haspopup="dialog"
          className={`flex-1 flex flex-col items-center justify-center gap-0.5 min-h-[3.6rem] text-xs font-medium ${enMenu.includes(actual) ? 'text-etiqueta-300 font-semibold' : ''}`}>
          <Menu size={21} aria-hidden="true" />Más
        </button>
      </nav>

      <Hoja abierta={menu} onCerrar={() => setMenu(false)} titulo={`Hola, ${user.username}`}>
        <div className="grid grid-cols-3 gap-2 mb-4">
          {enMenu.map(({ id, nombre, icono: Icono }) => (
            <button key={id} type="button" onClick={() => abrir(id)} aria-current={id === actual.id ? 'page' : undefined}
              className="min-h-[5rem] flex flex-col items-center justify-center gap-1.5 rounded-md bg-slate-100 dark:bg-slate-700 font-medium text-sm aria-[current]:bg-brand-700 aria-[current]:text-white">
              <Icono size={24} aria-hidden="true" />{nombre}
            </button>
          ))}
        </div>
        {herramientas.map(({ nombre, icono: Icono, accion }) => (
          <button key={nombre} type="button" onClick={accion} className="w-full min-h-[48px] flex items-center gap-3 border-t border-slate-200 dark:border-slate-700 font-medium">
            <Icono size={19} aria-hidden="true" />{nombre}
          </button>
        ))}
      </Hoja>

      <Hoja abierta={saliendo} onCerrar={() => setSaliendo(false)} titulo="Hay ventas sin enviar"
        pie={<><Boton onClick={() => setSaliendo(false)}>Quedarme</Boton><Boton variante="primario" onClick={() => { setSaliendo(false); logout(); }}>Cerrar sesión igual</Boton></>}>
        <p>{pendientes === 1 ? 'Hay 1 venta guardada' : `Hay ${pendientes} ventas guardadas`} en este equipo. Se {pendientes === 1 ? 'envía' : 'envían'} cuando vuelvas a entrar con este usuario y haya conexión.</p>
      </Hoja>
      <Avisos />
    </div>
  );
}

export default function App() {
  return <Contencion><AuthProvider><ModulosProvider><CartProvider><Principal /></CartProvider></ModulosProvider></AuthProvider></Contencion>;
}
