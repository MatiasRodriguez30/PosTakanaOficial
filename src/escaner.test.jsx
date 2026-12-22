import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, renderHook, fireEvent } from '@testing-library/react';
import { escanear, useLector } from './escaner';

const mockIsNative = vi.fn(() => false);
const mockNativeScan = vi.fn();

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => mockIsNative(),
  },
}));

vi.mock('@capacitor-mlkit/barcode-scanning', () => ({
  BarcodeScanner: {
    scan: (...args) => mockNativeScan(...args),
  },
  BarcodeFormat: {
    Ean13: 'EAN_13',
    Ean8: 'EAN_8',
    UpcA: 'UPC_A',
    UpcE: 'UPC_E',
    Code128: 'CODE_128',
    Code39: 'CODE_39',
    Code93: 'CODE_93',
    Itf: 'ITF',
    Codabar: 'CODABAR',
    QrCode: 'QR_CODE',
  },
}));

vi.mock('./components/BarcodeScannerModal', () => ({
  default: ({ onScan, onClose }) => (
    <div data-testid="modal-escaner-mock">
      <button type="button" onClick={() => onScan('7791234567890')}>
        Simular lectura
      </button>
      <button type="button" onClick={onClose}>
        Cerrar
      </button>
    </div>
  ),
}));

describe('escaner.js', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsNative.mockReturnValue(false);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('escanear()', () => {
    it('en Android nativo usa ML Kit por import dinámico y devuelve el código leído', async () => {
      mockIsNative.mockReturnValue(true);
      mockNativeScan.mockResolvedValueOnce({ barcodes: [{ rawValue: '7790001112223' }] });

      const codigo = await escanear();
      expect(codigo).toBe('7790001112223');
      expect(mockNativeScan).toHaveBeenCalledTimes(1);
    });

    it('en web abre el modal de cámara, resuelve el código leído y desmonta el modal', async () => {
      mockIsNative.mockReturnValue(false);

      const promesa = escanear();
      // Esperar montaje dinámico del modal
      await vi.waitFor(() => {
        expect(document.querySelector('[data-testid="modal-escaner-mock"]')).not.toBeNull();
      });

      fireEvent.click(document.querySelector('button'));
      const codigo = await promesa;

      expect(codigo).toBe('7791234567890');
      expect(document.querySelector('[data-testid="modal-escaner-mock"]')).toBeNull();
    });

    it('devuelve null si se cierra el modal web sin escanear', async () => {
      const promesa = escanear();
      await vi.waitFor(() => {
        expect(document.querySelector('[data-testid="modal-escaner-mock"]')).not.toBeNull();
      });

      const botones = document.querySelectorAll('[data-testid="modal-escaner-mock"] button');
      fireEvent.click(botones[1]);

      expect(await promesa).toBeNull();
      expect(document.querySelector('[data-testid="modal-escaner-mock"]')).toBeNull();
    });
  });

  describe('useLector(onCodigo)', () => {
    let ahora = 0;
    const tecla = (key, pausa = 10, target = document.body) => {
      ahora += pausa;
      const ev = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      Object.defineProperty(ev, 'timeStamp', { value: ahora });
      target.dispatchEvent(ev);
      return ev;
    };
    // pausas: un número para todas, o una lista (la que falta es 10 ms)
    const teclear = (texto, pausas, target) => {
      ahora += 5000;
      [...texto].forEach((ch, i) => tecla(ch, Array.isArray(pausas) ? pausas[i] ?? 10 : pausas, target));
      return tecla('Enter', 10, target);
    };
    const montar = (opciones) => {
      const onCodigo = vi.fn();
      renderHook(() => useLector(onCodigo, opciones));
      return onCodigo;
    };

    it('lee una ráfaga terminada en Enter aunque el foco no esté en un input', () => {
      const onCodigo = montar();
      expect(teclear('7791234567890', 10).defaultPrevented).toBe(true);
      expect(onCodigo.mock.calls).toEqual([['7791234567890']]);
    });

    // Caso real: el lector del negocio se trababa en el medio y quedaba "041177" o "41177".
    it('una pausa en el medio no corta el código', () => {
      const onCodigo = montar();
      teclear('7792216041177', [0, 8, 8, 8, 8, 8, 8, 120]);
      teclear('7792216041177', [0, 30, 45, 8, 90, 8, 60, 8, 200, 8, 8, 45, 8]);
      teclear('ABC-041177', [0, 8, 8, 150]); // tampoco si no es un EAN
      expect(onCodigo.mock.calls).toEqual([['7792216041177'], ['7792216041177'], ['ABC-041177']]);
    });

    it('un lector lento se reconoce por el dígito verificador', () => {
      const onCodigo = montar();
      teclear('7792216041177', 110);
      teclear('77980274', 110);
      expect(onCodigo.mock.calls).toEqual([['7792216041177'], ['77980274']]);
      teclear('7792216041178', 110); // no es válido: queda como escrito a mano
      expect(onCodigo).toHaveBeenCalledTimes(2);
    });

    it('dos lecturas seguidas no se mezclan, y lo tecleado antes tampoco', () => {
      const onCodigo = montar();
      teclear('7792216041177', 20);
      for (const ch of '2000000000671') tecla(ch, 20);
      tecla('Enter');
      ahora += 700; tecla('1', 0); ahora += 700; tecla('2', 0);
      teclear('77980274', 20);
      expect(onCodigo.mock.calls).toEqual([['7792216041177'], ['2000000000671'], ['77980274']]);
    });

    it('tolera teclas Shift en medio de una ráfaga (códigos alfanuméricos)', () => {
      const onCodigo = montar();
      for (const k of ['Shift', 'A', 'B', '1', '2', 'Enter']) tecla(k);
      expect(onCodigo).toHaveBeenCalledWith('AB12');
    });

    it('no dispara ni roba teclas cuando una persona escribe a mano', () => {
      const onCodigo = vi.fn();
      function CampoConLector() {
        useLector(onCodigo);
        return <input aria-label="Buscador" />;
      }
      const input = render(<CampoConLector />).getByLabelText('Buscador');
      input.focus();
      expect(teclear('dogui', 80, input).defaultPrevented).toBe(false);
      expect(teclear('voraz 15', [0, 70, 35, 90, 60, 110, 40, 65], input).defaultPrevented).toBe(false);
      expect(teclear('15000', 75, input).defaultPrevented).toBe(false);
      expect(onCodigo).not.toHaveBeenCalled();
    });

    it('no escucha cuando activo es false', () => {
      const onCodigo = montar({ activo: false });
      teclear('779123456', 10);
      expect(onCodigo).not.toHaveBeenCalled();
    });
  });
});
