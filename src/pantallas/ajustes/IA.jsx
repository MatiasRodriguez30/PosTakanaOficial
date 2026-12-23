import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../../api';
import { avisar, Boton, Campo, Cargando, MensajeError } from '../../ui';

// El modelo se guarda con cuánto piensa al final («…-low»); en la lista va uno solo por modelo.
const base = (id) => id.replace(/-(low|medium|high|xhigh)$/, '');

function ElegirModelo({ opciones, valor, sugerido, onCambiar, ...resto }) {
  const elegido = opciones.find((o) => base(o.id) === base(valor));
  const grupos = [['Gemini', opciones.filter((o) => !o.id.startsWith('claude'))], ['Claude', opciones.filter((o) => o.id.startsWith('claude'))]];
  return (
    <select {...resto} value={elegido?.id ?? valor} onChange={(e) => onCambiar(e.target.value)}>
      {!elegido && <option value={valor}>{valor} (ya no está en tu cuenta)</option>}
      {grupos.filter(([, lista]) => lista.length).map(([grupo, lista]) => (
        <optgroup key={grupo} label={grupo}>
          {lista.map((o) => <option key={o.id} value={o.id}>{o.nombre}{o.id === sugerido ? ' (recomendado)' : ''}</option>)}
        </optgroup>
      ))}
    </select>
  );
}

const editable = (d) => ({ activa: d.activa, modelos: Object.fromEntries(d.proveedores.map((p) => [p.id, p.modelo])), claves: {} });

