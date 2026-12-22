// Gráficos propios en SVG (sin librerías externas), sobrios y accesibles.
import React, { useId, useState } from 'react';
import { formatearPesos } from '../formato';

const valorCorto = (n) => {
  const num = Number(n) || 0;
  if (Math.abs(num) >= 1_000_000) return `$${(num / 1_000_000).toFixed(1).replace('.0', '')}M`;
  if (Math.abs(num) >= 1_000) return `$${Math.round(num / 1_000)}k`;
  return `$${Math.round(num)}`;
};

/**
 * Gráfico de barras verticales en SVG con soporte de teclado, foco/hover y tabla accesible oculta.
 * datos: [{ etiqueta, etiquetaLarga?, valor, detalle? }]
 */
export function BarrasVerticales({
  datos = [],
  titulo,
  formatearValor = formatearPesos,
  formatearEje = valorCorto,
  altura = 180,
  vacio = 'Sin datos en este período.',
}) {
  const idTitulo = useId();
  const [activo, setActivo] = useState(null);

  if (!datos.length) {
    return <p className="text-sm text-slate-600 dark:text-slate-400 py-4">{vacio}</p>;
  }

  const max = Math.max(...datos.map((d) => Number(d.valor) || 0), 0);
  const techo = max > 0 ? max : 1;
  const ancho = 640;
  const alto = altura;
  const padIzq = 52;
  const padDer = 10;
  const padSup = 14;
  const padInf = 26;
  const areaAncho = ancho - padIzq - padDer;
  const areaAlto = alto - padSup - padInf;

  const n = datos.length;
  const paso = areaAncho / Math.max(n, 1);
  const anchoBarra = Math.max(3, Math.min(28, paso * 0.68));
  const cadaCuantos = n > 24 ? Math.ceil(n / 7) : n > 14 ? 3 : n > 9 ? 2 : 1;

  const seleccionado = activo !== null && datos[activo] ? datos[activo] : null;
  const resumenSr = `${titulo}. Máximo: ${formatearValor(max)}. ${datos.length} puntos.`;

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-1.5 min-h-[1.5rem]">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">{titulo}</p>
        <p aria-live="polite" className="text-sm tabular-nums text-slate-700 dark:text-slate-300">
          {seleccionado ? (
            <>
              <span className="font-semibold">{seleccionado.etiquetaLarga || seleccionado.etiqueta}:</span>{' '}
              <span className="font-bold">{formatearValor(seleccionado.valor)}</span>
              {seleccionado.detalle ? <span className="text-slate-500 dark:text-slate-400"> · {seleccionado.detalle}</span> : null}
            </>
          ) : (
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {max > 0 ? `Máximo ${formatearValor(max)}` : 'Sin movimiento'}
            </span>
          )}
        </p>
      </div>

      <svg
        viewBox={`0 0 ${ancho} ${alto}`}
        role="list"
        aria-labelledby={idTitulo}
        className="w-full h-auto select-none overflow-visible"
        onMouseLeave={() => setActivo(null)}
      >
        <title id={idTitulo}>{resumenSr}</title>

        {/* Líneas guía horizontales: 0%, 50%, 100% */}
        {[0, 0.5, 1].map((frac) => {
          const y = padSup + areaAlto * (1 - frac);
          return (
            <g key={frac}>
              <line
                x1={padIzq}
                y1={y}
                x2={ancho - padDer}
                y2={y}
                className={frac === 0 ? 'stroke-slate-300 dark:stroke-slate-600' : 'stroke-slate-200 dark:stroke-slate-700'}
                strokeWidth="1"
                strokeDasharray={frac === 0 ? undefined : '3 3'}
              />
              <text
                x={padIzq - 6}
                y={y + 4}
                textAnchor="end"
                className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono"
              >
                {frac === 0 ? '0' : formatearEje(techo * frac)}
              </text>
            </g>
          );
        })}

        {datos.map((d, i) => {
          const val = Number(d.valor) || 0;
          const h = val > 0 ? Math.max(2, (val / techo) * areaAlto) : 0;
          const cx = padIzq + i * paso + paso / 2;
          const x = cx - anchoBarra / 2;
          const y = padSup + areaAlto - h;
          const esActivo = activo === i;
          const mostrarEtiqueta = i % cadaCuantos === 0 || i === n - 1;

          return (
            <g
              key={`${d.etiqueta}-${i}`}
              tabIndex={0}
              role="listitem"
              aria-label={`${d.etiquetaLarga || d.etiqueta}: ${formatearValor(val)}${d.detalle ? `, ${d.detalle}` : ''}`}
              onMouseEnter={() => setActivo(i)}
              onFocus={() => setActivo(i)}
              onBlur={() => setActivo((prev) => (prev === i ? null : prev))}
              className="outline-none cursor-pointer"
            >
              {/* Zona táctil/hover completa de la columna */}
              <rect
                x={padIzq + i * paso}
                y={padSup}
                width={paso}
                height={areaAlto}
                fill="transparent"
              />
              {h > 0 ? (
                <rect
                  x={x}
                  y={y}
                  width={anchoBarra}
                  height={h}
                  rx="2"
                  className={
                    esActivo
                      ? 'fill-brand-900 dark:fill-brand-200 transition-colors'
                      : 'fill-brand-700 dark:fill-brand-400 transition-colors'
                  }
                />
              ) : (
                <rect
                  x={x}
                  y={padSup + areaAlto - 1.5}
                  width={anchoBarra}
                  height={1.5}
                  className={esActivo ? 'fill-slate-500 dark:fill-slate-300' : 'fill-slate-300 dark:fill-slate-700'}
                />
              )}
              {mostrarEtiqueta && (
                <text
                  x={cx}
                  y={alto - 6}
                  textAnchor="middle"
                  className="fill-slate-600 dark:fill-slate-400 text-[10px] font-mono"
                >
                  {d.etiqueta}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {/* Tabla accesible oculta para lectores de pantalla */}
      <table className="sr-only">
        <caption>{titulo}</caption>
        <thead>
          <tr>
            <th>Período</th>
            <th>Valor</th>
          </tr>
        </thead>
        <tbody>
          {datos.map((d, i) => (
            <tr key={`${d.etiqueta}-${i}`}>
              <td>{d.etiquetaLarga || d.etiqueta}</td>
              <td>{formatearValor(d.valor)}{d.detalle ? ` (${d.detalle})` : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Barras horizontales proporcionales (reemplaza gráficos de torta).
 * filas: [{ clave, etiqueta, subetiqueta?, valor, textoValor?, detalle? }]
 */
export function BarrasProporcionales({
  filas = [],
  titulo,
  formatearValor = formatearPesos,
  vacio = 'Sin datos para mostrar.',
}) {
  if (!filas.length) {
    return <p className="text-sm text-slate-600 dark:text-slate-400 py-3">{vacio}</p>;
  }

  const max = Math.max(...filas.map((f) => Number(f.valor) || 0), 1);

  return (
    <div aria-label={titulo}>
      <ul className="space-y-2.5">
        {filas.map((f, idx) => {
          const val = Number(f.valor) || 0;
          const pct = Math.max(0, Math.min(100, (val / max) * 100));
          return (
            <li key={f.clave ?? `${f.etiqueta}-${idx}`} className="space-y-1">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-sm">
                <div className="min-w-0">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{f.etiqueta}</span>
                  {f.subetiqueta ? (
                    <span className="text-slate-600 dark:text-slate-400"> · {f.subetiqueta}</span>
                  ) : null}
                </div>
                <div className="shrink-0 text-right tabular-nums ml-auto">
                  <span className="font-bold text-slate-900 dark:text-slate-100">
                    {f.textoValor ?? formatearValor(val)}
                  </span>
                  {f.detalle ? (
                    <span className="text-xs text-slate-600 dark:text-slate-400 ml-1.5">{f.detalle}</span>
                  ) : null}
                </div>
              </div>
              <svg
                viewBox="0 0 100 4"
                preserveAspectRatio="none"
                role="img"
                aria-label={`${f.etiqueta}: ${Math.round(pct)}% del máximo`}
                className="w-full h-2 rounded-sm overflow-hidden block"
              >
                <rect x="0" y="0" width="100" height="4" className="fill-slate-200 dark:fill-slate-700" />
                <rect
                  x="0"
                  y="0"
                  width={pct > 0 ? Math.max(1.5, pct) : 0}
                  height="4"
                  className="fill-brand-700 dark:fill-brand-400"
                />
              </svg>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
