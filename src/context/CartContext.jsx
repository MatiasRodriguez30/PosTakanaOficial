import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { redondearCentavos } from '../formato';
import { suscribirActualizacionCatalogo } from '../catalogo';

const CLAVE_TICKET_ACTUAL = 'TAKANA_TICKET_ACTUAL';
const CLAVE_EN_ESPERA = 'TAKANA_VENTAS_EN_ESPERA';

export const CartContext = createContext();

const generarIdEspera = () =>
  window.crypto?.randomUUID
    ? window.crypto.randomUUID()
    : `esp-${Date.now()}-${Math.random().toString(36).slice(2)}`;

const leerStorage = (clave, defecto) => {
  try {
    const raw = localStorage.getItem(clave);
    if (!raw) return defecto;
    const parsed = JSON.parse(raw);
    return parsed ?? defecto;
  } catch {
    return defecto;
  }
};

const guardarStorage = (clave, valor) => {
  try {
    localStorage.setItem(clave, JSON.stringify(valor));
  } catch (e) {
    console.error(`No se pudo guardar ${clave} en el equipo`, e);
  }
};

const calcularTotales = (items, descuento) => {
  // Cada renglón se redondea a centavos y después se suma (igual que el servidor)
  const subtotal = redondearCentavos(
    items.reduce(
      (acc, item) => acc + redondearCentavos((item.selectedPtp?.precio ?? 0) * item.cantidad),
      0
    )
  );

  let descuentoPesos = 0;
  const valor = Number(descuento?.valor);
  if (descuento && Number.isFinite(valor) && valor > 0 && subtotal > 0) {
    if (descuento.tipo === 'porcentaje') {
      const pct = Math.min(100, valor);
      descuentoPesos = redondearCentavos((subtotal * pct) / 100);
    } else if (descuento.tipo === 'monto') {
      descuentoPesos = redondearCentavos(Math.min(subtotal, valor));
    }
  }

  const total = redondearCentavos(Math.max(0, subtotal - descuentoPesos));
  return { subtotal, descuentoPesos, total };
};

const cargarTicketInicial = () => {
  const guardado = leerStorage(CLAVE_TICKET_ACTUAL, null);
  if (!guardado || typeof guardado !== 'object') {
    return { cartItems: [], cliente: null, descuento: null };
  }
  return {
    cartItems: Array.isArray(guardado.cartItems) ? guardado.cartItems : [],
    cliente: guardado.cliente ?? null,
    descuento: guardado.descuento ?? null,
  };
};

