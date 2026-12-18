import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Capacitor } from '@capacitor/core';
import { BarcodeScanner, BarcodeFormat } from '@capacitor-mlkit/barcode-scanning';
import {
  Bot,
  Send,
  User,
  Code2,
  Loader2,
  MessageSquare,
  Mic,
  Square,
  X,
} from 'lucide-react';
import { api } from '../api';
import { reproducirBeepEscaneo } from '../formato';
import BarcodeScannerModal from './BarcodeScannerModal';
import TarjetaAccionIA from './TarjetaAccionIA';
import TarjetaProductoIA from './TarjetaProductoIA';

const SUGERENCIAS = [
  '¿Cuánto está el Voraz 20kg?',
  '¿Cuál fue el total facturado hoy?',
  'Creá Sabrositos perro 1kg a 2500 y 20kg a 38000',
  '¿Cuáles son los 5 productos más vendidos?',
];

const NATIVE_SCAN_FORMATS = [
  BarcodeFormat.Ean13,
  BarcodeFormat.Ean8,
  BarcodeFormat.UpcA,
  BarcodeFormat.UpcE,
  BarcodeFormat.Code128,
  BarcodeFormat.Code39,
  BarcodeFormat.Code93,
  BarcodeFormat.Itf,
  BarcodeFormat.Codabar,
  BarcodeFormat.QrCode,
];

function elegirMimeGrabacion() {
  if (typeof MediaRecorder === 'undefined') return '';
  const opciones = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
  return opciones.find((m) => MediaRecorder.isTypeSupported(m)) || '';
}

