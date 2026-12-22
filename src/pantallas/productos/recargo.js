import { aNumero } from '../../components/CantidadTicket';

export const PASOS_REDONDEO = [
  { valor: 0, texto: 'Sin redondeo' },
  { valor: 10, texto: 'A $10' },
  { valor: 50, texto: 'A $50' },
  { valor: 100, texto: 'A $100' },
  { valor: 500, texto: 'A $500' },
  { valor: 1000, texto: 'A $1.000' },
];

// /api/precios/aumento acepta sólo 0, 10, 50 y 100.
export const PASOS_REDONDEO_AUMENTO = PASOS_REDONDEO.filter((p) => p.valor <= 100);

export const PASO_REDONDEO_DEFECTO = 50;

const PASOS_VALIDOS = new Set(PASOS_REDONDEO.map((p) => p.valor));
const CLAVE_REDONDEO = 'TAKANA_REDONDEO_RECARGO';

const fmtPesosEntero = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const fmtPesosCentavos = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const fmtPorcentaje = new Intl.NumberFormat('es-AR', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 1,
});

// Convierte un número finito a decimal exacto { num: BigInt, exp: number } = num / 10^exp (exp >= 0).
function aDecimalExacto(valor) {
  const s = String(valor).trim();
  const m = /^([+-]?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(s);
  if (!m) return null;
  const signo = m[1] === '-' ? -1n : 1n;
  const entera = m[2];
  const frac = m[3] || '';
  const sci = m[4] ? parseInt(m[4], 10) : 0;
  let exp = frac.length - sci;
  let num = BigInt(entera + frac);
  if (exp < 0) {
    num *= 10n ** BigInt(-exp);
    exp = 0;
  }
  return { num: signo * num, exp };
}

// División entera con redondeo mitad hacia afuera de cero (ROUND_HALF_UP de Decimal en Python).
function dividirHalfUp(numerador, denominador) {
  const signo = numerador < 0n ? -1n : 1n;
  const absNum = numerador < 0n ? -numerador : numerador;
  const q = absNum / denominador;
  const rem = absNum % denominador;
  const redondeado = rem * 2n >= denominador ? q + 1n : q;
  return signo * redondeado;
}

/**
 * Calcula el precio de venta aplicando un recargo porcentual sobre el costo
 * y redondeando al múltiplo más cercano de `paso` (mitad hacia arriba, nunca 0).
 * Coincide exactamente con `_calcular_precio` del backend para los pasos compartidos.
 */
export function precioConRecargo(costo, pct, paso = PASO_REDONDEO_DEFECTO) {
  const c = Number(costo);
  if (!Number.isFinite(c) || c <= 0) return 0;
  const p = Number(pct);
  const r = Number(paso ?? 0);
  if (!Number.isFinite(p) || !Number.isFinite(r) || r < 0) return NaN;

  const cDec = aDecimalExacto(c);
  const pDec = aDecimalExacto(p);
  if (!cDec || !pDec) return NaN;

  // factor = 1 + pct / 100
  const escPct = 10n ** BigInt(pDec.exp);
  const factorNum = 100n * escPct + pDec.num;
  const factorExp = pDec.exp + 2;

  // bruto = costo * factor
  const brutoNum = cDec.num * factorNum;
  const brutoExp = cDec.exp + factorExp;

  if (brutoNum <= 0n) {
    return r === 0 ? 0.01 : r;
  }

  if (r === 0) {
    const centavos = dividirHalfUp(brutoNum * 100n, 10n ** BigInt(brutoExp));
    const nuevo = Number(centavos) / 100;
    return nuevo > 0 ? nuevo : 0.01;
  }

  const rDec = aDecimalExacto(r);
  if (!rDec || rDec.num <= 0n) return NaN;

  const multiplos = dividirHalfUp(
    brutoNum * 10n ** BigInt(rDec.exp),
    rDec.num * 10n ** BigInt(brutoExp)
  );
  const nuevo = Number(multiplos * rDec.num) / 10 ** rDec.exp;
  return nuevo > 0 ? nuevo : r;
}

/**
 * Calcula el recargo porcentual real sobre el costo: ((precio - costo) / costo) * 100.
 * Devuelve null si falta el costo, si el costo es <= 0 o si el precio es <= 0.
 */
export function recargoDe(precio, costo) {
  if (precio === null || precio === undefined || precio === '') return null;
  if (costo === null || costo === undefined || costo === '') return null;
  const p = Number(precio);
  const c = Number(costo);
  if (!Number.isFinite(p) || !Number.isFinite(c) || c <= 0 || p <= 0) return null;

  const pDec = aDecimalExacto(p);
  const cDec = aDecimalExacto(c);
  if (!pDec || !cDec || cDec.num <= 0n) return null;

  // (p - c) / c * 100, redondeado a 2 decimales con ROUND_HALF_UP para evitar ruido binario.
  const expMax = Math.max(pDec.exp, cDec.exp);
  const pEsc = pDec.num * 10n ** BigInt(expMax - pDec.exp);
  const cEsc = cDec.num * 10n ** BigInt(expMax - cDec.exp);
  const dif = pEsc - cEsc;

  // Escalamos por 100 (porcentaje) * 100 (2 decimales) = 10000
  const centesimas = dividirHalfUp(dif * 10000n, cEsc);
  const res = Number(centesimas) / 100;
  return Object.is(res, -0) ? 0 : res;
}

/**
 * Lee un recargo escrito por el usuario: acepta "30", "30%", "30,5", "-10", "-10,5 %".
 * Devuelve null si está vacío, NaN si es inválido.
 */
export function parsearRecargoEntrada(texto) {
  const bruto = String(texto ?? '').trim();
  if (!bruto) return null;
  const limpio = bruto.replace(/\s*%\s*$/, '').trim();
  if (!limpio) return NaN;
  if (
    !/^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(limpio) &&
    !/^[+-]?\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(limpio)
  ) {
    return NaN;
  }
  const n = aNumero(limpio);
  return Number.isFinite(n) ? n : NaN;
}

export function formatearPesosLimpio(valor) {
  const num = Number(valor);
  if (!Number.isFinite(num)) return fmtPesosEntero.format(0);
  const centavos = Math.round(Math.abs(num) * 100) % 100;
  return centavos === 0 ? fmtPesosEntero.format(num) : fmtPesosCentavos.format(num);
}

export function formatearPorcentaje(valor) {
  const num = Number(valor);
  if (!Number.isFinite(num)) return '0';
  return fmtPorcentaje.format(Object.is(num, -0) ? 0 : num);
}

export function formatearNumeroEditable(valor) {
  const num = Number(valor);
  if (!Number.isFinite(num)) return '';
  return String(Object.is(num, -0) ? 0 : num).replace('.', ',');
}

export function formatearRecargoEditable(valor) {
  const num = Number(valor);
  if (!Number.isFinite(num)) return '';
  const redondeado = Math.round(num * 10) / 10;
  return String(Object.is(redondeado, -0) ? 0 : redondeado).replace('.', ',');
}

export function leerPasoRedondeo() {
  try {
    const raw = localStorage.getItem(CLAVE_REDONDEO);
    if (raw === null) return PASO_REDONDEO_DEFECTO;
    const n = Number(raw);
    return PASOS_VALIDOS.has(n) ? n : PASO_REDONDEO_DEFECTO;
  } catch {
    return PASO_REDONDEO_DEFECTO;
  }
}

export function guardarPasoRedondeo(paso) {
  const n = Number(paso);
  if (!PASOS_VALIDOS.has(n)) return;
  try {
    localStorage.setItem(CLAVE_REDONDEO, String(n));
  } catch {
    // Modo privado estricto: ignorar
  }
}
