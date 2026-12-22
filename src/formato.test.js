import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  redondearCentavos,
  formatearPesos,
  formatearCantidad,
  parsearFechaUTC,
  formatearFechaHora,
  claveDiaArgentina,
  esHoyArgentina,
  esUltimosDiasArgentina,
  leerSonidoEscaneo,
  guardarSonidoEscaneo,
  reproducirBeepEscaneo,
  armarTextoTicket,
  imprimirTicket,
  compartirWhatsApp,
  copiarTicket,
} from './formato';

// Normaliza espacios no separables (\u00a0) que usa Intl en es-AR para comparar texto legible
const normEspacios = (str) => str.replace(/\u00a0/g, ' ');

describe('formato.js', () => {
  describe('redondearCentavos', () => {
    it('redondea a dos decimales manejando punto flotante, negativos y no finitos', () => {
      expect(redondearCentavos(0.1 + 0.2)).toBe(0.3);
      expect(redondearCentavos(1.005)).toBe(1.01);
      expect(redondearCentavos(-1.005)).toBe(-1.01);
      expect(redondearCentavos(100 / 3)).toBe(33.33);
      expect(redondearCentavos(NaN)).toBe(0);
      expect(redondearCentavos(Infinity)).toBe(0);
    });
  });

  describe('formatearPesos', () => {
    it('formatea importes en pesos argentinos con dos decimales y separadores locales', () => {
      expect(normEspacios(formatearPesos(0))).toBe('$ 0,00');
      expect(normEspacios(formatearPesos(500))).toBe('$ 500,00');
      expect(normEspacios(formatearPesos(1234.5))).toBe('$ 1.234,50');
      expect(normEspacios(formatearPesos(1234567.89))).toBe('$ 1.234.567,89');
    });

    it('redondea decimales a dos cifras (incluyendo errores de punto flotante)', () => {
      expect(normEspacios(formatearPesos(0.1 + 0.2))).toBe('$ 0,30');
      expect(normEspacios(formatearPesos(1500 * (500 / 1500)))).toBe('$ 500,00');
      expect(normEspacios(formatearPesos(99.999))).toBe('$ 100,00');
      expect(normEspacios(formatearPesos(10.004))).toBe('$ 10,00');
      expect(normEspacios(formatearPesos(10.006))).toBe('$ 10,01');
    });

    it('acepta números negativos y strings numéricos', () => {
      expect(normEspacios(formatearPesos(-250.5))).toBe('-$ 250,50');
      expect(normEspacios(formatearPesos('1500.75'))).toBe('$ 1.500,75');
    });

    it('devuelve $ 0,00 ante valores inválidos o no finitos', () => {
      expect(normEspacios(formatearPesos(null))).toBe('$ 0,00');
      expect(normEspacios(formatearPesos(undefined))).toBe('$ 0,00');
      expect(normEspacios(formatearPesos(NaN))).toBe('$ 0,00');
      expect(normEspacios(formatearPesos(Infinity))).toBe('$ 0,00');
      expect(normEspacios(formatearPesos(-Infinity))).toBe('$ 0,00');
      expect(normEspacios(formatearPesos('abc'))).toBe('$ 0,00');
      expect(normEspacios(formatearPesos(''))).toBe('$ 0,00');
    });
  });

  describe('formatearCantidad', () => {
    it('formatea enteros sin decimales y decimales con coma sin ceros sobrantes', () => {
      expect(formatearCantidad(1)).toBe('1');
      expect(formatearCantidad(0)).toBe('0');
      expect(formatearCantidad(2.0)).toBe('2');
      expect(formatearCantidad(1.5)).toBe('1,5');
      expect(formatearCantidad(0.25)).toBe('0,25');
      expect(formatearCantidad(0.125)).toBe('0,125');
    });

    it('redondea a 3 decimales para ventas sueltas por importe ("dame $500")', () => {
      // $500 de un alimento a $1500/kg -> 0,333333... kg
      expect(formatearCantidad(500 / 1500)).toBe('0,333');
      // $1000 de un alimento a $1500/kg -> 0,666666... kg
      expect(formatearCantidad(1000 / 1500)).toBe('0,667');
      // Casi entero que redondea al entero
      expect(formatearCantidad(1.9999)).toBe('2');
      // Muy chico: redondea a 0 en 3 decimales
      expect(formatearCantidad(0.0004)).toBe('0');
      // Negativo muy chico no devuelve "-0"
      expect(formatearCantidad(-0.0001)).toBe('0');
    });

    it('devuelve "0" ante valores no finitos o strings con coma', () => {
      expect(formatearCantidad(NaN)).toBe('0');
      expect(formatearCantidad(Infinity)).toBe('0');
      expect(formatearCantidad(undefined)).toBe('0');
      expect(formatearCantidad('1,5')).toBe('0');
      expect(formatearCantidad('1.5')).toBe('1,5');
    });
  });

  describe('fechas en zona horaria Argentina (UTC-3)', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('parsearFechaUTC agrega Z cuando el ISO viene sin zona horaria', () => {
      const sinZona = parsearFechaUTC('2026-05-10T15:30:00');
      const conZ = parsearFechaUTC('2026-05-10T15:30:00Z');
      expect(sinZona).toBeInstanceOf(Date);
      expect(sinZona.getTime()).toBe(conZ.getTime());
    });

    it('parsearFechaUTC respeta offsets explícitos, instancias Date y recorta espacios', () => {
      const conOffset = parsearFechaUTC('  2026-05-10T12:30:00-03:00  ');
      expect(conOffset.toISOString()).toBe('2026-05-10T15:30:00.000Z');

      const fecha = new Date('2026-05-10T15:30:00Z');
      expect(parsearFechaUTC(fecha)).toBe(fecha);
    });

    it('parsearFechaUTC devuelve null para entradas vacías o inválidas', () => {
      expect(parsearFechaUTC(null)).toBeNull();
      expect(parsearFechaUTC('')).toBeNull();
      expect(parsearFechaUTC('no-es-fecha')).toBeNull();
      expect(parsearFechaUTC(new Date('invalida'))).toBeNull();
    });

    it('claveDiaArgentina cambia de día a las 03:00 UTC (00:00 hora Argentina)', () => {
      expect(claveDiaArgentina('2026-05-10T02:59:59')).toBe('2026-05-09');
      expect(claveDiaArgentina('2026-05-10T03:00:00')).toBe('2026-05-10');
      expect(claveDiaArgentina('invalida')).toBe('');
      expect(claveDiaArgentina(null)).toBe('');
    });

    it('formatearFechaHora convierte UTC a hora Argentina y devuelve "—" si es inválida', () => {
      expect(formatearFechaHora(null)).toBe('—');
      expect(formatearFechaHora('basura')).toBe('—');

      // 2026-05-10 01:30 UTC -> 9/5/2026 22:30 (o 10:30 p. m. según versión de CLDR) en Argentina
      const texto = formatearFechaHora('2026-05-10T01:30:00');
      expect(texto).toMatch(/22:30|10:30\s*p\.\s*m\./i);
      expect(texto).toMatch(/9\/0?5\/2026|09\/05\/2026|9\/5\/26/);
    });

    it('esHoyArgentina evalúa el día según horario de Argentina y no UTC', () => {
      // 2026-05-10T02:30:00Z es 2026-05-09 23:30 en Argentina
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-05-10T02:30:00Z'));

      expect(esHoyArgentina('2026-05-09T03:00:00')).toBe(true);   // 00:00 AR del 9/5
      expect(esHoyArgentina('2026-05-10T02:59:00')).toBe(true);   // 23:59 AR del 9/5
      expect(esHoyArgentina('2026-05-10T03:00:00')).toBe(false);  // 00:00 AR del 10/5
      expect(esHoyArgentina('2026-05-09T02:59:00')).toBe(false);  // 23:59 AR del 8/5
      expect(esHoyArgentina(null)).toBe(false);
    });

    it('esUltimosDiasArgentina valida el borde exacto de los N días', () => {
      vi.useFakeTimers();
      const ahora = new Date('2026-05-10T15:00:00Z');
      vi.setSystemTime(ahora);

      const hace7DiasExactos = new Date(ahora.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
      const unMsAntesDe7Dias = new Date(ahora.getTime() - 7 * 24 * 60 * 60 * 1000 - 1).toISOString();

      expect(esUltimosDiasArgentina(hace7DiasExactos)).toBe(true);
      expect(esUltimosDiasArgentina(unMsAntesDe7Dias)).toBe(false);
      expect(esUltimosDiasArgentina('2026-05-09T15:00:00', 1)).toBe(true);
      expect(esUltimosDiasArgentina('2026-05-08T15:00:00', 1)).toBe(false);
      expect(esUltimosDiasArgentina(null)).toBe(false);
    });
  });

  describe('sonido de escaneo', () => {
    it('por defecto está activo y se puede desactivar/reactivar en localStorage', () => {
      expect(leerSonidoEscaneo()).toBe(true);

      guardarSonidoEscaneo(false);
      expect(leerSonidoEscaneo()).toBe(false);

      guardarSonidoEscaneo(true);
      expect(leerSonidoEscaneo()).toBe(true);
    });

    it('no rompe si localStorage lanza error', () => {
      vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('blocked');
      });
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('blocked');
      });

      expect(leerSonidoEscaneo()).toBe(true);
      expect(() => guardarSonidoEscaneo(false)).not.toThrow();
    });

    it('reproducirBeepEscaneo no suena si está desactivado y usa frecuencia según éxito', () => {
      const setValueAtTime = vi.fn();
      const start = vi.fn();
      const stop = vi.fn();
      const resume = vi.fn().mockResolvedValue(undefined);

      const mockCtx = {
        state: 'suspended',
        currentTime: 1,
        destination: {},
        resume,
        createOscillator: vi.fn(() => ({
          type: '',
          frequency: { setValueAtTime },
          connect: vi.fn(),
          start,
          stop,
        })),
        createGain: vi.fn(() => ({
          gain: {
            setValueAtTime: vi.fn(),
            linearRampToValueAtTime: vi.fn(),
            exponentialRampToValueAtTime: vi.fn(),
          },
          connect: vi.fn(),
        })),
      };

      const AudioCtxMock = vi.fn(() => mockCtx);
      const originalAudioCtx = window.AudioContext;
      window.AudioContext = AudioCtxMock;

      try {
        guardarSonidoEscaneo(false);
        reproducirBeepEscaneo(true);
        expect(AudioCtxMock).not.toHaveBeenCalled();

        guardarSonidoEscaneo(true);
        reproducirBeepEscaneo(true);
        expect(resume).toHaveBeenCalled();
        expect(setValueAtTime).toHaveBeenCalledWith(1280, 1);
        expect(start).toHaveBeenCalledWith(1);

        reproducirBeepEscaneo(false);
        expect(setValueAtTime).toHaveBeenCalledWith(340, 1);
      } finally {
        window.AudioContext = originalAudioCtx;
      }
    });
  });

  describe('comprobantes: texto, impresión, WhatsApp y portapapeles', () => {
    const ventaCompleta = {
      nroRegistro: 42,
      fechaRegistro: '2026-05-10T15:30:00',
      vendedor: 'ana',
      medioPago: 'Efectivo',
      items: [
        {
          nombre: 'Sabrosito Perro',
          presentacion: '1Kg',
          cantidad: 500 / 1500,
          precioUnitario: 1500,
          subtotal: 500,
        },
        {
          nombre: 'Piedritas',
          presentacion: '',
          cantidad: 2,
          precioUnitario: 1200,
          subtotal: 2400,
        },
      ],
      total: 2900,
      montoRecibido: 3000,
      vuelto: 100,
    };

    beforeEach(() => {
      vi.useRealTimers();
    });

    it('armarTextoTicket devuelve cadena vacía si no hay venta', () => {
      expect(armarTextoTicket(null)).toBe('');
      expect(armarTextoTicket(undefined)).toBe('');
    });

    it('armarTextoTicket arma el comprobante completo con decimales, vuelto y campos opcionales', () => {
      const texto = normEspacios(armarTextoTicket(ventaCompleta));
      expect(texto).toContain('TAKANA MASCOTA');
      expect(texto).toContain('Comprobante: #42');
      expect(texto).not.toContain('ana'); // el usuario para entrar no se muestra
      expect(texto).toContain('Pago: Efectivo');
      expect(texto).toContain('Sabrosito Perro (1Kg)');
      expect(texto).toContain('  0,333 x $ 1.500,00 = $ 500,00');
      expect(texto).toContain('Piedritas\n  2 x $ 1.200,00 = $ 2.400,00');
      expect(texto).toContain('TOTAL: $ 2.900,00');
      expect(texto).toContain('Recibido: $ 3.000,00');
      expect(texto).toContain('Vuelto: $ 100,00');
      expect(texto).toContain('¡Gracias por su compra!');
    });

    it('armarTextoTicket omite campos opcionales y vuelto cuando no corresponden', () => {
      const ventaMinima = {
        fechaRegistro: '2026-05-10T15:30:00',
        items: [],
        total: 1000,
        montoRecibido: 500,
        vuelto: -500,
      };
      const texto = normEspacios(armarTextoTicket(ventaMinima));
      expect(texto).not.toContain('Comprobante:');
      expect(texto).not.toContain('Te atendió:');
      expect(texto).not.toContain('Pago:');
      expect(texto).not.toContain('Recibido:');
      expect(texto).not.toContain('Vuelto:');
      expect(texto).toContain('TOTAL: $ 1.000,00');
    });

    it('armarTextoTicket incluye Recibido y Vuelto $ 0,00 cuando el cliente paga justo', () => {
      const texto = normEspacios(
        armarTextoTicket({ ...ventaCompleta, montoRecibido: 2900, vuelto: 0 })
      );
      expect(texto).toContain('Recibido: $ 2.900,00');
      expect(texto).toContain('Vuelto: $ 0,00');
    });

    it('imprimirTicket escapa HTML en ítems/vendedor, imprime tras 150ms y remueve el iframe', () => {
      vi.useFakeTimers();

      imprimirTicket(null);
      expect(document.querySelectorAll('iframe')).toHaveLength(0);

      const ventaXss = {
        ...ventaCompleta,
        vendedor: '<script>alert(1)</script>',
        items: [
          {
            nombre: 'Alimento <b>"Premium"</b> & más',
            presentacion: '1Kg',
            cantidad: 1,
            precioUnitario: 1000,
            subtotal: 1000,
          },
        ],
      };

      localStorage.setItem('TAKANA_COMPROBANTE', JSON.stringify({ vendedores: { [ventaXss.vendedor]: ventaXss.vendedor } }));
      imprimirTicket(ventaXss);
      localStorage.removeItem('TAKANA_COMPROBANTE');
      const iframe = document.querySelector('iframe');
      expect(iframe).not.toBeNull();

      const focusSpy = vi.spyOn(iframe.contentWindow, 'focus').mockImplementation(() => {});
      const printSpy = vi.spyOn(iframe.contentWindow, 'print').mockImplementation(() => {});

      const html = iframe.contentWindow.document.documentElement.outerHTML;
      expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
      expect(html).toContain('Alimento &lt;b&gt;"Premium"&lt;/b&gt; &amp; más');

      vi.advanceTimersByTime(150);
      expect(focusSpy).toHaveBeenCalledTimes(1);
      expect(printSpy).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(2000);
      expect(document.querySelectorAll('iframe')).toHaveLength(0);
    });

    it('imprimirTicket escapa HTML también en nroRegistro dentro de <title>', () => {
      vi.useFakeTimers();
      imprimirTicket({
        ...ventaCompleta,
        nroRegistro: '1</title><div id="inyectado">x</div>',
      });
      const iframe = document.querySelector('iframe');
      vi.spyOn(iframe.contentWindow, 'focus').mockImplementation(() => {});
      vi.spyOn(iframe.contentWindow, 'print').mockImplementation(() => {});
      const inyectado = iframe.contentWindow.document.getElementById('inyectado');
      vi.advanceTimersByTime(2500);
      expect(inyectado).toBeNull();
    });

    it('compartirWhatsApp abre wa.me con el texto codificado y no hace nada sin venta', () => {
      const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);

      compartirWhatsApp(null);
      expect(openSpy).not.toHaveBeenCalled();

      compartirWhatsApp(ventaCompleta);
      expect(openSpy).toHaveBeenCalledTimes(1);
      const [url, target, features] = openSpy.mock.calls[0];
      expect(url.startsWith('https://wa.me/?text=')).toBe(true);
      expect(decodeURIComponent(url.split('text=')[1])).toContain('TAKANA MASCOTA');
      expect(target).toBe('_blank');
      expect(features).toBe('noopener,noreferrer');
    });

    it('copiarTicket copia al portapapeles y maneja fallo o venta nula', async () => {
      expect(await copiarTicket(null)).toBe(false);

      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText },
        configurable: true,
      });

      expect(await copiarTicket(ventaCompleta)).toBe(true);
      expect(writeText).toHaveBeenCalledWith(armarTextoTicket(ventaCompleta));

      writeText.mockRejectedValueOnce(new Error('Sin permisos'));
      expect(await copiarTicket(ventaCompleta)).toBe(false);
    });
  });
});

