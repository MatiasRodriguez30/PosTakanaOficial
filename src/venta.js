import { api } from './api';
import { refrescarCatalogo } from './catalogo';
import { formatearCantidad, redondearCentavos } from './formato';
import { encolarVenta, nuevoIdVenta } from './sinConexion';

export const TIMEOUT_COBRO_MS = 6000;

const calcularTotalEsperado = (items, cart) => {
  if (Number.isFinite(Number(cart?.total))) {
    return redondearCentavos(Number(cart.total));
  }
  const subtotal = redondearCentavos(
    items.reduce(
      (acc, item) => acc + redondearCentavos((item.selectedPtp?.precio ?? 0) * item.cantidad),
      0
    )
  );
  const desc = Number.isFinite(Number(cart?.descuentoPesos))
    ? redondearCentavos(Number(cart.descuentoPesos))
    : 0;
  return redondearCentavos(Math.max(0, subtotal - desc));
};

// Arma la venta, la envía con totalEsperado y, si no hay conexión o tarda más
// de 6 s, la encola con precios y hora usando el MISMO idCliente para que nunca
// se pierda ni se duplique al sincronizar.
export async function cobrar({ cart, codMedioPago, usuario, timeoutMs = TIMEOUT_COBRO_MS }) {
  if (!codMedioPago) {
    throw new Error('Seleccioná un medio de pago.');
  }

  const items = cart?.cartItems || cart?.items || [];
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('El ticket está vacío.');
  }

  // Un único idCliente compartido entre el intento online y la cola sin conexión
  const idCliente = nuevoIdVenta();
  const fechaRegistro = new Date().toISOString();
  const codCliente = cart?.cliente?.codCliente ?? cart?.codCliente ?? null;
  const descuento =
    Number.isFinite(Number(cart?.descuentoPesos)) && Number(cart.descuentoPesos) > 0
      ? redondearCentavos(Number(cart.descuentoPesos))
      : 0;
  const totalEsperado = calcularTotalEsperado(items, cart);

  const payloadOnline = {
    idCliente,
    codMedioPago,
    detalles: items.map((item) => ({
      idProductoTipoPresentacion: item.selectedPtp.id,
      cantidadRegistroPedido: item.cantidad,
    })),
    totalEsperado,
  };
  if (codCliente != null) payloadOnline.codCliente = codCliente;
  if (descuento > 0) payloadOnline.descuento = descuento;

  const ventaParaCola = {
    idCliente,
    fechaRegistro,
    codMedioPago,
    detalles: items.map((item) => ({
      idProductoTipoPresentacion: item.selectedPtp.id,
      cantidadRegistroPedido: item.cantidad,
      precioUnitario: item.selectedPtp.precio,
    })),
    total: totalEsperado,
    usuario,
    resumen: items.map((item) => `${formatearCantidad(item.cantidad)} x ${item.nombre}`).join(', '),
  };
  if (codCliente != null) ventaParaCola.codCliente = codCliente;
  if (descuento > 0) ventaParaCola.descuento = descuento;

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    encolarVenta(ventaParaCola);
    return { venta: ventaParaCola, enCola: true };
  }

  try {
    const resp = await api.post('/api/registros', payloadOnline, timeoutMs);
    return {
      venta: resp && typeof resp === 'object' ? { idCliente, ...resp } : resp,
      enCola: false,
    };
  } catch (error) {
    if (error?.sinConexion) {
      encolarVenta(ventaParaCola);
      return { venta: ventaParaCola, enCola: true };
    }
    if (error?.status === 409) {
      try {
        await refrescarCatalogo();
      } catch {
        // No ocultar el 409 original si el refresco también falla
      }
    }
    throw error;
  }
}
