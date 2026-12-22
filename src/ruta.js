import { useEffect, useState } from 'react';

// Rutas por hash (#/vender): andan igual en la web, en Android y sin conexión, y el botón Atrás funciona.
const leer = () => {
  const [camino, consulta = ''] = window.location.hash.replace(/^#\/?/, '').split('?');
  const [pantalla = '', ...resto] = camino.split('/');
  return { pantalla, resto: resto.map(decodeURIComponent), consulta: new URLSearchParams(consulta) };
};
export const ir = (destino) => { window.location.hash = `#/${destino}`; };
export function useRuta() {
  const [ruta, setRuta] = useState(leer);
  useEffect(() => {
    const cambiar = () => setRuta(leer());
    window.addEventListener('hashchange', cambiar);
    return () => window.removeEventListener('hashchange', cambiar);
  }, []);
  return ruta;
}
