import React, { useContext } from 'react';
import { describe, it, test, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { CartContext, CartProvider } from './CartContext';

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

  // Bug documentado: `if (newQuantity <= 0) return;` no frena NaN (NaN <= 0 es false)
  // y corrompe la cantidad y el total entero del carrito a NaN.
  test.fails('ignora NaN en updateQuantity sin corromper el total del carrito (bug documentado)', () => {
    const { result } = renderHook(useCart, { wrapper });

    act(() => {
      result.current.addToCart(prodSuelto);
    });

    act(() => {
      result.current.updateQuantity('10-102', NaN);
    });

    expect(Number.isFinite(result.current.cartItems[0].cantidad)).toBe(true);
    expect(result.current.total).toBe(1500);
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
