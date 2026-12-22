import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Check, MessageCircle, Printer } from 'lucide-react';
import { AuthContext } from '../../context/AuthContext';
import { CartContext } from '../../context/CartContext';
import { useModulos } from '../../context/ModulosContext';
import { compartirWhatsApp, formatearPesos, imprimirTicket } from '../../formato';
import { cobrar } from '../../venta';
import { Boton, Hoja, MensajeError } from '../../ui';
import { ResumenTotal } from './Ticket';

const BILLETES = [1000, 2000, 10000, 20000, 50000, 100000];

// Con qué billetes suele pagar la gente: los redondeos hacia arriba del total. 13.700 → 14.000, 15.000, 20.000, 50.000.
export function sugerirPagos(total) {
  if (!(total > 0)) return [];
  const opciones = [1000, 5000, ...BILLETES.slice(2)].map((b) => Math.ceil(total / b) * b).filter((v) => v > total);
  return [...new Set(opciones)].sort((a, b) => a - b).slice(0, 4);
}
export const aPesos = (texto) => Number(String(texto).replace(/\D/g, '')) || 0; // "20.000" → 20000

const opcion = (elegida) => `min-h-[52px] px-3 rounded-md border-2 font-semibold transition-colors ${elegida
  ? 'border-brand-700 bg-brand-700 text-white dark:border-brand-300 dark:bg-brand-300 dark:text-tinta'
  : 'border-slate-300 dark:border-slate-600 hover:border-slate-500 dark:hover:border-slate-400'}`;

function Descuento({ cart }) {
  const { descuento, setDescuento } = cart;
  const [propio, setPropio] = useState(descuento?.tipo === 'monto' ? String(descuento.valor) : '');
  return (
    <fieldset>
      <legend className="font-semibold mb-1.5">Descuento</legend>
      <div className="flex flex-wrap gap-2">
        {[0, 5, 10, 15].map((p) => (
          <button key={p} type="button" aria-pressed={p === 0 ? !descuento : descuento?.tipo === 'porcentaje' && descuento.valor === p}
            onClick={() => { setPropio(''); setDescuento(p ? { tipo: 'porcentaje', valor: p } : null); }}
            className={`${opcion(p === 0 ? !descuento : descuento?.tipo === 'porcentaje' && descuento.valor === p)} !min-h-[44px]`}>{p ? `${p} %` : 'No'}</button>
        ))}
        <label className="flex items-center gap-1.5 flex-1 min-w-[9rem]"><span className="font-semibold">$</span>
          <input inputMode="numeric" placeholder="Otro monto" aria-label="Descuento en pesos" value={propio} className="input-base h-11"
            onChange={(e) => { const v = Math.min(aPesos(e.target.value), cart.subtotal); setPropio(v ? v.toLocaleString('es-AR') : ''); setDescuento(v ? { tipo: 'monto', valor: v } : null); }} />
        </label>
      </div>
    </fieldset>
  );
}

function Cobrada({ hecha, onNueva }) {
  const { activo } = useModulos();
  const boton = useRef(null);
  useEffect(() => { boton.current?.querySelector('button')?.focus(); }, []);
  return (
    <div className="text-center space-y-5 py-2">
      <div>
        <Check size={44} strokeWidth={3} className="mx-auto text-brand-600 dark:text-brand-300" aria-hidden="true" />
        <p className="text-lg font-semibold">{hecha.enCola ? 'Cobrada. Se envía sola cuando vuelva la conexión.' : `Venta ${hecha.ticket.nroRegistro} cobrada`}</p>
      </div>
      {hecha.ticket.vuelto > 0
        ? <p><span className="block font-semibold text-slate-600 dark:text-slate-300">Vuelto</span><span className="etiqueta !text-6xl !px-4 !py-1">{formatearPesos(hecha.ticket.vuelto).replace(/,00$/, '')}</span></p>
        : <p className="font-precio font-bold text-5xl tabular-nums">{formatearPesos(hecha.ticket.total)}</p>}
      {activo('ticket') && (
        <div className="grid grid-cols-2 gap-2">
          <Boton icono={MessageCircle} onClick={() => compartirWhatsApp(hecha.ticket)}>WhatsApp</Boton>
          <Boton icono={Printer} onClick={() => imprimirTicket(hecha.ticket)}>Imprimir</Boton>
        </div>
      )}
      <div ref={boton}><Boton variante="primario" onClick={onNueva} className="w-full !min-h-[56px] !text-lg">Nueva venta</Boton></div>
    </div>
  );
}

// Se monta de nuevo en cada cobro: si quedara algo de la venta anterior, la ventana
// abriría mostrando aquel resultado y el foco no caería en Cobrar.
export default function Cobro({ abierta, ...resto }) {
  return abierta ? <VentanaCobro {...resto} /> : null;
}

