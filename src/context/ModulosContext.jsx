// PROVISORIO: lo reemplaza B1.
import React, { createContext, useContext, useEffect, useState } from 'react';
import { api } from '../api';
import { AuthContext } from './AuthContext';
const C = createContext();
export const useModulos = () => useContext(C);
export function ModulosProvider({ children }) {
  const { user } = useContext(AuthContext);
  const [modulos, setModulos] = useState([]);
  useEffect(() => { if (user) api.get('/api/modulos').then(setModulos).catch(() => {}); }, [user]);
  const cambiar = async (c, activo) => setModulos(await api.put(`/api/modulos/${c}`, { activo }));
  return <C.Provider value={{ modulos, cambiar, activo: (c) => !!modulos.find((m) => m.clave === c)?.activo }}>{children}</C.Provider>;
}
