import { useCallback } from 'react';

const FLECHAS = { ArrowUp: 'arriba', ArrowDown: 'abajo', ArrowLeft: 'izquierda', ArrowRight: 'derecha' };

/** A qué rectángulo se va desde `i`. Izquierda/derecha siguen el orden de lectura; arriba/abajo, lo que está más cerca. */
export function vecino(rects, i, direccion) {
  if (direccion === 'izquierda') return i > 0 ? i - 1 : -1;
  if (direccion === 'derecha') return i < rects.length - 1 ? i + 1 : -1;
  const yo = rects[i];
  const centro = (yo.left + yo.right) / 2;
  let mejor = -1; let puntaje = Infinity;
  rects.forEach((r, j) => {
    const alto = direccion === 'abajo' ? r.top - yo.bottom : yo.top - r.bottom;
    if (j === i || alto < -2) return;
    const costado = Math.max(0, r.left - centro, centro - r.right);
    const p = alto * 3 + costado; // primero la fila siguiente; dentro de ella, lo que está debajo
    if (p < puntaje) { puntaje = p; mejor = j; }
  });
  return mejor;
}

/**
 * Flechas entre el buscador y los botones `[data-flecha]` de una lista.
 * Escribir sobre un botón vuelve al buscador, así nunca hace falta soltar el teclado.
 */
export function useFlechas(lista, campo) {
  const botones = () => [...(lista.current?.querySelectorAll('[data-flecha]') || [])];
  const ir = (b) => { b?.focus({ preventScroll: true }); b?.scrollIntoView?.({ block: 'nearest' }); };
  const alPrimero = useCallback(() => { const b = botones()[0]; ir(b); return !!b; }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const enCampo = (e) => {
    if (e.key === 'ArrowDown' && alPrimero()) e.preventDefault();
  };
  const enLista = (e) => {
    const actual = e.target.closest?.('[data-flecha]');
    if (!actual || e.ctrlKey || e.metaKey || e.altKey) return;
    if (FLECHAS[e.key]) {
      e.preventDefault();
      const todos = botones();
      const j = vecino(todos.map((b) => b.getBoundingClientRect()), todos.indexOf(actual), FLECHAS[e.key]);
      if (j >= 0) ir(todos[j]);
      else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { campo.current?.focus(); campo.current?.select(); }
    } else if (e.key.length === 1 && e.key !== ' ' && e.key !== '+' && e.key !== '-') {
      // Sin preventDefault: la letra cae en el buscador, que reemplaza lo que había.
      campo.current?.focus(); campo.current?.select();
    }
  };
  return { alPrimero, enCampo, enLista };
}