function VentanaCobro({ onCerrar, mediosPago, onCobrada }) {
  const cart = useContext(CartContext);
  const { user } = useContext(AuthContext);
  const { activo } = useModulos();
  const [elegido, setCodMedio] = useState(null); // null = el medio por defecto
  const codMedio = elegido ?? (mediosPago.find((m) => m.is_default) || mediosPago[0])?.codMedioPago ?? null;
  const [recibido, setRecibido] = useState(0);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const [hecha, setHecha] = useState(null);
  const mandando = useRef(false); // frena el doble toque antes de que React redibuje

  const medio = mediosPago.find((m) => m.codMedioPago === codMedio);
  const efectivo = !!medio && (medio.esEfectivo ?? /efectivo/i.test(medio.nombreMedioPago));
  const vuelto = efectivo && recibido ? Math.round((recibido - cart.total) * 100) / 100 : 0;
  const pagos = useMemo(() => sugerirPagos(cart.total), [cart.total]);

  // 1, 2, 3 = cómo paga. Se espera un instante: un lector manda muchos números seguidos y no tiene que cambiar nada.
  const espera = useRef(null);
  useEffect(() => {
    if (hecha) return undefined;
    const tecla = (e) => {
      clearTimeout(espera.current);
      if (e.target.closest?.('input, textarea, select') || e.ctrlKey || e.altKey || e.metaKey) return;
      const m = /^[1-9]$/.test(e.key) && mediosPago[Number(e.key) - 1];
      if (m) espera.current = setTimeout(() => { if (!mandando.current) setCodMedio(m.codMedioPago); }, 200);
    };
    window.addEventListener('keydown', tecla);
    return () => { clearTimeout(espera.current); window.removeEventListener('keydown', tecla); };
  }, [hecha, mediosPago]);

  const confirmar = async () => {
    if (mandando.current || !medio || vuelto < 0) return;
    mandando.current = true;
    setEnviando(true); setError('');
    // Se arma antes de cobrar: el ticket en curso se vacía apenas entra la venta.
    const ticket = {
      vendedor: user.username, medioPago: medio.nombreMedioPago, total: cart.total, subtotal: cart.subtotal, descuento: cart.descuentoPesos,
      cliente: cart.cliente?.nombre, telefono: cart.cliente?.telefono, montoRecibido: efectivo ? recibido : 0, vuelto,
      items: cart.cartItems.map((i) => ({ nombre: i.nombre, presentacion: i.selectedPtp?.tipo_presentacion?.nombreTipoPresentacion, cantidad: i.cantidad,
        precioUnitario: i.selectedPtp?.precio ?? 0, subtotal: Math.round((i.selectedPtp?.precio ?? 0) * i.cantidad * 100) / 100 })),
    };
    try {
      const { venta, enCola } = await cobrar({ cart, codMedioPago: codMedio, usuario: user.username });
      setHecha({ enCola, ticket: { ...ticket, nroRegistro: venta?.nroRegistro, fechaRegistro: venta?.fechaRegistro } });
      onCobrada(cart.cartItems);
      cart.clearCart();
    } catch (e) {
      setError(e.message);
    } finally {
      mandando.current = false;
      setEnviando(false);
    }
  };

  return (
    <Hoja abierta onCerrar={onCerrar} titulo={hecha ? 'Listo' : 'Cobrar'} bloqueada={enviando}
      pie={!hecha && <Boton type="submit" form="cobro" variante="cobrar" data-foco ocupado={enviando} disabled={!medio || vuelto < 0 || !cart.cartItems.length} className="w-full !min-h-[60px] !text-xl">Cobrar {formatearPesos(cart.total)}</Boton>}>
      {hecha ? <Cobrada hecha={hecha} onNueva={onCerrar} /> : (
        <form id="cobro" onSubmit={(e) => { e.preventDefault(); confirmar(); }} className="space-y-5">
          <ResumenTotal cart={cart} />
          <fieldset>
            <legend className="font-semibold mb-1.5">¿Cómo paga?</legend>
            <div className="grid grid-cols-2 gap-2">
              {mediosPago.map((m, i) => (
                <button key={m.codMedioPago} type="button" aria-pressed={m.codMedioPago === codMedio} onClick={() => setCodMedio(m.codMedioPago)} className={opcion(m.codMedioPago === codMedio)}>{m.nombreMedioPago}{i < 9 && <kbd aria-hidden="true" className="hidden lg:inline ml-2 font-sans text-sm font-medium opacity-70">{i + 1}</kbd>}</button>
              ))}
            </div>
          </fieldset>
          {efectivo && (
            <fieldset>
              <legend className="font-semibold mb-1.5">¿Con cuánto?</legend>
              <div className="flex flex-wrap gap-2">
                <button type="button" aria-pressed={!recibido} onClick={() => setRecibido(0)} className={`${opcion(!recibido)} !min-h-[44px]`}>Justo</button>
                {pagos.map((p) => <button key={p} type="button" aria-pressed={recibido === p} onClick={() => setRecibido(p)} className={`${opcion(recibido === p)} !min-h-[44px] tabular-nums`}>{formatearPesos(p).replace(/,00$/, '')}</button>)}
                <input inputMode="numeric" placeholder="Otro" aria-label="Con cuánto paga, en pesos" value={recibido ? recibido.toLocaleString('es-AR') : ''} onChange={(e) => setRecibido(aPesos(e.target.value))} className="input-base h-11 !w-28 tabular-nums" />
              </div>
              <p aria-live="polite" className={`mt-2 min-h-[2.25rem] flex items-baseline justify-between font-semibold ${vuelto < 0 ? 'text-red-700 dark:text-red-300' : ''}`}>
                {recibido > 0 && <><span>{vuelto < 0 ? 'Falta' : 'Vuelto'}</span><span className="font-precio font-bold text-3xl tabular-nums">{formatearPesos(Math.abs(vuelto))}</span></>}
              </p>
            </fieldset>
          )}
          {activo('descuentos') && <Descuento cart={cart} />}
          {error && <MensajeError>{error}</MensajeError>}
        </form>
      )}
    </Hoja>
  );
}
