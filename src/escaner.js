import { useEffect, useRef } from 'react';

// Escaneo unificado: en Android nativo usa ML Kit y en web abre el modal de cámara.
// Tanto @capacitor-mlkit/barcode-scanning como html5-qrcode se cargan con import()
// dinámico para que queden fuera del paquete inicial.

let escaneoEnCurso = null;

const abrirModalWeb = async () => {
  const [{ createElement }, { createRoot }, { default: BarcodeScannerModal }] = await Promise.all([
    import('react'),
    import('react-dom/client'),
    import('./components/BarcodeScannerModal'),
  ]);

  return new Promise((resolve) => {
    const contenedor = document.createElement('div');
    document.body.appendChild(contenedor);
    const root = createRoot(contenedor);
    let resuelto = false;

    const cerrar = (codigo) => {
      if (resuelto) return;
      resuelto = true;
      try {
        root.unmount();
      } catch {
        // ignorar si ya fue desmontado
      }
      contenedor.remove();
      resolve(codigo);
    };

    root.render(
      createElement(BarcodeScannerModal, {
        onScan: (codigo) => cerrar(codigo || null),
        onClose: () => cerrar(null),
      })
    );
  });
};

const escanearNativo = async () => {
  const { BarcodeScanner, BarcodeFormat } = await import('@capacitor-mlkit/barcode-scanning');
  const formatos = [
    BarcodeFormat.Ean13,
    BarcodeFormat.Ean8,
    BarcodeFormat.UpcA,
    BarcodeFormat.UpcE,
    BarcodeFormat.Code128,
    BarcodeFormat.Code39,
    BarcodeFormat.Code93,
    BarcodeFormat.Itf,
    BarcodeFormat.Codabar,
    BarcodeFormat.QrCode,
  ];
  const { barcodes } = await BarcodeScanner.scan({ formats: formatos });
  return barcodes && barcodes.length > 0 ? barcodes[0].rawValue || null : null;
};

export const escanear = () => {
  if (escaneoEnCurso) return escaneoEnCurso;

  escaneoEnCurso = (async () => {
    const { Capacitor } = await import('@capacitor/core');
    if (Capacitor?.isNativePlatform?.()) {
      return escanearNativo();
    }
    return abrirModalWeb();
  })().finally(() => {
    escaneoEnCurso = null;
  });

  return escaneoEnCurso;
};

const TECLAS_MODIFICADORAS = new Set(['Shift', 'CapsLock', 'Alt', 'Control', 'Meta', 'AltGraph']);

// Detecta un lector de códigos USB/Bluetooth que emula teclado:
// ráfaga de caracteres separados por menos de 40 ms terminada en Enter.
// Funciona aunque el foco no esté en un input y no le roba teclas a quien escribe a mano.
export function useLector(onCodigo, { activo = true, maxIntervaloMs = 40, minLargo = 3 } = {}) {
  const callbackRef = useRef(onCodigo);
  callbackRef.current = onCodigo;

  useEffect(() => {
    if (!activo) return undefined;

    let buffer = '';
    let ultimoTiempo = 0;

    const limpiar = () => {
      buffer = '';
      ultimoTiempo = 0;
    };

    const handleKeyDown = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) {
        limpiar();
        return;
      }

      if (TECLAS_MODIFICADORAS.has(e.key)) return;

      // El campo enfocado se encarga solo de lo que mande el lector (celdas de la planilla).
      if (e.target?.closest?.('[data-lector-propio]')) {
        limpiar();
        return;
      }

      const ahora = Date.now();

      if (e.key === 'Enter') {
        const esRafaga = buffer.length >= minLargo && ahora - ultimoTiempo < maxIntervaloMs;
        const codigo = buffer;
        limpiar();
        if (esRafaga) {
          e.preventDefault();
          e.stopPropagation();
          callbackRef.current?.(codigo);
        }
        return;
      }

      if (e.key.length === 1) {
        if (buffer.length > 0 && ahora - ultimoTiempo >= maxIntervaloMs) {
          // Demasiado lento para ser lector: reinicia el buffer sin bloquear el tipeo manual
          buffer = e.key;
        } else {
          buffer += e.key;
        }
        ultimoTiempo = ahora;
        return;
      }

      // Otra tecla de navegación o edición corta la ráfaga
      limpiar();
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [activo, maxIntervaloMs, minLargo]);
}