export const CartProvider = ({ children }) => {
  const inicial = useMemo(cargarTicketInicial, []);

  const [cartItems, setCartItems] = useState(inicial.cartItems);
  const [cliente, setCliente] = useState(inicial.cliente);
  const [descuento, setDescuento] = useState(inicial.descuento);
  const [enEspera, setEnEspera] = useState(() => {
    const lista = leerStorage(CLAVE_EN_ESPERA, []);
    return Array.isArray(lista) ? lista : [];
  });
  const [cambiosDePrecio, setCambiosDePrecio] = useState([]);

  const cartItemsRef = useRef(cartItems);
  cartItemsRef.current = cartItems;

  const { subtotal, descuentoPesos, total } = useMemo(
    () => calcularTotales(cartItems, descuento),
    [cartItems, descuento]
  );

  // Persistencia del ticket activo: si se cierra la app a mitad de una venta, sigue ahí
  useEffect(() => {
    guardarStorage(CLAVE_TICKET_ACTUAL, { cartItems, cliente, descuento });
  }, [cartItems, cliente, descuento]);

  // Persistencia de ventas en espera
  useEffect(() => {
    guardarStorage(CLAVE_EN_ESPERA, enEspera);
  }, [enEspera]);

  // La clave única de cada ítem es "productoId-ptpId"
  const getItemKey = (product) =>
    `${product.id}-${product.selectedPtp?.id ?? 'noptp'}`;

  const addToCart = useCallback((product, cantidad = 1) => {
    const cant = Number(cantidad);
    if (!Number.isFinite(cant) || cant <= 0) return;
    const key = getItemKey(product);
    setCartItems((prev) => {
      const existing = prev.find((item) => item._key === key);
      if (existing) {
        return prev.map((item) =>
          item._key === key
            ? { ...item, cantidad: item.cantidad + cant }
            : item
        );
      }
      return [...prev, { ...product, _key: key, cantidad: cant }];
    });
  }, []);

  const removeFromCart = useCallback((key) => {
    setCartItems((prev) => prev.filter((item) => item._key !== key));
  }, []);

  const updateQuantity = useCallback((key, newQuantity) => {
    if (!Number.isFinite(newQuantity) || newQuantity <= 0) return;
    setCartItems((prev) =>
      prev.map((item) => (item._key === key ? { ...item, cantidad: newQuantity } : item))
    );
  }, []);

  const clearCart = useCallback(() => {
    setCartItems([]);
    setCliente(null);
    setDescuento(null);
    setCambiosDePrecio([]);
  }, []);

  const limpiarCambiosDePrecio = useCallback(() => {
    setCambiosDePrecio([]);
  }, []);

  // Reconcilia los ítems del ticket actual con un catálogo recién refrescado:
  // actualiza precios (avisando en cambiosDePrecio) y saca productos/presentaciones dados de baja.
  const sincronizarConCatalogo = useCallback((productos) => {
    if (!Array.isArray(productos)) return;
    const actuales = cartItemsRef.current;
    if (actuales.length === 0) return;

    const porPtpId = new Map();
    const porProdId = new Map();
    for (const prod of productos) {
      porProdId.set(prod.id, prod);
      for (const ptp of prod.presentaciones || []) {
        porPtpId.set(ptp.id, { prod, ptp });
      }
    }

    const avisos = [];
    const siguientes = [];
    let huboCambios = false;

    for (const item of actuales) {
      const ptpId = item.selectedPtp?.id;
      if (ptpId != null) {
        const encontrado = porPtpId.get(ptpId);
        if (!encontrado) {
          huboCambios = true;
          avisos.push({
            key: item._key,
            idProducto: item.id,
            idPresentacion: ptpId,
            nombre: item.nombre,
            presentacion: item.selectedPtp?.tipo_presentacion?.nombreTipoPresentacion || '',
            precioAnterior: item.selectedPtp?.precio ?? 0,
            precioNuevo: null,
            dadoDeBaja: true,
          });
          continue;
        }

        const { prod, ptp } = encontrado;
        const precioAnterior = item.selectedPtp?.precio ?? 0;
        const precioNuevo = ptp.precio ?? 0;
        if (precioAnterior !== precioNuevo) {
          huboCambios = true;
          avisos.push({
            key: item._key,
            idProducto: prod.id,
            idPresentacion: ptp.id,
            nombre: prod.nombre,
            presentacion: ptp.tipo_presentacion?.nombreTipoPresentacion || '',
            precioAnterior,
            precioNuevo,
            dadoDeBaja: false,
          });
        }
        if (precioAnterior !== precioNuevo || prod.nombre !== item.nombre) {
          huboCambios = true;
        }
        siguientes.push({
          ...item,
          nombre: prod.nombre,
          selectedPtp: { ...item.selectedPtp, ...ptp },
        });
      } else {
        const prod = porProdId.get(item.id);
        if (!prod) {
          huboCambios = true;
          avisos.push({
            key: item._key,
            idProducto: item.id,
            idPresentacion: null,
            nombre: item.nombre,
            presentacion: '',
            precioAnterior: 0,
            precioNuevo: null,
            dadoDeBaja: true,
          });
          continue;
        }
        siguientes.push({ ...item, nombre: prod.nombre });
      }
    }

    if (huboCambios) {
      setCartItems(siguientes);
    }
    if (avisos.length > 0) {
      setCambiosDePrecio(avisos);
    }
  }, []);

  useEffect(() => suscribirActualizacionCatalogo(sincronizarConCatalogo), [sincronizarConCatalogo]);

  // Ventas en espera
  const estacionar = useCallback(
    (nombre) => {
      if (cartItems.length === 0) return null;
      const etiqueta =
        (nombre && String(nombre).trim()) ||
        cliente?.nombre ||
        `Ticket ${enEspera.length + 1}`;
      const guardado = {
        id: generarIdEspera(),
        nombre: etiqueta,
        creadaEn: new Date().toISOString(),
        cartItems,
        cliente,
        descuento,
        subtotal,
        descuentoPesos,
        total,
      };
      setEnEspera((prev) => [...prev, guardado]);
      setCartItems([]);
      setCliente(null);
      setDescuento(null);
      setCambiosDePrecio([]);
      return guardado;
    },
    [cartItems, cliente, descuento, subtotal, descuentoPesos, total, enEspera.length]
  );

  const retomar = useCallback(
    (id) => {
      const objetivo = enEspera.find((t) => t.id === id);
      if (!objetivo) return null;

      setEnEspera((prev) => {
        const restantes = prev.filter((t) => t.id !== id);
        // Si había una venta activa a medias, la estaciona para no perderla
        if (cartItems.length > 0) {
          restantes.push({
            id: generarIdEspera(),
            nombre: cliente?.nombre || `Ticket ${restantes.length + 1}`,
            creadaEn: new Date().toISOString(),
            cartItems,
            cliente,
            descuento,
            subtotal,
            descuentoPesos,
            total,
          });
        }
        return restantes;
      });

      setCartItems(objetivo.cartItems || []);
      setCliente(objetivo.cliente ?? null);
      setDescuento(objetivo.descuento ?? null);
      setCambiosDePrecio([]);
      return objetivo;
    },
    [enEspera, cartItems, cliente, descuento, subtotal, descuentoPesos, total]
  );

  const eliminarEnEspera = useCallback((id) => {
    setEnEspera((prev) => prev.filter((t) => t.id !== id));
  }, []);

  return (
    <CartContext.Provider
      value={{
        cartItems,
        subtotal,
        descuento,
        setDescuento,
        descuentoPesos,
        total,
        cliente,
        setCliente,
        addToCart,
        removeFromCart,
        updateQuantity,
        clearCart,
        enEspera,
        estacionar,
        retomar,
        eliminarEnEspera,
        cambiosDePrecio,
        limpiarCambiosDePrecio,
        sincronizarConCatalogo,
      }}
    >
      {children}
    </CartContext.Provider>
  );
};

export const useCart = () => useContext(CartContext);
