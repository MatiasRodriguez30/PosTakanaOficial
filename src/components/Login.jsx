import React, { useContext, useEffect, useRef, useState } from 'react';
import { AlertCircle, Eye, EyeOff, Lock, Moon, Sun, WifiOff } from 'lucide-react';
import { AuthContext } from '../context/AuthContext';
import { Sabueso } from '../ui/Logo';

const CLAVE_ULTIMO_USUARIO = 'TAKANA_ULTIMO_USUARIO';

export function saludoPorHora(hora = new Date().getHours()) {
  if (hora >= 5 && hora < 12) return 'Buen día';
  if (hora >= 12 && hora < 20) return 'Buenas tardes';
  return 'Buenas noches';
}

function leerUltimoUsuario() {
  try {
    return (localStorage.getItem(CLAVE_ULTIMO_USUARIO) || '').trim();
  } catch {
    return '';
  }
}

function guardarUltimoUsuario(usuario) {
  const limpio = String(usuario || '').trim();
  if (!limpio) return;
  try {
    localStorage.setItem(CLAVE_ULTIMO_USUARIO, limpio);
  } catch {
    // Modo privado estricto: ignorar
  }
}

function clasificarErrorLogin(err) {
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  if (err?.sinConexion || offline) {
    return {
      tipo: 'conexion',
      texto:
        'Sin conexión con el servidor. Revisá internet o si el servidor está prendido e intentá de nuevo.',
    };
  }
  if (err?.status === 401 || err?.status === 403) {
    return {
      tipo: 'credenciales',
      texto: err?.message || 'Usuario o contraseña incorrectos.',
    };
  }
  return {
    tipo: 'credenciales',
    texto: err?.message || 'No se pudo iniciar sesión. Revisá tus datos e intentá de nuevo.',
  };
}

