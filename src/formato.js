import { leerComprobante } from './comprobante';

const TZ_AR = 'America/Argentina/Buenos_Aires';

const formatoARS = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const formatoFechaHoraAR = new Intl.DateTimeFormat('es-AR', {
  timeZone: TZ_AR,
  dateStyle: 'short',
  timeStyle: 'short',
});

const formatoFechaDiaAR = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ_AR,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function redondearCentavos(valor) {
  const num = Number(valor);
  if (!Number.isFinite(num)) return 0;
  const signo = num < 0 ? -1 : 1;
  return (signo * Math.round((Math.abs(num) + Number.EPSILON) * 100)) / 100;
}

export function formatearPesos(valor) {
  const num = Number(valor);
  return formatoARS.format(Number.isFinite(num) ? num : 0);
}

export function formatearCantidad(valor) {
  const num = Number(valor);
  if (!Number.isFinite(num)) return '0';
  return String(Number(num.toFixed(3))).replace('.', ',');
}

// El backend guarda fechas en UTC sin sufijo "Z". Si viene sin zona horaria,
// la interpretamos como UTC para convertirla correctamente a hora Argentina.
export function parsearFechaUTC(iso) {
  if (!iso) return null;
  if (iso instanceof Date) return Number.isNaN(iso.getTime()) ? null : iso;
  const texto = String(iso).trim();
  const tieneZona = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(texto);
  const fecha = new Date(tieneZona ? texto : `${texto}Z`);
  return Number.isNaN(fecha.getTime()) ? null : fecha;
}

export function formatearFechaHora(iso) {
  const fecha = parsearFechaUTC(iso);
  if (!fecha) return '—';
  return formatoFechaHoraAR.format(fecha);
}

export function claveDiaArgentina(fechaOIso) {
  const fecha = parsearFechaUTC(fechaOIso);
  if (!fecha) return '';
  return formatoFechaDiaAR.format(fecha);
}

export function esHoyArgentina(iso) {
  const dia = claveDiaArgentina(iso);
  if (!dia) return false;
  return dia === claveDiaArgentina(new Date());
}

export function esUltimosDiasArgentina(iso, dias = 7) {
  const fecha = parsearFechaUTC(iso);
  if (!fecha) return false;
  const limite = Date.now() - dias * 24 * 60 * 60 * 1000;
  return fecha.getTime() >= limite;
}

// ─── Sonido de escáner ──────────────────────────────────────────────────────

const CLAVE_SONIDO = 'TAKANA_SONIDO_ESCANEO';
let audioCtx = null;

export function leerSonidoEscaneo() {
  try {
    const guardado = localStorage.getItem(CLAVE_SONIDO);
    return guardado === null ? true : guardado === 'true';
  } catch {
    return true;
  }
}

export function guardarSonidoEscaneo(activo) {
  try {
    localStorage.setItem(CLAVE_SONIDO, activo ? 'true' : 'false');
  } catch {
    // ignorar si storage está bloqueado
  }
}

export function reproducirBeepEscaneo(exito = true) {
  if (!leerSonidoEscaneo()) return;
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    if (!audioCtx) audioCtx = new AudioContextClass();
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    const ahora = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(exito ? 1280 : 340, ahora);

    const duracion = exito ? 0.075 : 0.14;
    gain.gain.setValueAtTime(0.001, ahora);
    gain.gain.linearRampToValueAtTime(0.12, ahora + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, ahora + duracion);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(ahora);
    osc.stop(ahora + duracion + 0.01);
  } catch {
    // Navegador sin soporte o audio bloqueado
  }
}

// ─── Comprobante / Ticket térmico (58 / 80 mm) y WhatsApp ────────────────────

// El usuario para entrar no se muestra nunca: sólo el nombre que se le puso en Ajustes.
const quienAtendio = (venta, datos) => (Object.hasOwn(datos.vendedores, venta.vendedor || '') ? datos.vendedores[venta.vendedor].trim() : '');
const datosNegocio = (datos) => [datos.direccion, datos.telefono && `Tel: ${datos.telefono}`, datos.redes].filter(Boolean);

