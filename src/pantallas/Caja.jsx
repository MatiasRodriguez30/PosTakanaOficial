import React from 'react';
import { Encabezado, Vacio } from '../ui';

export default function Caja() {
  return <div className="flex flex-col h-full"><Encabezado titulo="Caja" /><Vacio titulo="Todavía no está lista" /></div>;
}
