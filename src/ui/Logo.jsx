import React from 'react';

// La T de Takana: los brazos caen como orejas y el palo es el hocico.
export default function Logo({ className = 'w-9 h-9' }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <rect width="64" height="64" rx="12" fill="#ffcb14" />
      <path fill="#171b18" d="M20 13h24c7 0 11 5 11 12v9c0 5-3 8-6.500 8S42 39 42 34v-8h-3v19c0 5-3 8-7 8s-7-3-7-8V26h-3v8c0 5-3 8-6.500 8S9 39 9 34v-9c0-7 4-12 11-12z" />
      <circle cx="27" cy="21" r="2.200" fill="#ffcb14" />
      <circle cx="37" cy="21" r="2.200" fill="#ffcb14" />
    </svg>
  );
}

const TRANSICION = 'transition-transform duration-200 ease-out motion-reduce:transition-none motion-reduce:!transform-none';

/**
 * Sabueso de Takana para la pantalla de entrada (la T del logo a escala enorme,
 * asomándose desde abajo). Estados: 'reposo' | 'usuario' | 'clave' | 'espiando' | 'error'.
 */
export function Sabueso({ estado = 'reposo', miradaX = 0, miradaY = 0, className = '' }) {
  const x = Math.max(-1, Math.min(1, Number(miradaX) || 0));
  const y = Math.max(-1, Math.min(1, Number(miradaY) || 0));

  const esError = estado === 'error';
  const esClave = estado === 'clave';
  const esEspiando = estado === 'espiando';
  const esUsuario = estado === 'usuario';

  const cabezaTransform = esError
    ? 'translate(0px, 10px)'
    : esClave
      ? 'translate(0px, 2px)'
      : esEspiando
        ? 'rotate(2deg)'
        : esUsuario
          ? `rotate(${(x * 2.5).toFixed(2)}deg)`
          : 'translate(0px, 0px)';

  const orejaIzqTransform = esClave
    ? 'translate(2px, -5px) rotate(-83deg)'
    : esEspiando
      ? 'translate(-4px, -4px) rotate(-74deg)'
      : esError
        ? 'translate(-2px, 14px) rotate(13deg)'
        : esUsuario
          ? 'rotate(5deg)'
          : 'rotate(0deg)';

  const orejaDerTransform = esClave
    ? 'translate(-2px, -5px) rotate(83deg)'
    : esEspiando
      ? 'translate(2px, 0px) rotate(-10deg)'
      : esError
        ? 'translate(2px, 14px) rotate(-13deg)'
        : esUsuario
          ? 'rotate(-5deg)'
          : 'rotate(0deg)';

  const pupilaDx = esError ? 0 : esEspiando ? 3 : esUsuario ? x * 4.5 : 0;
  const pupilaDy = esError ? 3 : esEspiando ? 2.5 : esUsuario ? 2 + y * 1.5 : 0;
  const pupilaTransform = `translate(${pupilaDx.toFixed(2)}px, ${pupilaDy.toFixed(2)}px)`;

  const bordeIzqVisible = esClave || esEspiando;
  const bordeDerVisible = esClave;

  return (
    <svg
      viewBox="0 0 260 215"
      className={className}
      aria-hidden="true"
      focusable="false"
      data-sabueso
      data-estado={estado}
    >
      <g
        className={TRANSICION}
        style={{ transformOrigin: '130px 180px', transform: cabezaTransform }}
      >
        {/* Cabeza y hocico (el palo central de la T, recortado por el borde inferior) */}
        <path
          fill="#171b18"
          d="M72 34h116c21 0 36 14 36 35v12c0 12-9 20-21 20h-41v138h-64V101H57c-12 0-21-8-21-20V69c0-21 15-35 36-35z"
        />

        {/* Trufa sutil sobre el hocico para dar carácter sin romper la silueta */}
        <rect x="114" y="156" width="32" height="22" rx="11" fill="#252b26" />
        <ellipse cx="123" cy="164" rx="4" ry="2.2" fill="#3a423b" />

        {/* Ojo izquierdo */}
        <circle cx="107" cy="74" r="11.5" className="fill-etiqueta-400 dark:fill-etiqueta-500" />
        <g className={TRANSICION} style={{ transform: pupilaTransform }}>
          <circle cx="107" cy="74" r="5.3" fill="#171b18" />
          <circle cx="109.2" cy="71.6" r="1.8" fill="#fff3c4" />
        </g>

        {/* Ojo derecho */}
        <circle cx="153" cy="74" r="11.5" className="fill-etiqueta-400 dark:fill-etiqueta-500" />
        <g className={TRANSICION} style={{ transform: pupilaTransform }}>
          <circle cx="153" cy="74" r="5.3" fill="#171b18" />
          <circle cx="155.2" cy="71.6" r="1.8" fill="#fff3c4" />
        </g>

        {/* Párpados caídos en error (gesto apenado) */}
        <g
          className="transition-opacity duration-200 ease-out motion-reduce:transition-none"
          style={{ opacity: esError ? 1 : 0 }}
        >
          <path d="M93 66 L120 60 L120 71 L93 74 Z" fill="#171b18" />
          <path d="M167 66 L140 60 L140 71 L167 74 Z" fill="#171b18" />
        </g>

        {/* Oreja izquierda (brazo izquierdo de la T; se pliega sobre el ojo en contraseña) */}
        <g
          className={TRANSICION}
          style={{ transformOrigin: '64px 66px', transform: orejaIzqTransform }}
        >
          <rect
            x="36"
            y="42"
            width="52"
            height="104"
            rx="26"
            fill="#171b18"
            strokeWidth="4.5"
            className="stroke-etiqueta-400 dark:stroke-etiqueta-500 transition-opacity duration-150"
            strokeOpacity={bordeIzqVisible ? 1 : 0}
          />
        </g>

        {/* Oreja derecha (brazo derecho de la T; se pliega en contraseña y abre un poco al espiar) */}
        <g
          className={TRANSICION}
          style={{ transformOrigin: '196px 66px', transform: orejaDerTransform }}
        >
          <rect
            x="172"
            y="42"
            width="52"
            height="104"
            rx="26"
            fill="#171b18"
            strokeWidth="4.5"
            className="stroke-etiqueta-400 dark:stroke-etiqueta-500 transition-opacity duration-150"
            strokeOpacity={bordeDerVisible ? 1 : 0}
          />
        </g>
      </g>
    </svg>
  );
}
