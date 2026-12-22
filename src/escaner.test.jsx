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
    const dispararSecuencia = (texto, intervaloMs, target = document.body) => {
      for (const ch of texto) {
        fireEvent.keyDown(target, { key: ch });
        vi.advanceTimersByTime(intervaloMs);
      }
      fireEvent.keyDown(target, { key: 'Enter' });
    };

    it('detecta una ráfaga rápida (< 40 ms) terminada en Enter aunque el foco no esté en un input', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-05-10T10:00:00Z'));

      const onCodigo = vi.fn();
      renderHook(() => useLector(onCodigo));

      dispararSecuencia('7791234567890', 10, document.body);
      expect(onCodigo).toHaveBeenCalledTimes(1);
      expect(onCodigo).toHaveBeenCalledWith('7791234567890');
    });

    it('tolera teclas Shift en medio de una ráfaga de lector (códigos alfanuméricos)', () => {
      vi.useFakeTimers();
      const onCodigo = vi.fn();
      renderHook(() => useLector(onCodigo));

      fireEvent.keyDown(document.body, { key: 'Shift' });
      vi.advanceTimersByTime(5);
      fireEvent.keyDown(document.body, { key: 'A' });
      vi.advanceTimersByTime(10);
      fireEvent.keyDown(document.body, { key: 'B' });
      vi.advanceTimersByTime(10);
      fireEvent.keyDown(document.body, { key: '1' });
      vi.advanceTimersByTime(10);
      fireEvent.keyDown(document.body, { key: '2' });
      vi.advanceTimersByTime(10);
      fireEvent.keyDown(document.body, { key: 'Enter' });

      expect(onCodigo).toHaveBeenCalledWith('AB12');
    });

    it('no dispara ni roba teclas cuando una persona escribe a mano (>= 40 ms entre teclas)', () => {
      vi.useFakeTimers();
      const onCodigo = vi.fn();

      function CampoConLector() {
        useLector(onCodigo);
        return <input aria-label="Buscador" />;
      }

      const { getByLabelText } = render(<CampoConLector />);
      const input = getByLabelText('Buscador');
      input.focus();

      let canceladoAlguno = false;
      for (const ch of 'dogui') {
        const ev = new KeyboardEvent('keydown', { key: ch, bubbles: true, cancelable: true });
        input.dispatchEvent(ev);
        if (ev.defaultPrevented) canceladoAlguno = true;
        vi.advanceTimersByTime(80);
      }
      const enterEv = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
      input.dispatchEvent(enterEv);

      expect(canceladoAlguno).toBe(false);
      expect(enterEv.defaultPrevented).toBe(false);
      expect(onCodigo).not.toHaveBeenCalled();
    });

    it('no escucha cuando activo es false', () => {
      vi.useFakeTimers();
      const onCodigo = vi.fn();
      renderHook(() => useLector(onCodigo, { activo: false }));

      dispararSecuencia('779123456', 10);
      expect(onCodigo).not.toHaveBeenCalled();
    });
  });
});
