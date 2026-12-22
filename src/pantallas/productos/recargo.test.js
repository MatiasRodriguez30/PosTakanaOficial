import { describe, it, expect, beforeEach } from 'vitest';
import {
  PASOS_REDONDEO,
  PASOS_REDONDEO_AUMENTO,
  PASO_REDONDEO_DEFECTO,
  formatearNumeroEditable,
  formatearPesosLimpio,
  formatearPorcentaje,
  formatearRecargoEditable,
  guardarPasoRedondeo,
  leerPasoRedondeo,
  parsearRecargoEntrada,
  precioConRecargo,
  recargoDe,
} from './recargo';

describe('pantallas/productos/recargo', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('calcula precioConRecargo con redondeo mitad hacia arriba y sin errores de punto flotante binario', () => {
    // Casos trampa en float binario: 100 * 1.15 = 114.99999999999999 en IEEE 754
    expect(precioConRecargo(100, 15, 10)).toBe(120);
    expect(precioConRecargo(100, 25, 50)).toBe(150);
    expect(precioConRecargo(1.005, 0, 0)).toBe(1.01);
    expect(precioConRecargo(2.675, 0, 0)).toBe(2.68);
    expect(precioConRecargo(19.99, 10, 0)).toBe(21.99);

    // Ejemplo del encargo: 25405 + 25% = 31756.25 -> a $50 = 31750
    expect(precioConRecargo(25405, 25, 0)).toBe(31756.25);
    expect(precioConRecargo(25405, 25, 50)).toBe(31750);
    expect(precioConRecargo(25405, 25, 100)).toBe(31800);
    expect(precioConRecargo(25405, 25, 500)).toBe(32000);
    expect(precioConRecargo(25405, 25, 1000)).toBe(32000);

    // Mitades exactas para cada paso
    expect(precioConRecargo(100, 5, 10)).toBe(110); // 105 -> 110
    expect(precioConRecargo(100, 75, 50)).toBe(200); // 175 -> 200
    expect(precioConRecargo(100, 50, 100)).toBe(200); // 150 -> 200
    expect(precioConRecargo(1000, 25, 500)).toBe(1500); // 1250 -> 1500
    expect(precioConRecargo(1000, 50, 1000)).toBe(2000); // 1500 -> 2000

    // Decimales en porcentaje
    expect(precioConRecargo(1000, 30.5, 0)).toBe(1305);
    expect(precioConRecargo(1000, 30.5, 10)).toBe(1310);
  });

  it('nunca devuelve 0 cuando el costo es positivo (ni con recargo negativo fuerte) y devuelve 0 si el costo es <= 0', () => {
    expect(precioConRecargo(0, 30, 50)).toBe(0);
    expect(precioConRecargo(-100, 30, 50)).toBe(0);
    expect(precioConRecargo(1000, -10, 50)).toBe(900);
    expect(precioConRecargo(1000, -99, 50)).toBe(50); // 10 redondeado a 50 nunca da 0
    expect(precioConRecargo(1000, -100, 50)).toBe(50);
    expect(precioConRecargo(1000, -150, 100)).toBe(100);
    expect(precioConRecargo(1000, -100, 0)).toBe(0.01);
    expect(precioConRecargo(0.001, 0, 0)).toBe(0.01);
  });

  it('calcula recargoDe sobre el costo sin ruido binario y maneja bordes', () => {
    expect(recargoDe(31750, 24400)).toBe(30.12);
    expect(recargoDe(2500, 2000)).toBe(25);
    expect(recargoDe(1140, 1000)).toBe(14);
    expect(recargoDe(129, 100)).toBe(29);
    expect(recargoDe(1305, 1000)).toBe(30.5);
    expect(recargoDe(1000, 1000)).toBe(0);
    expect(recargoDe(850, 1000)).toBe(-15);

    expect(recargoDe(1000, 0)).toBeNull();
    expect(recargoDe(1000, -50)).toBeNull();
    expect(recargoDe(0, 1000)).toBeNull();
    expect(recargoDe(null, 1000)).toBeNull();
    expect(recargoDe(1000, null)).toBeNull();
  });

  it('parsea entradas de recargo con %, coma, signo negativo y rechaza basura', () => {
    expect(parsearRecargoEntrada('30')).toBe(30);
    expect(parsearRecargoEntrada('30%')).toBe(30);
    expect(parsearRecargoEntrada(' 30,5 % ')).toBe(30.5);
    expect(parsearRecargoEntrada('-15')).toBe(-15);
    expect(parsearRecargoEntrada('-12,5%')).toBe(-12.5);
    expect(parsearRecargoEntrada('')).toBeNull();
    expect(parsearRecargoEntrada('   ')).toBeNull();
    expect(parsearRecargoEntrada('abc')).toBeNaN();
    expect(parsearRecargoEntrada('30abc')).toBeNaN();
    expect(parsearRecargoEntrada('%')).toBeNaN();
  });

  it('persiste el paso de redondeo con $50 por defecto y separa los pasos aceptados por el back en aumento', () => {
    expect(leerPasoRedondeo()).toBe(PASO_REDONDEO_DEFECTO);
    expect(leerPasoRedondeo()).toBe(50);

    guardarPasoRedondeo(100);
    expect(leerPasoRedondeo()).toBe(100);

    guardarPasoRedondeo(500);
    expect(leerPasoRedondeo()).toBe(500);

    // Valor inválido no pisa lo guardado
    guardarPasoRedondeo(25);
    expect(leerPasoRedondeo()).toBe(500);

    expect(PASOS_REDONDEO.map((p) => p.valor)).toEqual([0, 10, 50, 100, 500, 1000]);
    expect(PASOS_REDONDEO_AUMENTO.map((p) => p.valor)).toEqual([0, 10, 50, 100]);
  });

  it('formatea montos limpios y porcentajes en formato argentino', () => {
    expect(formatearPesosLimpio(7350).replace(/\s/g, ' ')).toBe('$ 7.350');
    expect(formatearPesosLimpio(31756.25).replace(/\s/g, ' ')).toBe('$ 31.756,25');
    expect(formatearPorcentaje(30.12)).toBe('30,1');
    expect(formatearPorcentaje(30)).toBe('30');
    expect(formatearPorcentaje(-15.5)).toBe('-15,5');
    expect(formatearNumeroEditable(31756.25)).toBe('31756,25');
    expect(formatearRecargoEditable(30.12)).toBe('30,1');
  });
});
