import React, { useContext } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { CartContext, CartProvider } from './CartContext';
import { api } from '../api';
import { refrescarCatalogo, resetearCatalogo } from '../catalogo';

const wrapper = ({ children }) => <CartProvider>{children}</CartProvider>;

const useCart = () => useContext(CartContext);

const prodBolsa = {
  id: 10,
  nombre: 'Sabrosito Perro',
  selectedPtp: { id: 101, precio: 25000 },
};

const prodSuelto = {
  id: 10,
  nombre: 'Sabrosito Perro',
  selectedPtp: { id: 102, precio: 1500 },
};

describe('CartContext', () => {
  it('arranca vacío con total 0', () => {
    const { result } = renderHook(useCart, { wrapper });
    expect(result.current.cartItems).toEqual([]);
    expect(result.current.total).toBe(0);
  });

  it('agrega un producto y acumula cantidad si se vuelve a agregar la misma presentación', () => {
    const { result } = renderHook(useCart, { wrapper });

    act(() => {
      result.current.addToCart(prodBolsa);
    });
    expect(result.current.cartItems).toHaveLength(1);
    expect(result.current.cartItems[0]._key).toBe('10-101');
    expect(result.current.cartItems[0].cantidad).toBe(1);
    expect(result.current.total).toBe(25000);

    act(() => {
      result.current.addToCart(prodBolsa);
    });
    expect(result.current.cartItems).toHaveLength(1);
    expect(result.current.cartItems[0].cantidad).toBe(2);
    expect(result.current.total).toBe(50000);
  });

  it('addToCart(producto, cantidad) soporta cantidad inicial y suma esa cantidad si ya existe (Deshacer)', () => {
    const { result } = renderHook(useCart, { wrapper });

    // Reponer un renglón eliminado con cantidad decimal (ej. Deshacer)
    act(() => {
      result.current.addToCart(prodSuelto, 2.5);
    });
    expect(result.current.cartItems).toHaveLength(1);
    expect(result.current.cartItems[0].cantidad).toBe(2.5);
    expect(result.current.total).toBe(3750);

    // Si ya está en el ticket, suma la cantidad indicada
    act(() => {
      result.current.addToCart(prodSuelto, 0.5);
    });
    expect(result.current.cartItems[0].cantidad).toBe(3);
    expect(result.current.total).toBe(4500);

    // Cantidades inválidas se ignoran
    act(() => {
      result.current.addToCart(prodSuelto, 0);
      result.current.addToCart(prodSuelto, -2);
      result.current.addToCart(prodSuelto, NaN);
    });
    expect(result.current.cartItems[0].cantidad).toBe(3);
  });

  it('separa en renglones distintos el mismo producto con presentaciones distintas (bolsa vs suelto)', () => {
    const { result } = renderHook(useCart, { wrapper });

    act(() => {
      result.current.addToCart(prodBolsa);
      result.current.addToCart(prodSuelto);
    });

    expect(result.current.cartItems).toHaveLength(2);
    expect(result.current.cartItems.map((i) => i._key)).toEqual(['10-101', '10-102']);
    expect(result.current.total).toBe(26500);
  });

  it('tolera un producto sin selectedPtp usando clave "noptp" y precio 0', () => {
    const { result } = renderHook(useCart, { wrapper });

    act(() => {
      result.current.addToCart({ id: 99, nombre: 'Sin presentación' });
    });

    expect(result.current.cartItems[0]._key).toBe('99-noptp');
    expect(result.current.total).toBe(0);
  });

  it('calcula bien el total con cantidades decimales y por importe ("dame $500")', () => {
    const { result } = renderHook(useCart, { wrapper });

    act(() => {
      result.current.addToCart(prodSuelto); // $1500 el kg
    });

    // Cliente pide "$500 de alimento suelto": cantidad = 500 / 1500 sin redondear
    act(() => {
      result.current.updateQuantity('10-102', 500 / 1500);
    });
    expect(result.current.total).toBeCloseTo(500, 10);

    // Media unidad / 1,25 kg
    act(() => {
      result.current.updateQuantity('10-102', 1.25);
    });
    expect(result.current.total).toBe(1875);
  });

  it('ignora updateQuantity con 0 o valores negativos sin alterar el carrito', () => {
    const { result } = renderHook(useCart, { wrapper });

    act(() => {
      result.current.addToCart(prodSuelto);
    });

    act(() => {
      result.current.updateQuantity('10-102', 0);
      result.current.updateQuantity('10-102', -3);
      result.current.updateQuantity('10-102', -0.01);
    });

    expect(result.current.cartItems[0].cantidad).toBe(1);
    expect(result.current.total).toBe(1500);
  });

  it('ignora NaN e Infinity en updateQuantity sin corromper el total del carrito', () => {
    const { result } = renderHook(useCart, { wrapper });

    act(() => {
      result.current.addToCart(prodSuelto);
    });

    act(() => {
      result.current.updateQuantity('10-102', NaN);
      result.current.updateQuantity('10-102', Infinity);
    });

    expect(Number.isFinite(result.current.cartItems[0].cantidad)).toBe(true);
    expect(result.current.cartItems[0].cantidad).toBe(1);
    expect(result.current.total).toBe(1500);
  });

  it('redondea cada renglón a centavos antes de sumar, igual que el servidor', () => {
    const { result } = renderHook(useCart, { wrapper });

    act(() => {
      result.current.addToCart({ id: 1, nombre: 'A', selectedPtp: { id: 1, precio: 100 } });
      result.current.addToCart({ id: 2, nombre: 'B', selectedPtp: { id: 2, precio: 100 } });
      result.current.addToCart({ id: 3, nombre: 'C', selectedPtp: { id: 3, precio: 100 } });
    });

    act(() => {
      result.current.updateQuantity('1-1', 1 / 3);
      result.current.updateQuantity('2-2', 1 / 3);
      result.current.updateQuantity('3-3', 1 / 3);
    });

    // Cada renglón = 33,33 -> 33,33 * 3 = 99,99 (no 100,00)
    expect(result.current.subtotal).toBe(99.99);
    expect(result.current.total).toBe(99.99);
  });

  it('soporta cliente y descuentos por porcentaje o por monto fijo sin bajar de 0', () => {
    const { result } = renderHook(useCart, { wrapper });

    act(() => {
      result.current.addToCart(prodSuelto); // 1500
      result.current.setCliente({ codCliente: 7, nombre: 'María' });
      result.current.setDescuento({ tipo: 'porcentaje', valor: 10 });
    });

    expect(result.current.cliente).toEqual({ codCliente: 7, nombre: 'María' });
    expect(result.current.subtotal).toBe(1500);
    expect(result.current.descuentoPesos).toBe(150);
    expect(result.current.total).toBe(1350);

    // Descuento por monto mayor al subtotal se acota al subtotal
    act(() => {
      result.current.setDescuento({ tipo: 'monto', valor: 5000 });
    });
    expect(result.current.descuentoPesos).toBe(1500);
    expect(result.current.total).toBe(0);

    // Descuento porcentaje > 100% se acota al 100%
    act(() => {
      result.current.setDescuento({ tipo: 'porcentaje', valor: 150 });
    });
    expect(result.current.descuentoPesos).toBe(1500);
    expect(result.current.total).toBe(0);
  });

  it('estaciona y retoma ventas en espera sin perder una venta activa a medias', () => {
    const { result } = renderHook(useCart, { wrapper });

    act(() => {
      result.current.addToCart(prodBolsa);
      result.current.setCliente({ codCliente: 1, nombre: 'Juan' });
      result.current.setDescuento({ tipo: 'monto', valor: 1000 });
    });

    let estacionada;
    act(() => {
      estacionada = result.current.estacionar('Juan - bolsa');
    });

    expect(estacionada.nombre).toBe('Juan - bolsa');
    expect(result.current.cartItems).toEqual([]);
    expect(result.current.cliente).toBeNull();
    expect(result.current.descuento).toBeNull();
    expect(result.current.enEspera).toHaveLength(1);

    // Carga otra venta activa y retoma la estacionada: la activa pasa a espera
    act(() => {
      result.current.addToCart(prodSuelto);
    });
    act(() => {
      result.current.retomar(estacionada.id);
    });

    expect(result.current.cartItems[0]._key).toBe('10-101');
    expect(result.current.cliente).toEqual({ codCliente: 1, nombre: 'Juan' });
    expect(result.current.total).toBe(24000);
    expect(result.current.enEspera).toHaveLength(1);
    expect(result.current.enEspera[0].cartItems[0]._key).toBe('10-102');
  });

  it('persiste el ticket activo y las ventas en espera en localStorage al reabrir la app', () => {
    const primero = renderHook(useCart, { wrapper });

    act(() => {
      primero.result.current.addToCart(prodBolsa);
      primero.result.current.setCliente({ codCliente: 9, nombre: 'Sofía' });
    });
    act(() => {
      primero.result.current.estacionar('Sofía');
    });
    act(() => {
      primero.result.current.addToCart(prodSuelto);
      primero.result.current.setDescuento({ tipo: 'monto', valor: 200 });
    });
    primero.unmount();

    // Se vuelve a montar CartProvider simulando reapertura de la app
    const segundo = renderHook(useCart, { wrapper });
    expect(segundo.result.current.cartItems).toHaveLength(1);
    expect(segundo.result.current.cartItems[0]._key).toBe('10-102');
    expect(segundo.result.current.total).toBe(1300);
    expect(segundo.result.current.enEspera).toHaveLength(1);
    expect(segundo.result.current.enEspera[0].nombre).toBe('Sofía');
  });

  it('al refrescar el catálogo actualiza precios en el ticket, avisa en cambiosDePrecio y saca lo dado de baja', async () => {
    resetearCatalogo();
    const { result } = renderHook(useCart, { wrapper });

    act(() => {
      result.current.addToCart({
        id: 10,
        nombre: 'Sabrosito Perro',
        selectedPtp: { id: 101, precio: 1500, tipo_presentacion: { nombreTipoPresentacion: '1Kg' } },
      });
      result.current.addToCart({
        id: 20,
        nombre: 'Producto Viejo',
        selectedPtp: { id: 201, precio: 900, tipo_presentacion: { nombreTipoPresentacion: 'Unidad' } },
      });
    });

    vi.spyOn(api, 'get').mockImplementation(async (url) => {
      if (url === '/api/productos') {
        return [
          {
            id: 10,
            nombre: 'Sabrosito Perro',
            presentaciones: [
              { id: 101, precio: 1850, tipo_presentacion: { nombreTipoPresentacion: '1Kg' } },
            ],
          },
          // Producto 20 ya no viene (dado de baja)
        ];
      }
      return [];
    });

    await act(async () => {
      await refrescarCatalogo();
    });

    expect(result.current.cartItems).toHaveLength(1);
    expect(result.current.cartItems[0].selectedPtp.precio).toBe(1850);
    expect(result.current.total).toBe(1850);

    expect(result.current.cambiosDePrecio).toEqual([
      expect.objectContaining({
        key: '10-101',
        precioAnterior: 1500,
        precioNuevo: 1850,
        dadoDeBaja: false,
      }),
      expect.objectContaining({
        key: '20-201',
        nombre: 'Producto Viejo',
        precioAnterior: 900,
        precioNuevo: null,
        dadoDeBaja: true,
      }),
    ]);

    act(() => {
      result.current.limpiarCambiosDePrecio();
    });
    expect(result.current.cambiosDePrecio).toEqual([]);
  });

  it('quita un ítem específico y vacía todo el carrito con clearCart', () => {
    const { result } = renderHook(useCart, { wrapper });

    act(() => {
      result.current.addToCart(prodBolsa);
      result.current.addToCart(prodSuelto);
    });

    act(() => {
      result.current.removeFromCart('10-101');
    });
    expect(result.current.cartItems).toHaveLength(1);
    expect(result.current.total).toBe(1500);

    act(() => {
      result.current.clearCart();
    });
    expect(result.current.cartItems).toEqual([]);
    expect(result.current.total).toBe(0);
  });
});
