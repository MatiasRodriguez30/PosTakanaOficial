import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { api } from '../api';
import { claveDiaArgentina, formatearCantidad, formatearPesos } from '../formato';
import {
  Boton, Cargando, Encabezado, MensajeError, Vacio,
} from '../ui';
import { BarrasProporcionales, BarrasVerticales } from '../ui/graficos';

function sumarDiasYmd(ymd, delta) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
}

// Completa con 0 los días sin ventas para que el eje temporal no tenga saltos.
export function completarDias(porDia = [], dias = 30, hoyYmd = claveDiaArgentina(new Date())) {
  const mapa = new Map(porDia.map((d) => [d.dia, d]));
  const salida = [];
  for (let i = dias - 1; i >= 0; i -= 1) {
    const ymd = sumarDiasYmd(hoyYmd, -i);
    const encontrado = mapa.get(ymd);
    salida.push({
      etiqueta: `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`,
      etiquetaLarga: ymd,
      valor: encontrado ? Number(encontrado.total || 0) : 0,
      detalle: encontrado ? `${encontrado.ventas} ${encontrado.ventas === 1 ? 'venta' : 'ventas'}` : '0 ventas',
    });
  }
  return salida;
}

// Completa las 24 horas (0..23) con 0 donde no hubo ventas.
export function completarHoras(porHora = []) {
  const mapa = new Map(porHora.map((h) => [Number(h.hora), h]));
  return Array.from({ length: 24 }, (_, hora) => {
    const encontrado = mapa.get(hora);
    const hh = String(hora).padStart(2, '0');
    return {
      etiqueta: `${hh}h`,
      etiquetaLarga: `${hh}:00 a ${hh}:59`,
      valor: encontrado ? Number(encontrado.total || 0) : 0,
      detalle: encontrado ? `${encontrado.ventas} ${encontrado.ventas === 1 ? 'venta' : 'ventas'}` : '0 ventas',
    };
  });
}

function textoVariacion(actual, anterior) {
  const a = Number(actual || 0);
  const b = Number(anterior || 0);
  if (b === 0 && a === 0) return 'Igual que la semana pasada';
  if (b === 0) return 'Sin ventas ese día la semana pasada';
  const pct = Math.round(((a - b) / b) * 100);
  const signo = pct > 0 ? '+' : '';
  return `${signo}${pct}% contra hace 7 días`;
}

