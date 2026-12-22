import React, { useCallback, useEffect, useState } from 'react';
import { guardarComprobante, traerComprobante } from '../../comprobante';
import { useModulos } from '../../context/ModulosContext';
import { armarTextoTicket } from '../../formato';
import { avisar, Boton, Campo, Cargando, MensajeError } from '../../ui';

const muestra = (vendedor) => ({
  nroRegistro: 123, fechaRegistro: new Date(), vendedor, medioPago: 'Efectivo', total: 32000, montoRecibido: 35000, vuelto: 3000,
  items: [{ nombre: 'Dogui Adulto', presentacion: '15kg', cantidad: 1, precioUnitario: 32000, subtotal: 32000 }],
});

export default function Comprobante() {
  const { activo } = useModulos();
  const [guardado, setGuardado] = useState(null);
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async () => {
    setError('');
    try {
      const d = await traerComprobante();
      setGuardado(d); setDatos(d);
    } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);

  if (!datos) return error ? <div className="p-4 md:p-6"><MensajeError onReintentar={cargar}>{error}</MensajeError></div> : <Cargando />;

  const poner = (campo) => (e) => setDatos({ ...datos, [campo]: e.target.value });
  const usuarios = datos.usuarios || [];
  const conNombre = usuarios.find((u) => datos.vendedores[u]?.trim());
  const cambio = JSON.stringify(datos) !== JSON.stringify(guardado);

  const guardar = async (e) => {
    e.preventDefault();
    setGuardando(true); setError('');
    try {
      const { usuarios: _, ...cuerpo } = datos;
      const d = await guardarComprobante(cuerpo);
      setGuardado(d); setDatos(d);
      avisar('Comprobante guardado');
    } catch (err) { setError(err.message); } finally { setGuardando(false); }
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 md:p-6">
      <div className="max-w-5xl grid lg:grid-cols-[minmax(0,1fr)_auto] gap-6 items-start">
        <form onSubmit={guardar} className="space-y-4">
          <p className="text-slate-600 dark:text-slate-400">Es lo que se imprime o se manda por WhatsApp al terminar la venta. Lo que dejes vacío no aparece.</p>
          {!activo('ticket') && <p className="font-semibold">El módulo Ticket está apagado: prendelo en Módulos para poder imprimir o mandar el comprobante.</p>}
          <Campo etiqueta="Nombre del negocio"><input required maxLength={40} value={datos.nombre} onChange={poner('nombre')} /></Campo>
          <div className="grid sm:grid-cols-2 gap-4">
            <Campo etiqueta="Dirección"><input maxLength={80} value={datos.direccion} onChange={poner('direccion')} /></Campo>
            <Campo etiqueta="Teléfono"><input maxLength={40} inputMode="tel" value={datos.telefono} onChange={poner('telefono')} /></Campo>
          </div>
          <Campo etiqueta="Instagram, web u horario"><input maxLength={80} value={datos.redes} onChange={poner('redes')} /></Campo>
          <Campo etiqueta="Mensaje al final"><textarea maxLength={200} rows={2} className="!h-auto py-2" value={datos.mensaje} onChange={poner('mensaje')} /></Campo>
          <fieldset className="space-y-3">
            <legend className="text-lg font-bold">Quién atendió</legend>
            <p className="text-slate-600 dark:text-slate-400">El nombre que ve el cliente. El usuario para entrar no cambia; si lo dejás vacío, no se muestra quién atendió.</p>
            <div className="grid sm:grid-cols-2 gap-4">
              {usuarios.map((u) => (
                <Campo key={u} etiqueta={u}><input maxLength={40} placeholder="No mostrar" value={datos.vendedores[u] || ''}
                  onChange={(e) => setDatos({ ...datos, vendedores: { ...datos.vendedores, [u]: e.target.value } })} /></Campo>
              ))}
            </div>
          </fieldset>
          {error && <MensajeError>{error}</MensajeError>}
          <Boton type="submit" variante="primario" ocupado={guardando} disabled={!cambio || !datos.nombre.trim()} className="w-full sm:w-auto">Guardar</Boton>
        </form>
        <section aria-label="Así queda" className="min-w-0">
          <h2 className="font-semibold mb-2">Así queda</h2>
          <pre className="w-[21rem] max-w-full p-4 bg-white text-black border border-slate-300 rounded-md font-mono text-sm whitespace-pre-wrap break-words">{armarTextoTicket(muestra(conNombre), datos)}</pre>
        </section>
      </div>
    </div>
  );
}