const Login = ({ temaOscuro, onAlternarTema }) => {
  const { login } = useContext(AuthContext);
  const [usuarioRecordado] = useState(leerUltimoUsuario);
  const [username, setUsername] = useState(usuarioRecordado);
  const [password, setPassword] = useState('');
  const [mostrarClave, setMostrarClave] = useState(false);
  const [bloqMayus, setBloqMayus] = useState(false);
  const [focoCampo, setFocoCampo] = useState(null); // 'usuario' | 'clave' | null
  const [error, setError] = useState(null); // { tipo: 'conexion' | 'credenciales', texto: string } | null
  const [isLoading, setIsLoading] = useState(false);

  const passwordRef = useRef(null);

  // Si ya había un usuario recordado en el equipo, enfocar directo la contraseña.
  useEffect(() => {
    if (usuarioRecordado && passwordRef.current) {
      passwordRef.current.focus();
    }
  }, [usuarioRecordado]);

  const actualizarBloqMayus = (e) => {
    if (typeof e?.getModifierState === 'function') {
      setBloqMayus(e.getModifierState('CapsLock'));
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);
    try {
      await login(username, password);
      guardarUltimoUsuario(username);
    } catch (err) {
      setError(clasificarErrorLogin(err));
    } finally {
      setIsLoading(false);
    }
  };

  const estadoSabueso = error
    ? 'error'
    : focoCampo === 'clave'
      ? mostrarClave
        ? 'espiando'
        : 'clave'
      : focoCampo === 'usuario'
        ? 'usuario'
        : 'reposo';

  const miradaX = Math.min(username.length, 18) / 9 - 1;
  const saludo = saludoPorHora();

  return (
    <div className="min-h-dvh flex flex-col lg:flex-row [@media(min-width:840px)_and_(orientation:landscape)]:flex-row bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 relative">
      {onAlternarTema && (
        <button
          type="button"
          onClick={onAlternarTema}
          aria-label={temaOscuro ? 'Cambiar a tema claro' : 'Cambiar a modo oscuro'}
          className="fixed top-4 right-4 z-20 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-md bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
        >
          {temaOscuro ? <Sun size={19} aria-hidden="true" /> : <Moon size={19} aria-hidden="true" />}
        </button>
      )}

      {/* Panel del sabueso: mitad izquierda en PC/tablet acostada; tercio superior en celular/tablet parada */}
      <div
        aria-hidden="true"
        className="relative shrink-0 overflow-hidden bg-etiqueta-400 dark:bg-etiqueta-500 flex items-end justify-center h-[28dvh] min-h-[148px] max-h-[260px] md:h-[33dvh] md:min-h-[260px] md:max-h-[410px] [@media(max-height:560px)]:h-[84px] [@media(max-height:560px)]:min-h-[76px] lg:h-auto lg:min-h-dvh lg:max-h-none lg:w-1/2 [@media(min-width:840px)_and_(orientation:landscape)]:h-auto [@media(min-width:840px)_and_(orientation:landscape)]:min-h-dvh [@media(min-width:840px)_and_(orientation:landscape)]:max-h-none [@media(min-width:840px)_and_(orientation:landscape)]:w-1/2"
      >
        <Sabueso
          estado={estadoSabueso}
          miradaX={miradaX}
          miradaY={0.4}
          className="w-[250px] sm:w-[300px] md:w-[460px] [@media(min-width:840px)_and_(max-width:1023px)_and_(orientation:landscape)]:w-[min(90%,520px)] lg:w-[min(92%,740px)] xl:w-[min(92%,840px)] [@media(max-height:560px)]:w-[112px] h-auto block translate-y-[12%]"
        />
      </div>

      {/* Panel del formulario: limpio, grande y directo, sin tarjeta */}
      <main className="flex-1 flex flex-col justify-center px-6 py-6 sm:px-10 md:px-14 lg:px-16 xl:px-24 [@media(max-height:560px)]:py-3">
        <div className="w-full max-w-md mx-auto">
          <header className="mb-6 md:mb-8 [@media(max-height:560px)]:mb-3">
            <p className="text-sm md:text-base font-semibold text-brand-700 dark:text-etiqueta-400">
              {saludo}
            </p>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-slate-50 mt-0.5 [@media(max-height:560px)]:text-2xl">
              Takana
            </h1>
            <p className="text-slate-600 dark:text-slate-400 text-base mt-1 [@media(max-height:560px)]:text-sm [@media(max-height:560px)]:mt-0">
              Ventas del negocio
            </p>
          </header>

          <form onSubmit={handleLogin} className="space-y-4 md:space-y-5 [@media(max-height:560px)]:space-y-3">
            <div>
              <label
                htmlFor="login-usuario"
                className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5"
              >
                Usuario
              </label>
              <input
                id="login-usuario"
                type="text"
                required
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck="false"
                value={username}
                onFocus={() => setFocoCampo('usuario')}
                onBlur={() => setFocoCampo((prev) => (prev === 'usuario' ? null : prev))}
                onChange={(e) => {
                  setUsername(e.target.value);
                  if (error) setError(null);
                }}
                className="input-base h-12 md:h-[52px] text-base"
                placeholder="Ingresá tu usuario"
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5"
              >
                Contraseña
              </label>
              <div className="relative">
                <input
                  ref={passwordRef}
                  id="login-password"
                  type={mostrarClave ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onFocus={(e) => {
                    setFocoCampo('clave');
                    actualizarBloqMayus(e);
                  }}
                  onBlur={() => {
                    setFocoCampo((prev) => (prev === 'clave' ? null : prev));
                    setBloqMayus(false);
                  }}
                  onKeyDown={actualizarBloqMayus}
                  onKeyUp={actualizarBloqMayus}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError(null);
                  }}
                  className="input-base h-12 md:h-[52px] pr-12 text-base"
                  placeholder="••••••••"
                />
                <button
                  type="button"
                  aria-label={mostrarClave ? 'Ocultar clave' : 'Ver clave'}
                  aria-pressed={mostrarClave}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setMostrarClave((v) => !v)}
                  className="absolute right-0.5 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  {mostrarClave ? (
                    <EyeOff size={19} aria-hidden="true" />
                  ) : (
                    <Eye size={19} aria-hidden="true" />
                  )}
                </button>
              </div>
              {bloqMayus && (
                <p
                  role="status"
                  className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-etiqueta-300"
                >
                  <Lock size={13} aria-hidden="true" />
                  <span>Bloq Mayús activado</span>
                </p>
              )}
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 text-red-900 dark:text-red-100 text-sm font-medium bg-red-50 dark:bg-red-950/60 px-3.5 py-3 rounded-md border border-red-700/50 dark:border-red-400/60"
              >
                {error.tipo === 'conexion' ? (
                  <WifiOff size={18} className="shrink-0 mt-0.5" aria-hidden="true" />
                ) : (
                  <AlertCircle size={18} className="shrink-0 mt-0.5" aria-hidden="true" />
                )}
                <span>{error.texto}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isLoading}
              className="w-full min-h-[52px] text-base btn-brand mt-2"
            >
              {isLoading ? 'Conectando...' : 'Entrar'}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
};

export default Login;
