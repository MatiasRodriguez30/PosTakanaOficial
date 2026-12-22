import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Camera, ChevronDown, Search } from 'lucide-react';
import { api } from '../../api';
import { buscarPorCodigo } from '../../buscarLocal';
import { useCatalogo } from '../../catalogo';
import { useLector } from '../../escaner';
import { useAhorro } from '../../fotos';
import { formatearCantidad } from '../../formato';
import { avisar, Boton, Cargando, Hoja, MensajeError, Vacio } from '../../ui';
import FotoMarcada from './FotoMarcada';
import { buscarEnFotos, esDatoViejo, formatearVisto, parteDeLaFoto } from './helpersLugares';

const TOPE = 40;

/** Busca una bolsa en las últimas fotos guardadas y muestra en qué foto y en qué parte se la vio. */
export default function HojaDondeEsta({ abierta, onCerrar, onSacarFotos }) {
  return abierta ? <Buscador onCerrar={onCerrar} onSacarFotos={onSacarFotos} /> : null;
}

function ListaVistas({ halladas, abiertaClave, onElegir }) {
  return (
    <ul aria-label="Dónde se vio" className="divide-y divide-slate-200 dark:divide-slate-700 border-y border-slate-200 dark:border-slate-700">
      {halladas.map((g) => {
        const vista = g.clave === abiertaClave;
        const lugar = `${g.lugar}${g.estante ? `, ${g.estante}` : ''}, foto ${g.nroFoto}: ${parteDeLaFoto(g.cajas[0])}`;
        return (
          <li key={g.clave}>
            <button type="button" aria-expanded={vista} onClick={() => onElegir(vista ? null : g.clave)} className="w-full min-h-[56px] py-2.5 flex items-center gap-3 text-left hover:bg-slate-100 dark:hover:bg-slate-700">
              <span className="flex-1 min-w-0">
                <span className="block font-semibold">{g.titulo}{g.kilos && ` · ${g.kilos}`}{g.cajas.length > 1 && ` · se ven ${g.cajas.length}`}</span>
                <span className="block text-sm">{lugar}</span>
                <span className="block text-sm text-slate-600 dark:text-slate-400">
                  Vista {formatearVisto(g.fecha)}{esDatoViejo(g.fecha) && ' · dato viejo'}{!g.seguro && ' · no es seguro que sea ésa'}
                </span>
              </span>
              <ChevronDown size={20} aria-hidden="true" className={`shrink-0 transition-transform ${vista ? 'rotate-180' : ''}`} />
            </button>
            {vista && <div className="pb-3"><FotoMarcada ruta={g.foto} cajas={g.cajas} alt={`${g.titulo} en ${lugar}`} /></div>}
          </li>
        );
      })}
    </ul>
  );
}

/** Lo mismo para un producto ya elegido: se abre directo en su foto, con lo anotado en cada lugar. */
export function HojaDondeEstaProducto({ producto, onCerrar, onSacarFotos }) {
  const ahorro = useAhorro();
  const [datos, setDatos] = useState(null); // { vistas, anotados, lugares }
  const [lugar, setLugar] = useState(null); // codLugar; null = todos
  const [error, setError] = useState('');
  const [elegida, setElegida] = useState(undefined);

  const cargar = useCallback(async () => {
    setError('');
    try {
      const [vistas, existencias, lugares] = await Promise.all([api.get('/api/lugares/vistas'), api.get('/api/lugares/existencias'), api.get('/api/lugares')]);
      const suyo = (x) => x.idProducto === producto.id;
      setDatos({ vistas: vistas.filter(suyo), anotados: existencias.filter(suyo), lugares });
    } catch (e) { setError(e.message); }
  }, [producto.id]);
  useEffect(() => { cargar(); }, [cargar]);

  const { lugares = [] } = datos || {};
  const deAca = (x) => lugar === null || x.codLugar === lugar;
  const halladas = useMemo(() => buscarEnFotos((datos?.vistas || []).filter((v) => lugar === null || v.codLugar === lugar), ''), [datos, lugar]);
  const anotados = (datos?.anotados || []).map((e) => ({ ...e, lugares: e.lugares.filter(deAca) })).filter((e) => e.lugares.length);
  const nombreLugar = lugares.find((l) => l.codLugar === lugar)?.nombre;
  const abiertaClave = elegida === undefined ? (ahorro ? null : halladas[0]?.clave) : elegida;
  return (
    <Hoja abierta onCerrar={onCerrar} titulo={`¿Dónde está ${producto.nombre}?`} ancho="40rem">
      <div className="space-y-4">
        {error && <MensajeError onReintentar={cargar}>{error}</MensajeError>}
        {!datos && !error && <Cargando texto="Buscando dónde está…" />}
        {lugares.length > 1 && (
          <div role="group" aria-label="En qué lugar" className="flex flex-wrap gap-2">
            {[{ codLugar: null, nombre: 'Todos' }, ...lugares].map((l) => (
              <button key={l.codLugar ?? 'todos'} type="button" aria-pressed={lugar === l.codLugar} onClick={() => { setLugar(l.codLugar); setElegida(undefined); }}
                className={`min-h-[44px] px-4 rounded-md border font-semibold ${lugar === l.codLugar ? 'bg-brand-700 text-white border-brand-700' : 'border-slate-400 dark:border-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700'}`}>{l.nombre}</button>
            ))}
          </div>
        )}
        {anotados.length > 0 && (
          <ul aria-label="Cuánto hay en cada lugar" className="space-y-1">
            {anotados.map((e) => (
              <li key={e.idProductoTipoPresentacion}>
                <span className="font-semibold">{e.presentacion}:</span> {e.lugares.map((l) => `${l.nombre} ${formatearCantidad(l.cantidad)}`).join(' · ')}
              </li>
            ))}
          </ul>
        )}
        {halladas.length > 0 && <ListaVistas halladas={halladas} abiertaClave={abiertaClave} onElegir={setElegida} />}
        {datos && !halladas.length && (
          <Vacio icono={Camera} titulo={anotados.length ? `No aparece en las últimas fotos${nombreLugar ? ` de ${nombreLugar}` : ''}` : nombreLugar ? `No se lo vio en ${nombreLugar}` : 'Todavía no se sabe dónde está'} accion={<Boton variante="primario" icono={Camera} onClick={onSacarFotos}>Sacar fotos en Stock</Boton>}>
            Sacales fotos a los estantes desde Stock y acá te muestra en cuál se vio.
          </Vacio>
        )}
      </div>
    </Hoja>
  );
}

