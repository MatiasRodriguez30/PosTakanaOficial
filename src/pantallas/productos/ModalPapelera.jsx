import React, { useEffect, useState } from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import { api } from '../../api';
import { formatearFechaHora } from '../../formato';
import { avisar, Boton, Cargando, Hoja, MensajeError, Vacio } from '../../ui';

export default function ModalPapelera({ abierta, onCerrar, onRestaurado, soloLectura = false }) {
  const [bajas, setBajas] = useState([]);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const [restaurandoId, setRestaurandoId] = useState(null);

  const cargar = async () => {
    setCargando(true);
    setError('');
    try {
      const lista = await api.get('/api/productos/bajas');
      setBajas(Array.isArray(lista) ? lista : []);
    } catch (e) {
      setError(e.message || 'No se pudo cargar la papelera.');
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    if (abierta) cargar();
  }, [abierta]);

  const restaurar = async (prod) => {
    setRestaurandoId(prod.id);
    try {
      await api.post(`/api/productos/${prod.id}/restaurar`, {});
      setBajas((prev) => prev.filter((p) => p.id !== prod.id));
      await onRestaurado();
      avisar(`«${prod.nombre}» restaurado`);
    } catch (e) {
      avisar.error(e.message || 'No se pudo restaurar el producto.');
    } finally {
      setRestaurandoId(null);
    }
  };

  return (
    <Hoja
      abierta={abierta}
      onCerrar={onCerrar}
      titulo="Papelera de productos"
      costado
      ancho="32rem"
      pie={<Boton onClick={onCerrar}>Cerrar</Boton>}
    >
      {cargando ? (
        <Cargando texto="Buscando productos dados de baja…" />
      ) : error ? (
        <MensajeError onReintentar={cargar}>{error}</MensajeError>
      ) : bajas.length === 0 ? (
        <Vacio icono={Trash2} titulo="La papelera está vacía">
          Cuando des de baja un producto aparece acá para que puedas recuperarlo en cualquier
          momento.
        </Vacio>
      ) : (
        <ul className="divide-y divide-slate-200 dark:divide-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden">
          {bajas.map((prod) => (
            <li
              key={prod.id}
              className="flex items-center justify-between gap-3 px-3.5 py-3 bg-white dark:bg-slate-900/40"
            >
              <div className="min-w-0 flex-1">
                <p className="font-semibold [overflow-wrap:anywhere]">{prod.nombre}</p>
                {prod.fechaBajaProducto && (
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Baja: {formatearFechaHora(prod.fechaBajaProducto)}
                  </p>
                )}
              </div>
              <Boton
                variante="secundario"
                icono={RotateCcw}
                ocupado={restaurandoId === prod.id}
                disabled={soloLectura || restaurandoId !== null}
                onClick={() => restaurar(prod)}
                className="!min-h-[40px] !px-3 text-sm shrink-0"
              >
                Restaurar
              </Boton>
            </li>
          ))}
        </ul>
      )}
    </Hoja>
  );
}
