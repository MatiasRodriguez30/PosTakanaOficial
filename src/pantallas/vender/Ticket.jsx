import React, { useContext, useState } from 'react';
import { PauseCircle, ReceiptText, Trash2, UserPlus, UserRound, X } from 'lucide-react';
import { CartContext } from '../../context/CartContext';
import { useModulos } from '../../context/ModulosContext';
import CantidadTicket from '../../components/CantidadTicket';
import { formatearPesos } from '../../formato';
import { avisar, Boton, BotonIcono, Hoja, Vacio } from '../../ui';

export function ResumenTotal({ cart }) {
  return (
    <div className="tabular-nums">
      {cart.descuentoPesos > 0 && (
        <>
          <p className="flex justify-between text-slate-600 dark:text-slate-400"><span>Subtotal</span><span>{formatearPesos(cart.subtotal)}</span></p>
          <p className="flex justify-between font-medium"><span>Descuento</span><span>−{formatearPesos(cart.descuentoPesos)}</span></p>
        </>
      )}
      <p className="flex items-baseline justify-between gap-3">
        <span className="font-semibold">Total</span>
        <span className="font-precio font-bold text-4xl leading-none" aria-live="polite">{formatearPesos(cart.total)}</span>
      </p>
    </div>
  );
}

export default function Ticket({ onCobrar, onElegirCliente, enHoja = false }) {
  const cart = useContext(CartContext);
  const { activo } = useModulos();
  const [verEspera, setVerEspera] = useState(false);
  const { cartItems, cliente, enEspera = [] } = cart;
  const vacio = cartItems.length === 0;

  const quitar = (item) => {
    cart.removeFromCart(item._key);
    avisar(`Sacaste ${item.nombre}`, { accion: 'Deshacer', onAccion: () => cart.addToCart(item, item.cantidad) });
  };

  return (
    <section aria-label="Ticket" className="h-full min-h-0 flex flex-col bg-white dark:bg-slate-800">
      <header className="shrink-0 flex items-center gap-1 pl-4 pr-1 py-1 border-b border-slate-200 dark:border-slate-700">
        {enHoja ? <span className="flex-1 text-slate-600 dark:text-slate-400">{cartItems.length} {cartItems.length === 1 ? 'producto' : 'productos'}</span> : <h2 className="flex-1 font-bold text-lg">Ticket</h2>}
        {enEspera.length > 0 && <Boton variante="plano" onClick={() => setVerEspera(true)}>En espera ({enEspera.length})</Boton>}
        <BotonIcono icono={PauseCircle} etiqueta="Dejar en espera y atender a otro" disabled={vacio} onClick={() => { cart.estacionar(); avisar('La venta quedó en espera'); }} />
      </header>

      {activo('clientes') && (
        <div className="shrink-0 border-b border-slate-200 dark:border-slate-700 flex items-center pr-1">
          <button type="button" onClick={onElegirCliente} className="flex-1 min-w-0 min-h-[46px] px-4 flex items-center gap-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-700">
            {cliente ? <UserRound size={18} className="shrink-0" /> : <UserPlus size={18} className="shrink-0 text-slate-600 dark:text-slate-400" />}
            <span className={`truncate ${cliente ? 'font-semibold' : 'text-slate-600 dark:text-slate-400'}`}>{cliente ? cliente.nombre : 'Agregar cliente (opcional)'}</span>
          </button>
          {cliente && <BotonIcono icono={X} etiqueta="Quitar cliente" onClick={() => cart.setCliente(null)} />}
        </div>
      )}

      {vacio ? (
        <Vacio icono={ReceiptText} titulo="Pasá el lector o tocá un precio">Lo que agregues aparece acá.</Vacio>
      ) : (
        <ul className="flex-1 min-h-0 overflow-y-auto overscroll-contain divide-y divide-dashed divide-slate-300 dark:divide-slate-600">
          {cartItems.map((item) => (
            <li key={item._key} data-renglon={item.selectedPtp?.id} className="pl-4 pr-1 py-2.5">
              <div className="flex items-start gap-2">
                <div className="flex-1 min-w-0">
                  <p className="font-semibold leading-snug [overflow-wrap:anywhere]">{item.nombre}</p>
                  <p className="text-sm text-slate-600 dark:text-slate-400 tabular-nums">{item.selectedPtp?.tipo_presentacion?.nombreTipoPresentacion} · {formatearPesos(item.selectedPtp?.precio)}</p>
                </div>
                <p className="font-precio font-bold text-xl tabular-nums pt-0.5">{formatearPesos((item.selectedPtp?.precio ?? 0) * item.cantidad)}</p>
                <BotonIcono icono={Trash2} etiqueta={`Sacar ${item.nombre}`} tamano={17} className="-mt-1.5" onClick={() => quitar(item)} />
              </div>
              <div className="pr-3">
                <CantidadTicket cantidad={item.cantidad} precio={item.selectedPtp?.precio ?? 0} presentacion={item.selectedPtp?.tipo_presentacion?.nombreTipoPresentacion}
                  onCambiar={(c) => cart.updateQuantity(item._key, c)} />
              </div>
            </li>
          ))}
        </ul>
      )}

      <footer className="shrink-0 px-4 py-3 space-y-3 border-t-2 border-dashed border-slate-300 dark:border-slate-600">
        <ResumenTotal cart={cart} />
        <Boton variante="cobrar" disabled={vacio} onClick={onCobrar} className="w-full !min-h-[56px] !text-lg">Cobrar <kbd className="hidden lg:inline font-sans text-sm font-medium opacity-70">F9</kbd></Boton>
      </footer>

      <Hoja abierta={verEspera} onCerrar={() => setVerEspera(false)} titulo="Ventas en espera">
        <ul className="space-y-2">
          {enEspera.map((v) => (
            <li key={v.id}>
              <button type="button" onClick={() => { cart.retomar(v.id); setVerEspera(false); }} className="w-full min-h-[56px] px-4 py-2 flex items-center justify-between gap-3 rounded-md border border-slate-400 dark:border-slate-500 text-left hover:bg-slate-50 dark:hover:bg-slate-700">
                <span className="min-w-0"><span className="block font-semibold truncate">{v.cliente?.nombre || v.cartItems?.map((i) => i.nombre).join(', ')}</span>
                  <span className="text-sm text-slate-600 dark:text-slate-400">{v.cartItems?.length} {v.cartItems?.length === 1 ? 'producto' : 'productos'}</span></span>
                <span className="font-precio font-bold text-xl tabular-nums">{formatearPesos((v.cartItems || []).reduce((s, i) => s + (i.selectedPtp?.precio ?? 0) * i.cantidad, 0))}</span>
              </button>
            </li>
          ))}
        </ul>
        {!vacio && <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">Al retomar una, la venta de ahora queda en espera.</p>}
      </Hoja>
    </section>
  );
}
