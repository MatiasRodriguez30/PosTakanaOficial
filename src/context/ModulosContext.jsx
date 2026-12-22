import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../api';
import { AuthContext } from './AuthContext';

const CLAVE_MODULOS = 'TAKANA_MODULOS';

export const ModulosContext = createContext(null);

const leerModulosGuardados = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(CLAVE_MODULOS) || 'null');
    return Array.isArray(raw) ? raw : null;
  } catch {
    return null;
  }
};

const guardarModulos = (lista) => {
  try {
    localStorage.setItem(CLAVE_MODULOS, JSON.stringify(lista));
  } catch (e) {
    console.error('No se pudo guardar el estado de módulos en el equipo', e);
  }
};

export const ModulosProvider = ({ children }) => {
  const auth = useContext(AuthContext);
  const tieneSesion = auth === undefined ? true : Boolean(auth?.user);

  const [modulos, setModulos] = useState(() => leerModulosGuardados() || []);
  const [cargando, setCargando] = useState(() => leerModulosGuardados() === null);

  const refrescar = useCallback(async () => {
    try {
      const lista = await api.get('/api/modulos');
      if (Array.isArray(lista)) {
        setModulos(lista);
        guardarModulos(lista);
      }
    } catch {
      // Sin conexión o error: mantiene el último estado guardado en el equipo
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    if (!tieneSesion) {
      setCargando(false);
      return undefined;
    }

    refrescar();

    const alConectar = () => refrescar();
    window.addEventListener('online', alConectar);
    return () => window.removeEventListener('online', alConectar);
  }, [tieneSesion, refrescar]);

  const activo = useCallback(
    (clave) => {
      const mod = modulos.find((m) => m.clave === clave);
      return Boolean(mod?.activo);
    },
    [modulos]
  );

  const cambiar = useCallback(async (clave, valor) => {
    const lista = await api.put(`/api/modulos/${encodeURIComponent(clave)}`, {
      activo: Boolean(valor),
    });
    if (Array.isArray(lista)) {
      setModulos(lista);
      guardarModulos(lista);
    }
    return lista;
  }, []);

  return (
    <ModulosContext.Provider value={{ activo, modulos, cambiar, cargando, refrescar }}>
      {children}
    </ModulosContext.Provider>
  );
};

export const useModulos = () => {
  const ctx = useContext(ModulosContext);
  if (!ctx) {
    throw new Error('useModulos debe usarse dentro de ModulosProvider');
  }
  return ctx;
};