describe('datos del comprobante editados en Ajustes', () => {
  it('usa el nombre, los datos y quién atendió; lo vacío no aparece', async () => {
    const { armarTextoTicket } = await import('./formato');
    const venta = { vendedor: 'leciloft', total: 100, items: [] };
    const datos = { nombre: 'Takana', direccion: 'Calle 1', telefono: '351', redes: '', mensaje: '¡Volvé pronto!', vendedores: { leciloft: 'Leo' } };
    const texto = armarTextoTicket(venta, datos);
    expect(texto.startsWith('Takana\nCalle 1\nTel: 351\nComprobante de venta')).toBe(true);
    expect(texto).toContain('Te atendió: Leo');
    expect(texto).toMatch(/¡Volvé pronto!$/);
    expect(texto).not.toContain('leciloft');
    const pelado = armarTextoTicket(venta, { ...datos, direccion: '', telefono: '', mensaje: '', vendedores: {} });
    expect(pelado).not.toMatch(/leciloft|atendió|Tel:|\n$/);
  });
});

describe('ticket con descuento, cliente y teléfono', () => {
  const venta = { nroRegistro: 9, fechaRegistro: '2026-12-22T12:00:00', cliente: 'Ana Pérez', subtotal: 1000, descuento: 100, total: 900, items: [] };

  it('muestra cliente, subtotal y descuento sólo cuando hay', async () => {
    const { armarTextoTicket } = await import('./formato');
    expect(armarTextoTicket(venta)).toMatch(/Cliente: Ana Pérez[\s\S]*Subtotal: [\s\S]*1\.000,00[\s\S]*Descuento: -[\s\S]*100,00[\s\S]*TOTAL: [\s\S]*900,00/);
    expect(armarTextoTicket({ ...venta, cliente: '', descuento: 0 })).not.toMatch(/Cliente|Descuento|Subtotal/);
  });

  it.each([
    ['1123456789', '5491123456789'], ['011 15-2345-6789', '5491123456789'], ['+54 9 11 2345-6789', '5491123456789'],
    ['0351 15 234 5678', '5493512345678'], ['02966 15 123456', '5492966123456'], ['54 351 234 5678', '5493512345678'],
    ['4555-1234', ''], ['', ''], [null, ''],
  ])('teléfono %s → %s', async (entrada, esperado) => {
    const { telefonoWhatsApp } = await import('./formato');
    expect(telefonoWhatsApp(entrada)).toBe(esperado);
  });
});
