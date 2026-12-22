import React, { useEffect, useRef, useState } from 'react';
import { Barcode, CheckCircle2, ScanLine, SkipForward } from 'lucide-react';
import { api } from '../../api';
import { escanear, useLector } from '../../escaner';
import { reproducirBeepEscaneo } from '../../formato';
import { avisar, Boton, Hoja, MensajeError, Precio, Vacio } from '../../ui';
import { nombrePresentacion, ordenarPresentaciones } from './helpers';

export default function ModalCompletarCodigos({ abierta, onCerrar, productos, onActualizado }) {
  const [cola, setCola] = useState([]);
  const [indice, setIndice] = useState(0);
  const [codigo, setCodigo] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [cargados, setCargados] = useState(0);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!abierta) return;
    const faltantes = [];
    for (const producto of productos) {
      for (const presentacion of ordenarPresentaciones(producto.presentaciones)) {
        if (!String(presentacion.sku || '').trim()) {
          faltantes.push({ producto, presentacion });
        }
      }
    }
    setCola(faltantes);
    setIndice(0);
    setCodigo('');
    setError('');
    setCargados(0);
    setTimeout(() => inputRef.current?.focus(), 60);
  }, [abierta]); // eslint-disable-line react-hooks/exhaustive-deps

  const actual = cola[indice] || null;

  // generar: el sistema inventa el código, para lo que no trae uno de fábrica.
  const guardarCodigo = async (valorCrudo, generar = false) => {
    const sku = generar ? '' : String(valorCrudo ?? codigo).trim();
    if ((!sku && !generar) || !actual || guardando) return;
    setError('');
    setGuardando(true);
    const ruta = `/api/productos/${actual.producto.id}/presentaciones/${actual.presentacion.codTipoPresentacion}`;
    try {
      if (generar) {
        const { sku: nuevo } = await api.post(`${ruta}/codigo-interno`, {});
        avisar(`${actual.producto.nombre} ${nombrePresentacion(actual.presentacion)}: ${nuevo}. Imprimí su etiqueta desde Etiquetas.`);
      } else {
        await api.patch(ruta, { sku });
      }
      reproducirBeepEscaneo(true);
      setCargados((c) => c + 1);
      setCodigo('');
      setCola((prev) => prev.filter((_, i) => i !== indice));
      // Mantener índice en rango si era el último
      setIndice((prev) => (prev >= cola.length - 1 ? 0 : prev));
      await onActualizado();
      setTimeout(() => inputRef.current?.focus(), 30);
    } catch (e) {
      reproducirBeepEscaneo(false);
      setError(e.message || 'No se pudo guardar el código.');
      setCodigo(sku);
      setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 30);
    } finally {
      setGuardando(false);
    }
  };

  useLector(
    (leido) => {
      if (abierta && actual && !guardando) {
        guardarCodigo(leido);
      }
    },
    { activo: abierta && Boolean(actual) }
  );

  const usarCamara = async () => {
    try {
      const leido = await escanear();
      if (leido) guardarCodigo(leido);
    } catch (e) {
      avisar.error(`No se pudo usar la cámara: ${e.message || e}`);
    }
  };

  const saltear = () => {
    if (!actual || cola.length <= 1) return;
    setError('');
    setCodigo('');
    setIndice((prev) => (prev + 1) % cola.length);
    setTimeout(() => inputRef.current?.focus(), 30);
  };

  return (
    <Hoja
      abierta={abierta}
      onCerrar={onCerrar}
      titulo="Completar códigos de barras"
      ancho="32rem"
      bloqueada={guardando}
      pie={
        <div className="w-full flex items-center justify-between gap-2">
          <span className="text-sm text-slate-600 dark:text-slate-400 tabular-nums">
            {cargados > 0 ? `${cargados} ${cargados === 1 ? 'código cargado' : 'códigos cargados'}` : ''}
          </span>
          <div className="flex gap-2">
            {actual && cola.length > 1 && (
              <Boton icono={SkipForward} onClick={saltear} disabled={guardando}>
                Saltear
              </Boton>
            )}
            <Boton variante={actual ? 'secundario' : 'primario'} onClick={onCerrar}>
              {actual ? 'Terminar' : 'Listo'}
            </Boton>
          </div>
        </div>
      }
    >
      {!actual ? (
        <Vacio icono={CheckCircle2} titulo="¡Todos los productos tienen código!">
          {cargados > 0
            ? `Completaste ${cargados} ${cargados === 1 ? 'código' : 'códigos'} en esta sesión.`
            : 'No queda ninguna presentación sin código de barras.'}
        </Vacio>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
            <span>
              Faltan {cola.length} {cola.length === 1 ? 'presentación' : 'presentaciones'}
            </span>
            <span>
              {indice + 1} / {cola.length}
            </span>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 p-4">
            <p className="text-lg font-bold leading-snug">{actual.producto.nombre}</p>
            <div className="flex items-center gap-2.5 mt-2">
              <span className="px-2.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-sm font-semibold">
                {nombrePresentacion(actual.presentacion)}
              </span>
              {actual.presentacion.precio > 0
                ? <Precio valor={actual.presentacion.precio} className="text-lg" />
                : <span className="text-sm text-slate-600 dark:text-slate-400">Sin precio</span>}
            </div>
          </div>

          {error && <MensajeError>{error}</MensajeError>}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              guardarCodigo();
            }}
            className="space-y-3"
          >
            <label
              htmlFor="completar-codigo-input"
              className="block text-sm font-semibold text-slate-700 dark:text-slate-200"
            >
              Escaneá con el lector o escribilo y presioná Enter
            </label>
            <div className="flex gap-2">
              <input
                id="completar-codigo-input"
                ref={inputRef}
                data-foco
                type="text"
                autoComplete="off"
                disabled={guardando}
                placeholder="Esperando código…"
                value={codigo}
                onChange={(e) => {
                  setCodigo(e.target.value);
                  if (error) setError('');
                }}
                className="input-base h-12 flex-1 font-mono text-base"
              />
              <Boton
                variante="secundario"
                icono={ScanLine}
                disabled={guardando}
                onClick={usarCamara}
                aria-label="Escanear con cámara"
                className="!min-h-[48px]"
              >
                Cámara
              </Boton>
            </div>
            <Boton
              type="submit"
              variante="primario"
              ocupado={guardando}
              disabled={!codigo.trim()}
              className="w-full"
            >
              Guardar y pasar al siguiente
            </Boton>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-slate-200 dark:border-slate-700 pt-3">
              <p className="flex-1 min-w-[12rem] text-sm text-slate-600 dark:text-slate-400">¿La bolsa no trae código? Creale uno y pegale la etiqueta.</p>
              <Boton icono={Barcode} disabled={guardando || Boolean(codigo.trim())} onClick={() => guardarCodigo(null, true)}>Autogenerar</Boton>
            </div>
          </form>
        </div>
      )}
    </Hoja>
  );
}
