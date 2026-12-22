// Funcionamiento sin conexión: catálogo guardado en el equipo y cola de ventas
// cobradas sin internet, que se envían solas cuando vuelve la conexión.
//
// Todo vive en localStorage del equipo (en la app Android, el del WebView, que
// persiste aunque se cierre la app). Cada venta lleva un idCliente único: si
// se envía dos veces, el servidor devuelve la misma venta y no la duplica.
import { api } from './api';

const CLAVE_VENTAS = 'TAKANA_VENTAS_PENDIENTES';
const CLAVE_CATALOGO = 'TAKANA_CATALOGO';
export const EVENTO_VENTAS = 'takana-ventas-pendientes';

// ─── Catálogo ────────────────────────────────────────────────────────────────

export const guardarCatalogo = (datos) => {
  try {
    localStorage.setItem(CLAVE_CATALOGO, JSON.stringify({ ...datos, guardadoEn: new Date().toISOString() }));
  } catch (e) {
    console.error('No se pudo guardar el catálogo en el equipo', e);
  }
};

export const leerCatalogo = () => {
  try {
    return JSON.parse(localStorage.getItem(CLAVE_CATALOGO)) || null;
  } catch {
    return null;
  }
};

// ─── Ventas pendientes ───────────────────────────────────────────────────────

export const leerVentasPendientes = () => {
  try {
    return JSON.parse(localStorage.getItem(CLAVE_VENTAS)) || [];
  } catch {
    return [];
  }
};

const escribirVentas = (ventas) => {
  const serializado = JSON.stringify(ventas);
  try {
    localStorage.setItem(CLAVE_VENTAS, serializado);
  } catch {
    // Antes de rendirse, libera espacio borrando el catálogo cacheado (se vuelve a bajar)
    try {
      localStorage.removeItem(CLAVE_CATALOGO);
      localStorage.setItem(CLAVE_VENTAS, serializado);
    } catch (e2) {
      console.error('No se pudieron guardar las ventas pendientes en el equipo', e2);
      throw new Error(
        'No hay espacio en el equipo para guardar la venta sin conexión. Liberá espacio e intentá de nuevo.'
      );
    }
  }
  window.dispatchEvent(new Event(EVENTO_VENTAS));
};

const guardarVentas = (ventas) => {
  escribirVentas(ventas);
};

export const nuevoIdVenta = () =>
  (window.crypto?.randomUUID
    ? window.crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`);

export const encolarVenta = (venta) => {
  const pendientes = leerVentasPendientes();
  if (venta?.idCliente && pendientes.some((v) => v.idCliente === venta.idCliente)) {
    return;
  }
  const siguientes = [...pendientes, venta];
  guardarVentas(siguientes);

  // Releer y confirmar que la venta realmente quedó persistida en el equipo
  const estaGuardada = () => {
    const confirmadas = leerVentasPendientes();
    return venta?.idCliente
      ? confirmadas.some((v) => v.idCliente === venta.idCliente)
      : confirmadas.length > pendientes.length;
  };

  if (!estaGuardada()) {
    // Último intento liberando el catálogo guardado
    try {
      localStorage.removeItem(CLAVE_CATALOGO);
    } catch {
      // ignorar
    }
    guardarVentas(siguientes);
    if (!estaGuardada()) {
      throw new Error(
        'No se pudo confirmar que la venta quedara guardada en el equipo. Liberá espacio e intentá de nuevo.'
      );
    }
  }
};

export const descartarVenta = (idCliente) =>
  guardarVentas(leerVentasPendientes().filter(v => v.idCliente !== idCliente));

const cuerpoDeVenta = (venta) => {
  const cuerpo = {
    idCliente: venta.idCliente,
    fechaRegistro: venta.fechaRegistro,
    codMedioPago: venta.codMedioPago,
    detalles: venta.detalles,
  };
  if (venta.codCliente != null) cuerpo.codCliente = venta.codCliente;
  if (venta.descuento != null && Number(venta.descuento) > 0) {
    cuerpo.descuento = Number(venta.descuento);
  }
  return cuerpo;
};

let sincronizando = false;

// Envía las ventas pendientes de este usuario, de a una y en orden. Si no hay
// conexión o la sesión venció, corta y se reintenta más tarde. Si el servidor
// rechaza una venta (p. ej. un producto que ya no existe), la deja marcada con
// el error para que la persona decida, y sigue con las demás.
// Por defecto saltea ventas ya marcadas con error para no spammear en reintentos
// automáticos; pasar { reintentarConError: true } para forzar su reenvío.
export const sincronizarVentas = async (username, { reintentarConError = false } = {}) => {
  if (sincronizando || !username) return;
  sincronizando = true;
  try {
    const idsAProcesar = leerVentasPendientes()
      .filter((v) => v.usuario === username && (reintentarConError || !v.error))
      .map((v) => v.idCliente);

    for (const idCliente of idsAProcesar) {
      // Releer la cola actual por si la venta fue descartada mientras otra estaba en vuelo
      const venta = leerVentasPendientes().find((v) => v.idCliente === idCliente);
      if (!venta || venta.usuario !== username) continue;
      if (!reintentarConError && venta.error) continue;
      try {
        await api.post('/api/registros', cuerpoDeVenta(venta));
        guardarVentas(leerVentasPendientes().filter((v) => v.idCliente !== venta.idCliente));
      } catch (e) {
        if (e.sinConexion || e.status === 401) break;
        guardarVentas(
          leerVentasPendientes().map((v) =>
            v.idCliente === venta.idCliente ? { ...v, error: e.message } : v
          )
        );
      }
    }
  } finally {
    sincronizando = false;
  }
};