export function armarTextoTicket(venta, datos = leerComprobante()) {
  if (!venta) return '';
  const atendio = quienAtendio(venta, datos);
  const lineas = [
    datos.nombre,
    ...datosNegocio(datos),
    'Comprobante de venta (no fiscal)',
    '--------------------------------',
  ];
  if (venta.anulada) lineas.push('*** VENTA ANULADA ***');
  if (venta.nroRegistro) lineas.push(`Comprobante: #${venta.nroRegistro}`);
  lineas.push(`Fecha: ${formatearFechaHora(venta.fechaRegistro)}`);
  if (atendio) lineas.push(`Te atendió: ${atendio}`);
  if (venta.cliente) lineas.push(`Cliente: ${venta.cliente}`);
  if (venta.medioPago) lineas.push(`Pago: ${venta.medioPago}`);
  lineas.push('--------------------------------');

  for (const item of venta.items || []) {
    const cant = formatearCantidad(item.cantidad);
    const pres = item.presentacion ? ` (${item.presentacion})` : '';
    lineas.push(`${item.nombre}${pres}`);
    lineas.push(`  ${cant} x ${formatearPesos(item.precioUnitario)} = ${formatearPesos(item.subtotal)}`);
  }

  lineas.push('--------------------------------');
  if (venta.descuento > 0) {
    lineas.push(`Subtotal: ${formatearPesos(venta.subtotal ?? venta.total + venta.descuento)}`);
    lineas.push(`Descuento: -${formatearPesos(venta.descuento)}`);
  }
  lineas.push(`TOTAL: ${formatearPesos(venta.total)}`);

  if (venta.montoRecibido > 0 && venta.vuelto >= 0) {
    lineas.push(`Recibido: ${formatearPesos(venta.montoRecibido)}`);
    lineas.push(`Vuelto: ${formatearPesos(venta.vuelto)}`);
  }
  if (!venta.anulada && datos.mensaje.trim()) lineas.push('', datos.mensaje.trim());
  return lineas.join('\n');
}

function escaparHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function imprimirTicket(venta, datos = leerComprobante()) {
  if (!venta) return;
  const atendio = quienAtendio(venta, datos);
  const filasHtml = (venta.items || [])
    .map(
      (item) => `
      <div class="item">
        <div class="nombre">${escaparHtml(item.nombre)}${item.presentacion ? ` <span class="pres">(${escaparHtml(item.presentacion)})</span>` : ''}</div>
        <div class="calc">
          <span>${escaparHtml(formatearCantidad(item.cantidad))} x ${escaparHtml(formatearPesos(item.precioUnitario))}</span>
          <strong>${escaparHtml(formatearPesos(item.subtotal))}</strong>
        </div>
      </div>`
    )
    .join('');

  const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>Ticket ${venta.nroRegistro ? `#${escaparHtml(venta.nroRegistro)}` : ''}</title>
  <style>
    @page { margin: 4mm; }
    * { box-sizing: border-box; }
    body {
      font-family: 'IBM Plex Mono', 'Courier New', monospace;
      font-size: 12px;
      line-height: 1.35;
      color: #000;
      margin: 0;
      padding: 4mm;
      width: 72mm;
      max-width: 100%;
    }
    .centro { text-align: center; }
    .titulo { font-size: 15px; font-weight: 700; letter-spacing: 0.5px; }
    .sub { font-size: 10px; margin-top: 2px; }
    .sep { border-top: 1px dashed #000; margin: 8px 0; }
    .meta { font-size: 11px; }
    .meta div { display: flex; justify-content: space-between; gap: 8px; }
    .item { margin-bottom: 6px; }
    .nombre { font-weight: 600; word-break: break-word; }
    .pres { font-weight: 400; font-size: 11px; }
    .calc { display: flex; justify-content: space-between; font-size: 11px; font-variant-numeric: tabular-nums; }
    .total { display: flex; justify-content: space-between; font-size: 15px; font-weight: 700; font-variant-numeric: tabular-nums; margin-top: 4px; }
    .extra { display: flex; justify-content: space-between; font-size: 11px; font-variant-numeric: tabular-nums; margin-top: 2px; }
    .pie { white-space: pre-line; text-align: center; font-size: 11px; margin-top: 10px; }
  </style>
</head>
<body>
  <div class="centro">
    <div class="titulo">${escaparHtml(datos.nombre)}</div>
    ${datosNegocio(datos).map((d) => `<div class="sub">${escaparHtml(d)}</div>`).join('')}
    <div class="sub">Comprobante de venta (no fiscal)</div>
    ${venta.anulada ? '<div class="titulo">*** VENTA ANULADA ***</div>' : ''}
  </div>
  <div class="sep"></div>
  <div class="meta">
    ${venta.nroRegistro ? `<div><span>Comprobante</span><span>#${escaparHtml(venta.nroRegistro)}</span></div>` : ''}
    <div><span>Fecha</span><span>${escaparHtml(formatearFechaHora(venta.fechaRegistro))}</span></div>
    ${atendio ? `<div><span>Te atendió</span><span>${escaparHtml(atendio)}</span></div>` : ''}
    ${venta.cliente ? `<div><span>Cliente</span><span>${escaparHtml(venta.cliente)}</span></div>` : ''}
    ${venta.medioPago ? `<div><span>Pago</span><span>${escaparHtml(venta.medioPago)}</span></div>` : ''}
  </div>
  <div class="sep"></div>
  ${filasHtml}
  <div class="sep"></div>
  ${
    venta.descuento > 0
      ? `<div class="extra"><span>Subtotal</span><span>${escaparHtml(formatearPesos(venta.subtotal ?? venta.total + venta.descuento))}</span></div>
         <div class="extra"><span>Descuento</span><span>-${escaparHtml(formatearPesos(venta.descuento))}</span></div>`
      : ''
  }
  <div class="total">
    <span>TOTAL</span>
    <span>${escaparHtml(formatearPesos(venta.total))}</span>
  </div>
  ${
    venta.montoRecibido > 0 && venta.vuelto >= 0
      ? `<div class="extra"><span>Recibido</span><span>${escaparHtml(formatearPesos(venta.montoRecibido))}</span></div>
         <div class="extra"><span>Vuelto</span><span>${escaparHtml(formatearPesos(venta.vuelto))}</span></div>`
      : ''
  }
  ${venta.anulada || !datos.mensaje.trim() ? '' : `<div class="pie">${escaparHtml(datos.mensaje.trim())}</div>`}
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    iframe.remove();
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();

  setTimeout(() => {
    try {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
    } finally {
      setTimeout(() => iframe.remove(), 2000);
    }
  }, 150);
}

// Celular argentino como lo pide wa.me (549 + característica + número). Acepta "011 15-1234-5678",
// "+54 9 11...", "1112345678". Si no se entiende, devuelve '' y WhatsApp deja elegir el contacto.
export function telefonoWhatsApp(telefono) {
  let n = String(telefono ?? '').replace(/\D/g, '').replace(/^00/, '');
  if (n.startsWith('54') && n.length > 10) n = n.slice(2).replace(/^9/, '');
  n = n.replace(/^0/, '');
  if (n.length === 12) n = n.replace(/^(11|[23]\d{2,3}?)15(?=\d{6,8}$)/, '$1');
  return n.length === 10 ? `549${n}` : '';
}

export function compartirWhatsApp(venta) {
  const texto = armarTextoTicket(venta);
  if (!texto) return;
  const url = `https://wa.me/${telefonoWhatsApp(venta.telefono)}?text=${encodeURIComponent(texto)}`;
  window.open(url, '_blank', 'noopener,noreferrer');
}

export async function copiarTicket(venta) {
  const texto = armarTextoTicket(venta);
  if (!texto) return false;
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    return false;
  }
}
