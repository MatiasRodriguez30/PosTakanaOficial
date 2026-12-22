import React, { useEffect, useMemo, useState } from 'react';
import { FileDown, Minus, Plus } from 'lucide-react';
import { getApiUrl } from '../../api';
import { buscar } from '../../buscarLocal';
import { avisar, Boton, BotonIcono, Hoja, MensajeError } from '../../ui';
import { nombrePresentacion, ordenarPresentaciones } from './helpers';

// Tienen que coincidir con MEDIDAS de etiquetas.py.
const MEDIDAS = [
  { id: 'chica', nombre: 'Chica', columnas: 6, filas: 8 },
  { id: 'mediana', nombre: 'Mediana', columnas: 5, filas: 6 },
  { id: 'grande', nombre: 'Grande', columnas: 4, filas: 4 },
];
const MAXIMO = 100;

export async function descargarPdf(ruta, archivo, cuerpo) {
  const token = localStorage.getItem('TAKANA_TOKEN');
  const respuesta = await fetch(`${getApiUrl()}${ruta}`, {
    method: cuerpo ? 'POST' : 'GET',
    headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(cuerpo && { 'Content-Type': 'application/json' }) },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  if (!respuesta.ok) {
    const detalle = (await respuesta.json().catch(() => null))?.detail;
    throw new Error(typeof detalle === 'string' ? detalle : `No se pudo generar el PDF (HTTP ${respuesta.status})`);
  }
  const url = URL.createObjectURL(await respuesta.blob());
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = archivo;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/** Elegir productos, presentaciones y cuántas páginas A4 de cada una. */
export default function ModalEtiquetas({ abierta, onCerrar, productos, iniciales = [], onHecho }) {
  const [elegidos, setElegidos] = useState([]); // ids de producto, en el orden en que se sumaron
  const [paginas, setPaginas] = useState({}); // id de presentación → páginas
  const [medida, setMedida] = useState('mediana');
  const [texto, setTexto] = useState('');
  const [ocupado, setOcupado] = useState('');
  const [error, setError] = useState('');

  const unaSiEsUnica = (producto) => (producto.presentaciones?.length === 1 ? { [producto.presentaciones[0].id]: 1 } : {});
  useEffect(() => {
    if (!abierta) return;
    const lista = productos.filter((p) => iniciales.includes(p.id));
    setElegidos(lista.map((p) => p.id));
    setPaginas(Object.assign({}, ...lista.map(unaSiEsUnica)));
    setTexto(''); setError('');
  }, [abierta]); // eslint-disable-line react-hooks/exhaustive-deps

  const sugeridos = useMemo(() => (texto.trim() ? buscar(productos, texto).map((r) => r.producto).filter((p) => !elegidos.includes(p.id)).slice(0, 6) : []), [texto, productos, elegidos]);
  const lista = elegidos.map((id) => productos.find((p) => p.id === id)).filter(Boolean);
  const renglones = lista.flatMap((p) => ordenarPresentaciones(p.presentaciones)).filter((x) => paginas[x.id] > 0).map((x) => ({ idProductoTipoPresentacion: x.id, paginas: paginas[x.id] }));
  const total = renglones.reduce((s, r) => s + r.paginas, 0);
  const { columnas, filas } = MEDIDAS.find((m) => m.id === medida);

  const poner = (id, n) => setPaginas((p) => ({ ...p, [id]: Math.min(MAXIMO, Math.max(0, n || 0)) }));
  const sumar = (producto) => {
    setElegidos((e) => [...e, producto.id]);
    setPaginas((p) => ({ ...p, ...unaSiEsUnica(producto) }));
    setTexto('');
  };
  const bajar = async (cual, ...pedido) => {
    setOcupado(cual); setError('');
    try {
      await descargarPdf(...pedido);
      avisar('PDF descargado. Al imprimir elegí A4 horizontal y tamaño real (100 %).');
      onHecho?.();
      return true;
    } catch (e) {
      setError(e.message || 'No se pudieron generar las etiquetas.');
      return false;
    } finally { setOcupado(''); }
  };
  const generar = async () => { if (await bajar('elegidas', '/api/productos/etiquetas.pdf', 'etiquetas.pdf', { medida, renglones })) onCerrar(); };

  return (
    <Hoja abierta={abierta} onCerrar={onCerrar} titulo="Etiquetas con código de barras" ancho="42rem" bloqueada={!!ocupado}
      pie={<>
        <p className="mr-auto self-center font-semibold tabular-nums" aria-live="polite">{total ? `${total} ${total === 1 ? 'página' : 'páginas'} · ${total * columnas * filas} etiquetas` : 'Poné cuántas páginas'}</p>
        <Boton variante="primario" icono={FileDown} ocupado={ocupado === 'elegidas'} disabled={!total || total > MAXIMO || !!ocupado} onClick={generar}>Descargar PDF</Boton>
      </>}>
      <div className="space-y-5">
        <fieldset>
          <legend className="font-semibold mb-1.5">Tamaño de la etiqueta</legend>
          <div className="grid grid-cols-3 gap-2">
            {MEDIDAS.map((m) => (
              <button key={m.id} type="button" aria-pressed={medida === m.id} onClick={() => setMedida(m.id)}
                className={`p-2.5 rounded-md border-2 flex flex-col sm:flex-row items-center gap-x-3 gap-y-1.5 text-center sm:text-left ${medida === m.id ? 'border-brand-700 dark:border-brand-300 bg-brand-50 dark:bg-brand-900' : 'border-slate-300 dark:border-slate-600 hover:border-slate-500'}`}>
                <span aria-hidden="true" className="shrink-0 grid gap-px p-px w-14 h-10 bg-slate-500 dark:bg-slate-400" style={{ gridTemplateColumns: `repeat(${m.columnas}, 1fr)` }}>
                  {Array.from({ length: m.columnas * m.filas }, (_, i) => <span key={i} className="bg-white dark:bg-slate-800" />)}
                </span>
                <span><span className="block font-semibold">{m.nombre}</span><span className="block text-sm text-slate-600 dark:text-slate-300">{m.columnas * m.filas} por hoja</span></span>
              </button>
            ))}
          </div>
        </fieldset>

        <div>
          <input type="search" data-foco aria-label="Agregar producto" placeholder="Buscar un producto para agregar…" autoComplete="off" value={texto} onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && sugeridos[0]) { e.preventDefault(); sumar(sugeridos[0]); } }} className="input-base h-11" />
          {sugeridos.length > 0 && (
            <ul className="mt-1 border border-slate-300 dark:border-slate-600 rounded-md divide-y divide-slate-200 dark:divide-slate-700">
              {sugeridos.map((p) => <li key={p.id}><button type="button" onClick={() => sumar(p)} className="w-full min-h-[44px] px-3 text-left font-medium hover:bg-slate-100 dark:hover:bg-slate-700">{p.nombre}</button></li>)}
            </ul>
          )}
          {texto.trim() && !sugeridos.length && <p className="mt-2 text-slate-600 dark:text-slate-400">Nada más con ese nombre.</p>}
        </div>

        {lista.map((producto) => (
          <section key={producto.id} aria-label={producto.nombre}>
            <h3 className="font-semibold">{producto.nombre}</h3>
            <ul className="divide-y divide-slate-200 dark:divide-slate-700">
              {ordenarPresentaciones(producto.presentaciones).map((p) => {
                const cual = `${producto.nombre} ${nombrePresentacion(p)}`;
                const n = paginas[p.id] || 0;
                return (
                  <li key={p.id} className="py-1.5 flex items-center gap-2">
                    <span className="flex-1 min-w-0"><span className="font-medium">{nombrePresentacion(p)}</span>
                      <span className="block text-sm text-slate-600 dark:text-slate-400 tabular-nums">{String(p.sku || '').trim() || 'Sin código: se le crea uno'}</span></span>
                    <BotonIcono icono={Minus} etiqueta={`Una página menos de ${cual}`} disabled={!n} onClick={() => poner(p.id, n - 1)} />
                    <input inputMode="numeric" aria-label={`Páginas de ${cual}`} value={n || ''} placeholder="0" onFocus={(e) => e.target.select()} onChange={(e) => poner(p.id, parseInt(e.target.value.replace(/\D/g, ''), 10))} className="input-base h-11 !w-16 text-center tabular-nums" />
                    <BotonIcono icono={Plus} etiqueta={`Una página más de ${cual}`} onClick={() => poner(p.id, n + 1)} />
                    <span className="hidden sm:inline w-14 text-sm text-slate-600 dark:text-slate-400">{n === 1 ? 'página' : 'páginas'}</span>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {total > MAXIMO && <MensajeError>El máximo son {MAXIMO} páginas por PDF.</MensajeError>}
        {error && <MensajeError>{error}</MensajeError>}

        <div className="pt-4 border-t border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-slate-600 dark:text-slate-300">¿Una de cada uno? Una sola lista con todos los que tienen código propio.</p>
          <Boton ocupado={ocupado === 'todas'} disabled={!!ocupado} onClick={() => bajar('todas', '/api/productos/etiquetas-internas.pdf', 'etiquetas-codigos-internos.pdf')}>Descargar una de cada</Boton>
        </div>
      </div>
    </Hoja>
  );
}
