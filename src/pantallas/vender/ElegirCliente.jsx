import React, { useEffect, useState } from 'react';
import { api } from '../../api';
import { Boton, Campo, Hoja, MensajeError } from '../../ui';

const soloDigitos = (t) => t.replace(/\D/g, '');
const conPuntos = (dni) => dni.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
export const esDni = (t) => /^[\d.\s]+$/.test(t.trim()) && [7, 8].includes(soloDigitos(t).length);

// Un solo campo: entiende DNI o nombre. Si el DNI no existe, el alta es escribir el nombre y listo.
export default function ElegirCliente({ abierta, onCerrar, onElegir }) {
  const [texto, setTexto] = useState('');
  const [encontrados, setEncontrados] = useState(null); // null = todavía no buscó
  const [error, setError] = useState('');
  const [nuevo, setNuevo] = useState({ nombre: '', telefono: '' });
  const [guardando, setGuardando] = useState(false);
  const q = esDni(texto) ? soloDigitos(texto) : texto.trim();

  useEffect(() => {
    if (!abierta) { setTexto(''); setNuevo({ nombre: '', telefono: '' }); setError(''); }
  }, [abierta]);

  useEffect(() => {
    setEncontrados(null);
    if (!abierta || q.length < 2) return undefined;
    let vigente = true; // una respuesta vieja no pisa a la nueva
    const espera = setTimeout(async () => {
      try {
        const lista = await api.get(`/api/clientes?limite=8&q=${encodeURIComponent(q)}`);
        if (vigente) { setEncontrados(lista); setError(''); }
      } catch (e) {
        if (vigente) setError(e.sinConexion ? 'Sin conexión no se pueden buscar clientes. Podés cobrar igual, sin cliente.' : e.message);
      }
    }, 200);
    return () => { vigente = false; clearTimeout(espera); };
  }, [q, abierta]);

  const darDeAlta = async (e) => {
    e.preventDefault();
    setGuardando(true);
    try {
      onElegir(await api.post('/api/clientes', { dni: q, nombre: nuevo.nombre.trim(), telefono: nuevo.telefono.trim() || null }));
    } catch (err) {
      setError(err.message);
    } finally {
      setGuardando(false);
    }
  };

  const esNuevo = esDni(texto) && !!encontrados && !encontrados.some((c) => c.dni === q);
  return (
    <Hoja abierta={abierta} onCerrar={onCerrar} titulo="¿Quién compra?" bloqueada={guardando}>
      <form onSubmit={(e) => { if (esNuevo) darDeAlta(e); else { e.preventDefault(); if (encontrados?.length === 1) onElegir(encontrados[0]); } }} className="space-y-4">
        <Campo etiqueta="DNI o nombre"><input data-foco autoComplete="off" value={texto} onChange={(e) => setTexto(e.target.value)} className="!h-12 text-lg" /></Campo>
        {error && <MensajeError>{error}</MensajeError>}
        {encontrados?.length > 0 && (
          <ul className="divide-y divide-slate-200 dark:divide-slate-700 border-y border-slate-200 dark:border-slate-700">
            {encontrados.map((c) => (
              <li key={c.codCliente}>
                <button type="button" onClick={() => onElegir(c)} className="w-full min-h-[52px] px-2 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-700">
                  <span className="font-semibold truncate">{c.nombre}</span>
                  <span className="text-sm text-slate-600 dark:text-slate-400 tabular-nums shrink-0">DNI {conPuntos(c.dni)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {encontrados?.length === 0 && !esDni(texto) && <p className="text-slate-600 dark:text-slate-400">No hay clientes con ese nombre. Para dar de alta uno nuevo, escribí su DNI.</p>}
        {esNuevo && (
          <div className="space-y-3">
            <p className="font-medium">El DNI {conPuntos(q)} es nuevo. ¿Cómo se llama?</p>
            <Campo etiqueta="Nombre"><input required maxLength={120} value={nuevo.nombre} onChange={(e) => setNuevo({ ...nuevo, nombre: e.target.value })} /></Campo>
            <Campo etiqueta="WhatsApp (opcional)"><input type="tel" maxLength={30} value={nuevo.telefono} onChange={(e) => setNuevo({ ...nuevo, telefono: e.target.value })} /></Campo>
            <Boton type="submit" variante="primario" ocupado={guardando} disabled={!nuevo.nombre.trim()} className="w-full">Dar de alta y seguir</Boton>
          </div>
        )}
      </form>
    </Hoja>
  );
}
