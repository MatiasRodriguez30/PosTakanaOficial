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

// Una pausa así de larga separa lo que se tecleó antes de una lectura nueva.
const PAUSA_MS = 600;
// Ritmo típico (mediana) de un lector. Una persona, por rápida que sea, tarda más entre teclas.
const RITMO_LECTOR_MS = 50;

/** ¿Es un EAN-8, UPC-A, EAN-13 o ITF-14 con el dígito verificador correcto? */
export function esCodigoDeBarras(codigo) {
  if (!/^(\d{8}|\d{12,14})$/.test(codigo)) return false;
  const digitos = [...codigo].reverse().map(Number);
  const suma = digitos.slice(1).reduce((s, d, i) => s + d * (i % 2 ? 1 : 3), 0);
  return (10 - (suma % 10)) % 10 === digitos[0];
}

/**
 * ¿Lo tecleó un lector? `pausas` son los ms antes de cada tecla, sin la primera.
 * Se mira la mediana y no cada pausa: muchos lectores (y las PC ocupadas) se
 * traban un instante en el medio, y cortar ahí dejaba sólo el final del código.
 */
export function esLectura(codigo, pausas, minLargo = 3) {
  if (codigo.length < minLargo) return false;
  if (esCodigoDeBarras(codigo)) return true; // completo y válido: no importa la velocidad
  const orden = [...pausas].sort((a, b) => a - b);
  return orden[Math.floor(orden.length / 2)] < RITMO_LECTOR_MS;
}

// Detecta un lector de códigos USB/Bluetooth que emula teclado: teclas seguidas
// terminadas en Enter. Funciona aunque el foco no esté en un input y no le roba
// teclas a quien escribe a mano.
export function useLector(onCodigo, { activo = true, minLargo = 3 } = {}) {
  const callbackRef = useRef(onCodigo);
  callbackRef.current = onCodigo;

  useEffect(() => {
    if (!activo) return undefined;

    let buffer = '';
    let pausas = [];
    let ultimoTiempo = 0;

    const limpiar = () => {
      buffer = '';
      pausas = [];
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

      // La hora en que se apretó la tecla, no en que llegó acá: si la pantalla está
      // ocupada dibujando, las teclas esperan en fila y parecería que hubo una pausa.
      const pausa = e.timeStamp - ultimoTiempo;

      if (e.key === 'Enter') {
        const codigo = buffer;
        const lectura = pausa < PAUSA_MS && esLectura(codigo, pausas, minLargo);
        limpiar();
        if (lectura) {
          e.preventDefault();
          e.stopPropagation();
          callbackRef.current?.(codigo);
        }
        return;
      }

      if (e.key.length === 1) {
        if (buffer && pausa >= PAUSA_MS) limpiar();
        if (buffer) pausas.push(pausa);
        buffer += e.key;
        ultimoTiempo = e.timeStamp;
        return;
      }

      // Otra tecla de navegación o edición corta la ráfaga
      limpiar();
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [activo, minLargo]);
}