export default function IA() {
  const [config, setConfig] = useState(null);
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(''); // 'guardar' o el id que se está probando
  const [pruebas, setPruebas] = useState({}); // id → { ok, texto }

  const [modelosAgy, setModelosAgy] = useState({}); // por cuenta; sin nada: todavía no llegaron

  const recibir = (d) => { setConfig(d); setDatos(editable(d)); };
  const cargar = useCallback(async () => {
    setError('');
    try { recibir(await api.get('/api/ia')); } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);
  // Va aparte porque tarda unos segundos. Si no se puede, queda el campo para escribirlo.
  const cuentas = (config?.proveedores || []).filter((p) => !p.llevaClave && p.tieneClave).map((p) => p.id).join();
  useEffect(() => {
    if (!cuentas) return undefined;
    let vigente = true;
    const llego = (id, l) => { if (vigente) setModelosAgy((m) => ({ ...m, [id]: Array.isArray(l) ? l : [] })); };
    cuentas.split(',').forEach((id) => api.get(`/api/ia/${id}/modelos`).then((l) => llego(id, l), () => llego(id, [])));
    return () => { vigente = false; };
  }, [cuentas]);

  if (!datos) return error ? <div className="p-4 md:p-6"><MensajeError onReintentar={cargar}>{error}</MensajeError></div> : <Cargando />;

  const cambio = JSON.stringify(datos) !== JSON.stringify(editable(config));
  const { proveedores } = config;
  const ponerClave = (id, valor) => {
    const { [id]: _, ...resto } = datos.claves;
    setDatos({ ...datos, claves: valor === '' ? resto : { ...resto, [id]: valor } });
  };
  const enviar = async (cuerpo, aviso) => {
    setOcupado('guardar'); setError('');
    try { recibir(await api.put('/api/ia', cuerpo)); setPruebas({}); avisar(aviso); } catch (e) { setError(e.message); } finally { setOcupado(''); }
  };
  const probar = async (id) => {
    setOcupado(id); setPruebas((p) => ({ ...p, [id]: null }));
    let resultado;
    try { await api.post(`/api/ia/${id}/probar`, {}); resultado = { ok: true, texto: 'Responde bien.' }; } catch (e) { resultado = { ok: false, texto: e.message }; }
    setPruebas((p) => ({ ...p, [id]: resultado })); setOcupado('');
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 md:p-6">
      <form onSubmit={(e) => { e.preventDefault(); enviar(datos, 'IA guardada'); }} className="max-w-3xl space-y-6">
        <fieldset>
          <legend className="text-lg font-bold">IA que usa el POS</legend>
          <p className="mt-1 text-slate-600 dark:text-slate-400">Hay una sola prendida para todo: el asistente y las fotos de Stock. Se cambia únicamente desde acá; si falla, el POS te avisa y no pasa sola a otra.</p>
          <div className="mt-3 grid sm:grid-cols-2 gap-2">
            {proveedores.map((p) => (
              <label key={p.id} className={`min-h-[56px] px-4 py-2 flex items-center gap-3 rounded-md border-2 cursor-pointer ${datos.activa === p.id ? 'border-brand-700 dark:border-brand-300' : 'border-slate-400 dark:border-slate-500'}`}>
                <input type="radio" name="ia" value={p.id} checked={datos.activa === p.id} onChange={() => setDatos({ ...datos, activa: p.id })} className="w-5 h-5 accent-brand-700" />
                <span className="font-semibold">{p.nombre}{config.activa === p.id && <span className="block text-sm font-normal text-slate-600 dark:text-slate-400">En uso ahora</span>}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {proveedores.map((p) => {
          const elegida = datos.activa === p.id;
          const ponerModelo = (m) => setDatos({ ...datos, modelos: { ...datos.modelos, [p.id]: m } });
          const lista = !p.llevaClave && p.tieneClave ? modelosAgy[p.id] ?? null : [];
          return (
            <fieldset key={p.id} className="border-t border-slate-200 dark:border-slate-700 pt-4 space-y-3">
              <legend className="sr-only">{p.nombre}</legend>
              <h2 className="text-lg font-bold">{p.nombre}</h2>
              {p.cobra && <p className={elegida ? '' : 'text-slate-600 dark:text-slate-400'}>Cobra cada pedido a la cuenta de la clave que cargues. De 22 a 1 y de 3 a 7, de lunes a viernes, cobra el doble: en ese horario el POS no la usa y te avisa.</p>}
              {p.enHoraPico && <p role="status" className="font-semibold">Ahora está en su horario caro.{config.activa === p.id && ' Pasate a otra si necesitás la IA ya.'}</p>}
              {!p.llevaClave && <p className={elegida ? '' : 'text-slate-600 dark:text-slate-400'}>{p.tieneClave ? `Usa ${p.id === 'agy2' ? 'la segunda cuenta de Google, la de agy2,' : 'la cuenta de Google con la que agy inició sesión en el servidor'} y gasta esa misma cuota. Tarda más que Gemini, pero lee archivos, busca en internet y crea imágenes.` : 'No está prendido en el servidor.'}</p>}
              <div className="grid sm:grid-cols-2 gap-4">
                {p.llevaClave && <Campo etiqueta={`Clave de ${p.nombre}`} ayuda={p.claveDelServidor ? 'Usa la que ya está en el servidor.' : p.tieneClave ? 'Hay una guardada. No se vuelve a mostrar.' : 'Todavía no hay ninguna.'}>
                  <input type="password" autoComplete="new-password" spellCheck={false} minLength={8} maxLength={300} placeholder={p.tieneClave ? 'Escribí otra para cambiarla' : 'Pegá la clave'}
                    value={datos.claves[p.id] || ''} onChange={(e) => ponerClave(p.id, e.target.value.trim())} />
                </Campo>}
                {lista === null ? <Campo etiqueta={`Modelo de ${p.nombre}`} ayuda="Buscando los modelos de tu cuenta…"><select disabled><option>{datos.modelos[p.id]}</option></select></Campo>
                  : lista.length > 0 ? (
                    <Campo etiqueta={`Modelo de ${p.nombre}`} ayuda="Cuánto piensa se elige en la charla: Rápido, Equilibrado o A fondo.">
                      <ElegirModelo opciones={lista} valor={datos.modelos[p.id]} sugerido={p.modeloSugerido} onCambiar={ponerModelo} />
                    </Campo>
                  ) : <Campo etiqueta={`Modelo de ${p.nombre}`} ayuda={`El recomendado es ${p.modeloSugerido}.`}>
                  <input required maxLength={80} autoComplete="off" spellCheck={false} value={datos.modelos[p.id]} onChange={(e) => ponerModelo(e.target.value.trim())} />
                </Campo>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Boton ocupado={ocupado === p.id} disabled={!p.tieneClave || cambio || !!ocupado} onClick={() => probar(p.id)}>Probar {p.nombre}</Boton>
                {p.llevaClave && p.tieneClave && !p.claveDelServidor && (
                  <Boton disabled={!!ocupado || cambio || (elegida && p.id !== 'gemini')} onClick={() => enviar({ ...datos, claves: { [p.id]: null } }, `Se borró la clave de ${p.nombre}`)}>Borrar clave</Boton>
                )}
                <span role="status" className={pruebas[p.id]?.ok === false ? 'text-red-700 dark:text-red-300 font-medium' : ''}>{pruebas[p.id]?.texto}</span>
              </div>
            </fieldset>
          );
        })}
        {error && <MensajeError>{error}</MensajeError>}
        <Boton type="submit" variante="primario" ocupado={ocupado === 'guardar'} disabled={!cambio || !!ocupado} className="w-full sm:w-auto">Guardar</Boton>
      </form>
    </div>
  );
}
