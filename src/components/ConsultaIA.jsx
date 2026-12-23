import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Code2, FileText, History, Loader2, Mic, SquarePen } from 'lucide-react';
import { api, getApiUrl } from '../api';
import { useCatalogo } from '../catalogo';
import { agregar, cambiar, cancelar, empezarDeNuevo, guardarBorrador, hayPedido, mandar, restaurar, setPedido, useCharla } from '../charla';
import { reproducirBeepEscaneo } from '../formato';
import { escanear } from '../escaner';
import { Boton } from '../ui';
import HojaChats from './asistente/HojaChats';
import Redactor from './asistente/Redactor';
import ImagenAmpliable from './asistente/ImagenAmpliable';
import TarjetaAccionIA from './TarjetaAccionIA';
import TarjetaFichaIA from './TarjetaFichaIA';
import TarjetaProductoIA from './TarjetaProductoIA';

const SUGERENCIAS = [
  '¿Cuánto vendí hoy?',
  '¿Cuáles son los 5 productos más vendidos?',
  'Creá Sabrositos perro de 1 kg y de 20 kg',
  'Creá la categoría Conservadoras',
];
// La IA a veces marca negritas con **: el resto se muestra tal cual, nunca como HTML.
const conNegritas = (t) => (t || '').split(/\*\*([^*\n]+)\*\*/).map((x, i) => (i % 2 ? <strong key={i}>{x}</strong> : x));
const CLAVE_ESFUERZO = 'TAKANA_ASISTENTE_ESFUERZO';
const leerEsfuerzo = () => { try { return localStorage.getItem(CLAVE_ESFUERZO) || 'low'; } catch { return 'low'; } };

function elegirMimeGrabacion() {
  if (typeof MediaRecorder === 'undefined') return '';
  const opciones = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
  return opciones.find((m) => MediaRecorder.isTypeSupported(m)) || '';
}

