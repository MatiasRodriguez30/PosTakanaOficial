import React from 'react';
import { Encabezado, Vacio } from '../ui';

export default function Stock() {
  return <div className="flex flex-col h-full"><Encabezado titulo="Stock" /><Vacio titulo="Todavía no está lista" /></div>;
}