function formatearSegundos(seg) {
  const m = Math.floor(seg / 60);
  const s = seg % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

// Asistente de IA (voz y texto) para consultar datos y gestionar productos.
// Ninguna escritura se aplica automáticamente: toda creación, modificación o
// baja requiere confirmación explícita en una tarjeta dentro del chat.
export default function ConsultaIA() {
  const [mensajes, setMensajes] = useState([]);
  const mensajesRef = useRef([]);
  const [pregunta, setPregunta] = useState('');
  const [estadoCarga, setEstadoCarga] = useState(''); // '' | 'transcribiendo' | 'procesando'

  const [categorias, setCategorias] = useState([]);
  const [presentaciones, setPresentaciones] = useState([]);

  // Grabación de voz
  const [grabando, setGrabando] = useState(false);
  const [segundosGrabacion, setSegundosGrabacion] = useState(0);
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);
  const streamRef = useRef(null);
  const cancelarGrabacionRef = useRef(false);
  const timerRef = useRef(null);

  // Escáner de cámara compartido para las tarjetas de acción
  const [scanModalAbierto, setScanModalAbierto] = useState(false);
  const scanCallbackRef = useRef(null);

  const scrollRef = useRef(null);
  const loading = Boolean(estadoCarga);

  const cargarPresentaciones = useCallback(async () => {
    try {
      const pres = await api.get('/api/presentaciones');
      setPresentaciones(Array.isArray(pres) ? pres : []);
    } catch {
      // Se ignora si falla al cargar inicialmente; se reintenta al usar.
    }
  }, []);

  useEffect(() => {
    api
      .get('/api/categorias')
      .then((cats) => setCategorias(Array.isArray(cats) ? cats : []))
      .catch(() => {});
    cargarPresentaciones();
  }, [cargarPresentaciones]);

  useEffect(() => {
    mensajesRef.current = mensajes;
  }, [mensajes]);

  useEffect(() => {
    scrollRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [mensajes, estadoCarga]);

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

  const agregarMensaje = useCallback((msg) => {
    setMensajes((prev) => {
      const next = [...prev, { id: `${Date.now()}-${Math.random()}`, ...msg }];
      mensajesRef.current = next;
      return next;
    });
  }, []);

  const actualizarMensaje = useCallback((id, cambios) => {
    setMensajes((prev) => prev.map((m) => (m.id === id ? { ...m, ...cambios } : m)));
  }, []);

  const enviar = async (textoPregunta, opciones = {}) => {
    const { esVoz = false, yaMostrado = false } = opciones;
    const texto = (textoPregunta ?? pregunta).trim();
    if (!texto || (loading && !yaMostrado)) return;

    const listaBase = yaMostrado ? mensajesRef.current.slice(0, -1) : mensajesRef.current;
    const historial = listaBase
      .filter((m) => !m.error && m.texto && m.texto.trim())
      .slice(-4)
      .map((m) => ({ rol: m.rol, texto: m.texto.trim().slice(0, 500) }));

    if (!yaMostrado) {
      agregarMensaje({ rol: 'user', texto, esVoz });
    }
    setPregunta('');
    setEstadoCarga('procesando');

    try {
      const data = await api.post('/api/ai/asistente', { texto, historial }, 60000);
      agregarMensaje({
        rol: 'ia',
        texto: data.respuesta,
        sql: data.sql || null,
        propuesta: data.propuesta || null,
        productos: Array.isArray(data.productos) ? data.productos : [],
        estadoPropuesta: data.propuesta ? 'pendiente' : null,
        resultadoPropuesta: null,
      });
    } catch (e) {
      agregarMensaje({
        rol: 'ia',
        texto: e.message || 'Ocurrió un error al consultar el asistente.',
        error: true,
      });
    } finally {
      setEstadoCarga('');
    }
  };

  const iniciarGrabacion = async () => {
    if (loading || grabando) return;

    if (window.isSecureContext === false) {
      agregarMensaje({
        rol: 'ia',
        texto: 'El micrófono requiere una conexión segura (HTTPS).',
        error: true,
      });
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      agregarMensaje({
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

        setEstadoCarga('transcribiendo');
        try {
          const res = await api.upload('/api/ai/transcribir', fd, false, 120000);
          const texto = (res.texto || '').trim();
          if (!texto) {
            throw new Error('No se detectó voz en el audio.');
          }
          agregarMensaje({ rol: 'user', texto, esVoz: true });
          await enviar(texto, { esVoz: true, yaMostrado: true });
        } catch (e) {
          setEstadoCarga('');
          agregarMensaje({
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
      agregarMensaje({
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
      if (!Capacitor.isNativePlatform()) {
        scanCallbackRef.current = onCodigo;
        setScanModalAbierto(true);
        return;
      }
      try {
        const { barcodes } = await BarcodeScanner.scan({ formats: NATIVE_SCAN_FORMATS });
        if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
          reproducirBeepEscaneo(true);
          onCodigo(barcodes[0].rawValue);
        }
      } catch (err) {
        if (!/cancel/i.test(err?.message || '')) {
          agregarMensaje({
            rol: 'ia',
            texto: 'No se pudo abrir el escáner de cámara.',
            error: true,
          });
        }
      }
    },
    [agregarMensaje]
  );

  const handleWebScanResult = (codigo) => {
    setScanModalAbierto(false);
    const cb = scanCallbackRef.current;
    scanCallbackRef.current = null;
    if (cb && codigo) {
      reproducirBeepEscaneo(true);
      cb(codigo);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    enviar();
  };

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="px-4 md:px-6 py-4 bg-white dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 shrink-0">
        <h1 className="text-xl md:text-2xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2.5">
          <Bot className="text-brand-700 dark:text-brand-400" size={22} />
          Asistente del POS
        </h1>
        <p className="text-slate-600 dark:text-slate-400 text-xs md:text-sm mt-0.5">
          Consultá datos o dictá altas, cambios y bajas de productos por voz o texto. Todo cambio pide confirmación antes de guardarse.
        </p>
      </div>

      <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-4">
        {mensajes.length === 0 && (
          <div className="surface-card flex flex-col items-center justify-center min-h-[260px] p-6 text-center gap-4">
            <MessageSquare size={36} className="text-slate-400" />
            <div>
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                Consultas y gestión rápida
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Escribí, tocá el micrófono para dictar, o probá con uno de estos ejemplos.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2 max-w-2xl">
              {SUGERENCIAS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => enviar(s)}
                  className="px-3 py-2 rounded-lg text-xs font-medium bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-200 hover:border-brand-700 dark:hover:border-brand-400 hover:bg-brand-50 dark:hover:bg-brand-950/40 transition-colors"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {mensajes.map((m) => (
          <div key={m.id} className={`flex gap-3 ${m.rol === 'user' ? 'justify-end' : 'justify-start'}`}>
            {m.rol === 'ia' && (
              <div className="shrink-0 w-8 h-8 rounded-lg bg-brand-50 dark:bg-brand-950/60 border border-brand-200 dark:border-brand-800 flex items-center justify-center">
                <Bot size={16} className="text-brand-700 dark:text-brand-300" />
              </div>
            )}

            <div
              className={`${
                m.propuesta || (m.productos && m.productos.length > 0)
                  ? 'w-full max-w-xl'
                  : 'max-w-[85%] md:max-w-[75%]'
              } rounded-lg px-4 py-3 text-sm whitespace-pre-wrap leading-relaxed ${
                m.rol === 'user'
                  ? 'bg-brand-700 text-white'
                  : m.error
                  ? 'bg-red-50 dark:bg-red-950/50 border border-red-300 dark:border-red-800 text-red-900 dark:text-red-200'
                  : 'surface-card text-slate-900 dark:text-slate-100'
              }`}
            >
              {m.esVoz && m.rol === 'user' && (
                <div className="flex items-center gap-1 text-[11px] text-white/80 mb-1">
                  <Mic size={11} />
                  <span>Dictado por voz</span>
                </div>
              )}
              {m.texto}

              {m.productos && m.productos.length > 0 && (
                <div className="mt-2.5 space-y-2">
                  {m.productos.map((prod) => (
                    <TarjetaProductoIA
                      key={prod.id}
                      producto={prod}
                      onSolicitarEscaneo={solicitarEscaneo}
                      onSkuActualizado={(idProd, codPres, nuevoSku) =>
                        setMensajes((prev) =>
                          prev.map((msg) =>
                            msg.id !== m.id
                              ? msg
                              : {
                                  ...msg,
                                  productos: (msg.productos || []).map((p) =>
                                    p.id !== idProd
                                      ? p
                                      : {
                                          ...p,
                                          presentaciones: (p.presentaciones || []).map((pp) =>
                                            pp.codTipoPresentacion === codPres
                                              ? { ...pp, sku: nuevoSku }
                                              : pp
                                          ),
                                        }
                                  ),
                                }
                          )
                        )
                      }
                    />
                  ))}
                </div>
              )}

              {m.propuesta && (
                <TarjetaAccionIA
                  propuesta={m.propuesta}
                  estado={m.estadoPropuesta}
                  resultado={m.resultadoPropuesta}
                  categoriasCatalogo={categorias}
                  presentacionesCatalogo={presentaciones}
                  onConfirmada={(resultado) =>
                    actualizarMensaje(m.id, {
                      estadoPropuesta: 'confirmada',
                      resultadoPropuesta: resultado,
                    })
                  }
                  onCancelada={() =>
                    actualizarMensaje(m.id, { estadoPropuesta: 'cancelada' })
                  }
                  onSolicitarEscaneo={solicitarEscaneo}
                  onPresentacionCreada={cargarPresentaciones}
                />
              )}

              {m.sql && (
                <details className="mt-2.5 pt-2 border-t border-slate-200 dark:border-slate-700">
                  <summary className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 cursor-pointer hover:text-slate-900 dark:hover:text-slate-200">
                    <Code2 size={13} /> Ver consulta SQL generada
                  </summary>
                  <pre className="mt-2 text-[11px] font-mono text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md p-2.5 overflow-x-auto">
                    {m.sql}
                  </pre>
                </details>
              )}
            </div>

            {m.rol === 'user' && (
              <div className="shrink-0 w-8 h-8 rounded-lg bg-slate-200 dark:bg-slate-700 flex items-center justify-center">
                <User size={16} className="text-slate-700 dark:text-slate-200" />
              </div>
            )}
          </div>
        ))}

        {loading && (
          <div className="flex gap-3 justify-start">
            <div className="shrink-0 w-8 h-8 rounded-lg bg-brand-50 dark:bg-brand-950/60 border border-brand-200 dark:border-brand-800 flex items-center justify-center">
              <Bot size={16} className="text-brand-700 dark:text-brand-300" />
            </div>
            <div className="surface-card px-4 py-2.5 flex items-center gap-2 text-slate-600 dark:text-slate-300 text-sm">
              <Loader2 size={15} className="animate-spin text-brand-700 dark:text-brand-400" />
              {estadoCarga === 'transcribiendo'
                ? 'Transcribiendo audio (la primera vez puede demorar unos segundos)...'
                : 'Procesando pedido...'}
            </div>
          </div>
        )}
        <div ref={scrollRef} />
      </div>

      <form
        onSubmit={handleSubmit}
        className="p-3 md:p-4 bg-white dark:bg-slate-800 border-t border-slate-200 dark:border-slate-700 shrink-0"
      >
        {grabando ? (
          <div className="flex items-center justify-between gap-2 h-11 px-3 rounded-lg border-2 border-red-600 dark:border-red-500 bg-red-50 dark:bg-red-950/40">
            <div className="flex items-center gap-2.5 text-sm font-medium text-red-800 dark:text-red-200">
              <span className="w-2.5 h-2.5 rounded-full bg-red-600 animate-pulse" />
              <span>Grabando</span>
              <span className="font-mono text-xs tabular-nums">{formatearSegundos(segundosGrabacion)}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => detenerGrabacion(true)}
                className="btn-secondary h-8 px-2.5 text-xs inline-flex items-center gap-1"
              >
                <X size={14} />
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => detenerGrabacion(false)}
                className="btn-danger h-8 px-3 text-xs inline-flex items-center gap-1.5"
              >
                <Square size={12} fill="currentColor" />
                Enviar audio
              </button>
            </div>
          </div>
        ) : (
          <div className="flex gap-2">
            <input
              type="text"
              value={pregunta}
              onChange={(e) => setPregunta(e.target.value)}
              placeholder="Escribí una consulta o pedido, o grabá un audio…"
              disabled={loading}
              className="input-base h-11 flex-1"
            />
            <button
              type="button"
              onClick={iniciarGrabacion}
              disabled={loading}
              aria-label="Grabar audio"
              title="Dictar pedido por voz"
              className="shrink-0 h-11 w-11 btn-secondary flex items-center justify-center"
            >
              <Mic size={18} />
            </button>
            <button
              type="submit"
              disabled={loading || !pregunta.trim()}
              aria-label="Enviar"
              className="shrink-0 h-11 px-4 btn-brand flex items-center justify-center gap-2 text-sm"
            >
              <Send size={17} />
              <span className="hidden sm:inline">Enviar</span>
            </button>
          </div>
        )}
      </form>

      {scanModalAbierto && (
        <BarcodeScannerModal
          onScan={handleWebScanResult}
          onClose={() => {
            setScanModalAbierto(false);
            scanCallbackRef.current = null;
          }}
        />
      )}
    </div>
  );
}