export default function Panel() {
  const [dias, setDias] = useState(30);
  const [datos, setDatos] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [sinConexion, setSinConexion] = useState(false);

  const pedido = useRef(0);
  const cargar = useCallback(async () => {
    const este = ++pedido.current;
    setCargando(true);
    setError('');
    setSinConexion(false);
    try {
      const res = await api.get(`/api/panel?dias=${dias}`);
      if (este !== pedido.current) return;
      setDatos(res);
    } catch (e) {
      if (este !== pedido.current) return;
      setSinConexion(!!e.sinConexion);
      setError(e.sinConexion ? 'Sin conexión con el servidor.' : (e.message || 'No se pudo cargar el panel.'));
    } finally {
      if (este === pedido.current) setCargando(false);
    }
  }, [dias]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const serieDias = useMemo(() => (datos ? completarDias(datos.porDia, dias) : []), [datos, dias]);
  const serieHoras = useMemo(() => (datos ? completarHoras(datos.porHora) : []), [datos]);

  const totalMedios = useMemo(
    () => (datos?.porMedio || []).reduce((acc, m) => acc + Number(m.total || 0), 0),
    [datos]
  );

  return (
    <div className="flex flex-col h-full min-h-0">
      <Encabezado titulo="Panel" detalle={`Últimos ${dias} días · hora argentina`}>
        <div role="group" aria-label="Período del panel" className="flex rounded-md border border-slate-400 dark:border-slate-500 overflow-hidden">
          {[7, 30, 90, 365].map((d, i) => (
            <button
              key={d}
              type="button"
              aria-pressed={dias === d}
              onClick={() => setDias(d)}
              className={`min-h-[40px] px-3 text-sm font-medium ${i > 0 ? 'border-l border-slate-300 dark:border-slate-600' : ''} ${
                dias === d ? 'bg-brand-700 text-white' : 'hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              {d === 365 ? '1 año' : `${d} d`}
            </button>
          ))}
        </div>
      </Encabezado>

      <div className="flex-1 min-h-0 overflow-y-auto p-4 md:p-6">
        {cargando ? (
          <Cargando texto="Calculando resumen…" />
        ) : error ? (
          <MensajeError onReintentar={cargar}>
            {sinConexion ? 'Sin conexión. Revisá la red y reintentá.' : error}
          </MensajeError>
        ) : !datos ? (
          <Vacio icono={BarChart3} titulo="Sin datos" accion={<Boton onClick={cargar}>Reintentar</Boton>} />
        ) : (
          <div className="max-w-6xl space-y-5">
            {/* Bloque principal: Hoy vs mismo día semana pasada + resumen del período (sin tarjetitas iguales) */}
            <section aria-label="Resumen de ventas" className="surface-card p-4 md:p-5 space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-700">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">Hoy</p>
                  <p className="font-precio text-4xl font-bold tabular-nums leading-tight mt-0.5">
                    {formatearPesos(datos.hoy?.total || 0)}
                  </p>
                  <p className="text-sm text-slate-600 dark:text-slate-400 tabular-nums">
                    {datos.hoy?.ventas || 0} {datos.hoy?.ventas === 1 ? 'venta' : 'ventas'} ·{' '}
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {textoVariacion(datos.hoy?.total, datos.mismoDiaSemanaPasada?.total)}
                    </span>
                  </p>
                </div>

                <div className="text-left sm:text-right tabular-nums">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                    Mismo día semana pasada
                  </p>
                  <p className="font-precio text-2xl font-bold text-slate-700 dark:text-slate-200">
                    {formatearPesos(datos.mismoDiaSemanaPasada?.total || 0)}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {datos.mismoDiaSemanaPasada?.ventas || 0} {datos.mismoDiaSemanaPasada?.ventas === 1 ? 'venta' : 'ventas'}
                  </p>
                </div>
              </div>

              <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-x-6 gap-y-3 tabular-nums">
                <div>
                  <dt className="text-xs uppercase text-slate-600 dark:text-slate-400">Facturado ({dias} d)</dt>
                  <dd className="text-xl font-bold">{formatearPesos(datos.periodo?.total || 0)}</dd>
                  <dd className="text-xs text-slate-600 dark:text-slate-400">{datos.periodo?.ventas || 0} ventas</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase text-slate-600 dark:text-slate-400">Ticket promedio</dt>
                  <dd className="text-xl font-bold">{formatearPesos(datos.periodo?.ticketPromedio || 0)}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase text-slate-600 dark:text-slate-400">Descuentos</dt>
                  <dd className="text-xl font-bold">{formatearPesos(datos.periodo?.descuentos || 0)}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase text-slate-600 dark:text-slate-400">Anuladas</dt>
                  <dd className="text-xl font-bold">{datos.periodo?.anuladas || 0}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase text-slate-600 dark:text-slate-400">Ganancia estimada</dt>
                  {datos.periodo?.ganancia !== null && datos.periodo?.ganancia !== undefined ? (
                    <>
                      <dd className="text-xl font-bold text-brand-700 dark:text-brand-300">
                        {formatearPesos(datos.periodo.ganancia)}
                      </dd>
                      {datos.periodo.renglonesSinCosto > 0 && (
                        <dd className="text-xs text-slate-600 dark:text-slate-400">
                          {datos.periodo.renglonesSinCosto} {datos.periodo.renglonesSinCosto === 1 ? 'renglón' : 'renglones'} sin costo afuera
                        </dd>
                      )}
                    </>
                  ) : (
                    <dd className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                      Activá “Costos” en Ajustes
                    </dd>
                  )}
                </div>
              </dl>
            </section>

            {/* Gráficos SVG: ventas por día y por hora */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              <div className="surface-card p-4">
                <BarrasVerticales titulo={`Ventas por día (${dias} d)`} datos={serieDias} altura={185} />
              </div>
              <div className="surface-card p-4">
                <BarrasVerticales titulo="Ventas por hora del día" datos={serieHoras} altura={185} />
              </div>
            </div>

            {/* Medios de pago + Lo más vendido */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="surface-card p-4 space-y-3">
                <h2 className="text-sm font-bold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                  Medios de pago
                </h2>
                <BarrasProporcionales
                  titulo="Ventas por medio de pago"
                  vacio="Sin ventas en el período."
                  filas={(datos.porMedio || []).map((m) => {
                    const pct = totalMedios > 0 ? Math.round((Number(m.total || 0) / totalMedios) * 100) : 0;
                    return {
                      clave: m.medio,
                      etiqueta: m.medio,
                      valor: m.total,
                      detalle: `${pct}% · ${m.ventas}`,
                    };
                  })}
                />
              </div>

              <div className="surface-card p-4 space-y-3">
                <h2 className="text-sm font-bold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                  Lo más vendido
                </h2>
                <BarrasProporcionales
                  titulo="Productos más vendidos"
                  vacio="Sin ventas en el período."
                  filas={(datos.masVendidos || []).map((p, idx) => ({
                    clave: `${p.producto}-${p.presentacion}-${idx}`,
                    etiqueta: p.producto,
                    subetiqueta: p.presentacion,
                    valor: p.total,
                    detalle: `${formatearCantidad(p.cantidad)} u.`,
                  }))}
                />
              </div>
            </div>

            {/* Lo que no se vende */}
            <section aria-label="Productos sin ventas" className="surface-card overflow-hidden">
              <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-700 flex items-baseline justify-between gap-2">
                <h2 className="text-sm font-bold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                  Sin ventas en los últimos {dias} días
                </h2>
                <span className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                  {datos.sinVentas?.length || 0} productos
                </span>
              </div>
              {datos.sinVentas?.length ? (
                <ul className="p-4 flex flex-wrap gap-2 max-h-56 overflow-y-auto">
                  {datos.sinVentas.map((p) => (
                    <li
                      key={p.idProducto}
                      className="text-sm px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-700/70 text-slate-800 dark:text-slate-200"
                    >
                      {p.producto}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="p-4 text-sm text-slate-600 dark:text-slate-400">
                  Todos los productos activos tuvieron al menos una venta.
                </p>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