// Asistente de IA (voz y texto) para consultar datos y gestionar productos.
// Ninguna escritura se aplica automáticamente: toda creación, modificación o
// baja requiere confirmación explícita en una tarjeta dentro del chat.
export default function ConsultaIA() {
  const { id: idCharla, mensajes, pedido } = useCharla();
  const [verChats, setVerChats] = useState(false);
  const [archivos, setArchivos] = useState([]);
  const [arrastrando, setArrastrando] = useState(false);
  const [ia, setIa] = useState(null);
  const [esfuerzo, setEsfuerzo] = useState(leerEsfuerzo);

  // El mismo catálogo que usan Vender, Precios y Productos: lo que se confirma acá se ve allá.
  const { categorias, presentaciones, refrescar } = useCatalogo();
  const alCambiarCatalogo = () => refrescar({ trasCambio: true });

  // Grabación de voz
  const [grabando, setGrabando] = useState(false);
  const [segundosGrabacion, setSegundosGrabacion] = useState(0);
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);
  const streamRef = useRef(null);
  const cancelarGrabacionRef = useRef(false);
  const timerRef = useRef(null);

  const scrollRef = useRef(null);
  const loading = Boolean(pedido);

  useEffect(() => {
    restaurar();
    api.get('/api/ia').then(setIa).catch(() => {});
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollIntoView?.({ block: 'end' });
  }, [mensajes.length, pedido?.paso]);

  const limpiarRecursosAudio = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    recorderRef.current = null;
    chunksRef.current = [];
    setGrabando(false);
    setSegundosGrabacion(0);
  }, []);

  useEffect(() => limpiarRecursosAudio, [limpiarRecursosAudio]);

  const conAgy = ['agy', 'agy2'].includes(ia?.activa);
  const enviar = (texto, adjuntos = [], opciones = {}) => mandar({ texto, archivos: adjuntos, esfuerzo: conAgy ? esfuerzo : undefined, ...opciones });
  const cambiarEsfuerzo = (v) => { setEsfuerzo(v); try { localStorage.setItem(CLAVE_ESFUERZO, v); } catch { /* modo privado */ } };
  const cambiarPropuesta = (idMensaje, n, cambios) => cambiar(idMensaje, (m) => ({ propuestas: m.propuestas.map((p, i) => (i === n ? { ...p, ...cambios } : p)) }));
  // Las que no cobran. Repetir con otra es sólo para ese pedido: la elegida en Ajustes no cambia.
  const otras = conAgy ? ia.proveedores.filter((p) => ['agy', 'agy2', 'gemini'].includes(p.id) && p.id !== ia.activa && p.tieneClave) : [];

  const iniciarGrabacion = async () => {
    if (loading || grabando) return;

    if (window.isSecureContext === false) {
      agregar({
        rol: 'ia',
        texto: 'El micrófono requiere una conexión segura (HTTPS).',
        error: true,
      });
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      agregar({
        rol: 'ia',
        texto: 'Este navegador no soporta grabación de audio.',
        error: true,
      });
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      cancelarGrabacionRef.current = false;

      const mimeType = elegirMimeGrabacion();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        const cancelada = cancelarGrabacionRef.current;
        const tipo = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: tipo });
        limpiarRecursosAudio();

        if (cancelada || blob.size === 0) return;

        const ext = tipo.includes('ogg') ? 'ogg' : tipo.includes('mp4') ? 'm4a' : 'webm';
        const fd = new FormData();
        fd.append('audio', blob, `nota.${ext}`);

        setPedido({ mandando: false, paso: 'Pasando el audio a texto…' });
        try {
          const res = await api.upload('/api/ai/transcribir', fd, false, 120000);
          if (!hayPedido()) return; // lo frenaron mientras se transcribía
          const texto = (res.texto || '').trim();
          if (!texto) {
            throw new Error('No se detectó voz en el audio.');
          }
          await enviar(texto, [], { esVoz: true });
        } catch (e) {
          setPedido(null);
          agregar({
            rol: 'ia',
            texto: e.message || 'No se pudo transcribir el audio.',
            error: true,
          });
        }
      };

      recorder.start();
      setGrabando(true);
      setSegundosGrabacion(0);
      timerRef.current = setInterval(() => {
        setSegundosGrabacion((s) => s + 1);
      }, 1000);
    } catch (e) {
      limpiarRecursosAudio();
      agregar({
        rol: 'ia',
        texto:
          e?.name === 'NotAllowedError'
            ? 'Permiso de micrófono denegado. Habilitalo en el navegador para grabar.'
            : 'No se pudo acceder al micrófono.',
        error: true,
      });
    }
  };

  const detenerGrabacion = (cancelar = false) => {
    cancelarGrabacionRef.current = cancelar;
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    } else {
      limpiarRecursosAudio();
    }
  };

  const solicitarEscaneo = useCallback(
    async (onCodigo) => {
      try {
        const codigo = await escanear();
        if (codigo) {
          reproducirBeepEscaneo(true);
          onCodigo(codigo);
        }
      } catch (err) {
        if (!/cancel/i.test(err?.message || '')) {
          agregar({
            rol: 'ia',
            texto: 'No se pudo abrir el escáner de cámara.',
            error: true,
          });
        }
      }
    },
    []
  );

  const soltar = (e) => {
    e.preventDefault(); setArrastrando(false);
    const nuevos = [...e.dataTransfer.files].map((file) => ({ file, nombre: file.name, vista: file.type.startsWith('image/') ? URL.createObjectURL(file) : null }));
    if (nuevos.length) setArchivos((prev) => [...prev, ...nuevos].slice(0, 8));
  };

  return (
    <div
      className="flex flex-col h-full overflow-hidden"
      onDragOver={(e) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); setArrastrando(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setArrastrando(false); }}
      onDrop={soltar}
    >
      <div className="px-4 md:px-6 py-3 bg-white dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 shrink-0 flex flex-wrap items-center gap-2">
        <div className="flex-1 min-w-[6.5rem]">
          <h1 className="text-xl md:text-2xl font-bold">Asistente</h1>
          {ia && <p className="text-sm text-slate-600 dark:text-slate-400">Con {ia.proveedores.find((p) => p.id === ia.activa)?.nombre}</p>}
        </div>
        <Boton icono={History} onClick={() => setVerChats(true)}>Chats</Boton>
        {mensajes.length > 0 && <Boton icono={SquarePen} onClick={empezarDeNuevo}>Charla nueva</Boton>}
      </div>
      <HojaChats abierta={verChats} onCerrar={() => setVerChats(false)} actual={idCharla} />

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-3xl mx-auto p-4 md:p-6 space-y-5" aria-live="polite">
          {mensajes.length === 0 && (
            <div className="pt-6 md:pt-16">
              <p className="text-2xl md:text-3xl font-bold">¿Qué necesitás?</p>
              <p className="mt-2 text-slate-600 dark:text-slate-400 max-w-prose">Preguntá por tus ventas, o mandá una foto de una bolsa, un PDF o una planilla y pedí qué hacer. Si hay que cambiar algo, te lo muestra antes y lo confirmás vos.</p>
              <div className="mt-5 flex flex-col items-start gap-2">
                {SUGERENCIAS.map((t) => (
                  <button key={t} type="button" disabled={loading} onClick={() => enviar(t)} className="min-h-[44px] px-4 py-2 rounded-lg text-left border border-slate-400 dark:border-slate-500 hover:border-brand-700 dark:hover:border-brand-300">{t}</button>
                ))}
              </div>
            </div>
          )}

          {mensajes.map((m) => (m.rol === 'user' ? (
            <div key={m.id} className="flex flex-col items-end gap-2">
              {m.archivos?.length > 0 && (
                <ul aria-label="Archivos mandados" className="flex flex-wrap justify-end gap-2">
                  {m.archivos.map((a, n) => (
                    <li key={n}>{a.vista
                      ? <ImagenAmpliable src={a.vista} alt={a.nombre} className="max-w-[12rem] max-h-48 rounded-lg object-cover border border-slate-300 dark:border-slate-600" />
                      : <span className="flex items-center gap-2 min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-600"><FileText size={18} aria-hidden="true" /><span className="truncate max-w-[14rem]">{a.nombre}</span></span>}
                    </li>
                  ))}
                </ul>
              )}
              {m.texto && (
                <p className="max-w-[85%] rounded-2xl px-4 py-2.5 bg-brand-700 text-white whitespace-pre-wrap break-words">
                  {m.esVoz && <Mic size={14} className="inline mr-1.5 align-[-2px]" aria-label="Dictado" />}{m.texto}
                </p>
              )}
            </div>
          ) : (
            <div key={m.id} className="space-y-3">
              <p className={`whitespace-pre-wrap break-words leading-relaxed ${m.error ? 'font-medium text-red-800 dark:text-red-300' : ''}`}>{conNegritas(m.texto)}</p>
              {m.reintento && !loading && m === mensajes[mensajes.length - 1] && (
                <div className="flex flex-wrap gap-2">
                  <Boton onClick={() => mandar({ ...m.reintento, repetir: true })}>Reintentar</Boton>
                  {otras.map((p) => <Boton key={p.id} onClick={() => mandar({ ...m.reintento, repetir: true, con: p.id })}>Probar con {p.nombre.replace(/ \(.*/, '')}</Boton>)}
                </div>
              )}
              {m.imagenes?.map((url) => (
                <ImagenAmpliable key={url} src={`${getApiUrl()}${url}`} alt="Imagen creada por el asistente" className="max-h-80 rounded-lg border border-slate-300 dark:border-slate-600" />
              ))}
              {m.productos?.map((prod) => (
                <TarjetaProductoIA
                  key={prod.id}
                  producto={prod}
                  onSolicitarEscaneo={solicitarEscaneo}
                  onSkuActualizado={(idProd, codPres, sku) => cambiar(m.id, (x) => ({
                    productos: x.productos.map((p) => (p.id !== idProd ? p : { ...p, presentaciones: (p.presentaciones || []).map((pp) => (pp.codTipoPresentacion === codPres ? { ...pp, sku } : pp)) })),
                  }))}
                />
              ))}
              {m.propuestas?.length > 1 && <p className="font-semibold">{m.propuestas.length} cambios para revisar, {m.propuestas.filter((p) => p.estado === 'pendiente').length} sin confirmar</p>}
              {m.propuestas?.map((p, n) => { const Tarjeta = p.datos.tipo === 'ficha' ? TarjetaFichaIA : TarjetaAccionIA; return (
                <Tarjeta
                  key={n}
                  propuesta={p.datos}
                  borrador={p.borrador}
                  estado={p.estado}
                  resultado={p.resultado}
                  categoriasCatalogo={categorias}
                  presentacionesCatalogo={presentaciones}
                  onConfirmada={(resultado) => cambiarPropuesta(m.id, n, { estado: 'confirmada', resultado })}
                  onCancelada={() => cambiarPropuesta(m.id, n, { estado: 'cancelada' })}
                  onSolicitarEscaneo={solicitarEscaneo}
                  onCatalogoCambio={alCambiarCatalogo}
                  onEditar={(b) => guardarBorrador(m.id, n, b)}
                />
              ); })}
              {m.sql && (
                <details className="pt-2 border-t border-slate-200 dark:border-slate-700">
                  <summary className="min-h-[44px] inline-flex items-center gap-1.5 text-sm cursor-pointer text-slate-600 dark:text-slate-400"><Code2 size={14} /> Ver la consulta que hizo</summary>
                  <pre tabIndex={0} className="mt-1 text-xs font-mono bg-slate-100 dark:bg-slate-900 rounded-md p-2.5 overflow-x-auto">{m.sql}</pre>
                </details>
              )}
            </div>
          )))}

          {loading && (
            <div role="status" className="flex items-center gap-2.5 text-slate-600 dark:text-slate-300">
              <Loader2 size={18} className="animate-spin" aria-hidden="true" />
              <span>{pedido.paso}{conAgy && pedido.nro && <span className="block text-sm">Puede tardar un minuto. Podés seguir vendiendo y volver.</span>}</span>
            </div>
          )}
          <div ref={scrollRef} />
        </div>
      </div>

      <div className="shrink-0 p-3 md:p-4">
        <div className="max-w-3xl mx-auto">
          {arrastrando && <p className="mb-2 p-4 rounded-lg border-2 border-dashed border-brand-700 dark:border-brand-300 text-center font-semibold">Soltá los archivos acá</p>}
          <Redactor
            ocupado={loading} conEsfuerzo={conAgy} esfuerzo={esfuerzo} onEsfuerzo={cambiarEsfuerzo}
            archivos={archivos} setArchivos={setArchivos} onMandar={(t, a) => enviar(t, a)} onFrenar={cancelar}
            grabacion={{ grabando, segundos: segundosGrabacion, iniciar: iniciarGrabacion, detener: detenerGrabacion }}
          />
        </div>
      </div>
    </div>
  );
}
