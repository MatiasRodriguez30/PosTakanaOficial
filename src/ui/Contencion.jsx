import React from 'react';
import { AlertTriangle } from 'lucide-react';

// Si una pantalla falla, falla sola: el resto de la app sigue y el ticket queda guardado.
export default class Contencion extends React.Component {
  state = { error: null };

  static getDerivedStateFromError(error) { return { error }; }

  componentDidCatch(error, info) { console.error('Falló una pantalla', error, info?.componentStack); }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="flex-1 min-h-[60vh] flex flex-col items-center justify-center text-center gap-3 p-6">
        <AlertTriangle size={34} strokeWidth={1.5} aria-hidden="true" />
        <p className="text-lg font-semibold">Esta pantalla tuvo un problema</p>
        <p className="max-w-sm">Lo que tenías en el ticket está guardado. Volvé a cargar para seguir.</p>
        <button type="button" onClick={() => window.location.reload()} className="boton btn-brand">Volver a cargar</button>
      </div>
    );
  }
}
