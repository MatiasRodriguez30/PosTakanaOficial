import React from 'react';
import { Encabezado, Vacio } from '../ui';

export default function Panel() {
  return <div className="flex flex-col h-full"><Encabezado titulo="Panel" /><Vacio titulo="Todavía no está lista" /></div>;
}
