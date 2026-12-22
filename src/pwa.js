// Registro del Service Worker para PWA.
// - No se registra dentro de Capacitor (app Android nativa).
// - Ante una versión nueva avisa mediante un evento sin recargar la página
//   automáticamente (para no interrumpir una venta en curso).

export const EVENTO_ACTUALIZACION_SW = 'takana-sw-actualizacion';

export const esEntornoCapacitor = async () => {
  if (typeof window === 'undefined') return false;
  if (window.Capacitor?.isNativePlatform?.()) return true;
  try {
    const { Capacitor } = await import('@capacitor/core');
    return Boolean(Capacitor?.isNativePlatform?.());
  } catch {
    return false;
  }
};

export const aplicarActualizacionSW = (registro) => {
  if (registro?.waiting) {
    registro.waiting.postMessage({ type: 'SKIP_WAITING' });
    return true;
  }
  return false;
};

export async function registrarSW({ onActualizacion } = {}) {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return null;
  if (!('serviceWorker' in navigator)) return null;
  if (await esEntornoCapacitor()) return null;

  try {
    const registro = await navigator.serviceWorker.register('/sw.js');

    const avisarVersionNueva = () => {
      const detalle = {
        registro,
        aplicar: () => aplicarActualizacionSW(registro),
      };
      window.dispatchEvent(new CustomEvent(EVENTO_ACTUALIZACION_SW, { detail: detalle }));
      onActualizacion?.(detalle);
    };

    // Al tomar el control la versión nueva, se recarga una sola vez para usarla.
    if (navigator.serviceWorker.controller) {
      navigator.serviceWorker.addEventListener?.('controllerchange', () => window.location.reload(), { once: true });
    }

    if (registro.waiting && navigator.serviceWorker.controller) {
      avisarVersionNueva();
    }

    registro.addEventListener('updatefound', () => {
      const nuevo = registro.installing;
      if (!nuevo) return;
      nuevo.addEventListener('statechange', () => {
        if (nuevo.state === 'installed' && navigator.serviceWorker.controller) {
          avisarVersionNueva();
        }
      });
    });

    return registro;
  } catch (e) {
    console.error('No se pudo registrar el service worker', e);
    return null;
  }
}