function Buscador({ onCerrar, onSacarFotos }) {
  const { productos } = useCatalogo();
  const ahorro = useAhorro(); // ahorrando datos, la foto se baja recién al tocar el resultado
  const [vistas, setVistas] = useState(null);
  const [error, setError] = useState('');
  const [texto, setTexto] = useState('');
  const [elegida, setElegida] = useState(undefined); // undefined = la primera; null = ninguna

  const cargar = useCallback(async () => {
    setError('');
    try { setVistas(await api.get('/api/lugares/vistas')); } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);

  const buscarTexto = (t) => { setTexto(t); setElegida(undefined); };
  useLector((codigo) => {
    const h = buscarPorCodigo(productos, codigo);
    if (h) buscarTexto(`${h.producto.nombre} ${h.presentacion.tipo_presentacion?.nombreTipoPresentacion || ''}`.replace(/[()]/g, ' ').trim());
    else { setTexto(''); avisar.error(`El código ${codigo} no está cargado en ningún producto`); }
  });

  const halladas = useMemo(() => buscarEnFotos(vistas || [], texto), [vistas, texto]);
  const abiertaClave = elegida === undefined ? (texto.trim() && !ahorro ? halladas[0]?.clave : null) : elegida;

  return (
    <Hoja abierta onCerrar={onCerrar} titulo="¿Dónde está?" ancho="40rem">
      <div className="space-y-3">
        <div className="relative">
          <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400 pointer-events-none" aria-hidden="true" />
          <input data-foco type="text" autoComplete="off" enterKeyHint="search" aria-label="Qué bolsa buscás" placeholder="Buscar: vagoneta gato 20"
            value={texto} onChange={(e) => buscarTexto(e.target.value)} className="input-base h-12 !pl-10 !text-lg" />
        </div>
        {error && <MensajeError onReintentar={cargar}>{error}</MensajeError>}
        {!vistas && !error && <Cargando texto="Buscando en las fotos…" />}
        {vistas && !vistas.length && (
          <Vacio icono={Camera} titulo="Todavía no hay bolsas reconocidas" accion={<Boton variante="primario" icono={Camera} onClick={onSacarFotos}>Sacar fotos</Boton>}>
            Sacales fotos a los estantes y guardalas: después buscás acá y te muestra dónde se vio cada bolsa.
          </Vacio>
        )}
        {vistas?.length > 0 && !halladas.length && <p role="status" className="py-4 text-slate-600 dark:text-slate-400">No aparece en las últimas fotos. Puede estar tapada o no haber salido en ninguna.</p>}
        {halladas.length > 0 && (
          <>
            <p role="status" className="text-sm text-slate-600 dark:text-slate-400">{texto.trim() ? 'Se vio en:' : 'Todo lo que se vio en las últimas fotos:'}</p>
            <ListaVistas halladas={halladas.slice(0, TOPE)} abiertaClave={abiertaClave} onElegir={setElegida} />
            {halladas.length > TOPE && <p className="text-sm text-slate-600 dark:text-slate-400">Hay {halladas.length - TOPE} más: escribí la marca para acotar.</p>}
          </>
        )}
      </div>
    </Hoja>
  );
}
