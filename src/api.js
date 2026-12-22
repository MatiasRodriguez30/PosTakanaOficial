// La dirección de la API sale sólo de VITE_API_URL, que se fija al compilar
// (en Vercel, en las variables del proyecto). Antes se podía cambiar desde el
// login y quedaba guardada en el navegador, pisando la variable: se borra ese
// valor viejo para que nadie siga apuntando a un servidor desactualizado.
try {
  localStorage.removeItem('TAKANA_API_URL');
} catch {
  // Sin acceso a localStorage (modo privado estricto): no hay nada que limpiar.
}

const API_URL_ENV = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');

export const getApiUrl = () => {
  if (API_URL_ENV) return API_URL_ENV;

  // Sin variable (desarrollo): desde el propio equipo, directo al backend local.
  const { hostname } = window.location;
  if (hostname === 'localhost' || hostname === '127.0.0.1') return 'http://localhost:8000';

  // Acceso remoto en desarrollo (red local o túnel): mismo origen.
  // El servidor de desarrollo de Vite reenvía /api y /static al backend (ver vite.config.js).
  return '';
};

// Obtener el token de autorización
const getHeaders = (isMultipart = false) => {
  const token = localStorage.getItem('TAKANA_TOKEN');
  const headers = {};
  
  if (!isMultipart) {
    headers['Content-Type'] = 'application/json';
  }
  
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  
  return headers;
};

// Convierte detail de FastAPI (string, array de errores 422 u objeto) en texto legible
const formatearDetalleError = (detail) => {
  if (!detail) return '';
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((item) => {
        if (typeof item === 'string') return item;
        if (item && typeof item === 'object') {
          const campo = Array.isArray(item.loc) ? item.loc[item.loc.length - 1] : null;
          const msg = item.msg || item.message || '';
          return campo && msg ? `${campo}: ${msg}` : msg || JSON.stringify(item);
        }
        return String(item);
      })
      .filter(Boolean)
      .join('; ');
  }
  if (typeof detail === 'object') return detail.msg || detail.message || JSON.stringify(detail);
  return String(detail);
};

// Manejo centralizado de respuestas y errores
const handleResponse = async (response) => {
  if (response.status === 401) {
    // Si la sesión expira o el token es inválido, cerramos sesión
    localStorage.removeItem('TAKANA_TOKEN');
    localStorage.removeItem('TAKANA_USER_ROL');
    localStorage.removeItem('TAKANA_USERNAME');
    // Si no estamos ya en la pantalla de login, redirigimos recargando
    if (!window.location.hash.includes('login')) {
      window.dispatchEvent(new Event('auth-expired'));
    }
  }

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const errorMsg = formatearDetalleError(data?.detail) || 'Ha ocurrido un error en la solicitud';
    const error = new Error(errorMsg);
    error.status = response.status;
    // 5xx: el servidor está caído o no puede trabajar (túnel, base, etc.).
    error.sinConexion = response.status >= 500;
    throw error;
  }

  return data;
};

// Sin respuesta en este tiempo se trata como "sin conexión" (no deja el cobro colgado).
const TIEMPO_MAXIMO_MS = 15000;

// fetch que convierte los fallos de red (sin internet, servidor apagado,
// demora excesiva) en un error con sinConexion = true.
const pedir = async (endpoint, opciones, timeoutMs = TIEMPO_MAXIMO_MS) => {
  const control = new AbortController();
  const reloj = setTimeout(() => control.abort(), timeoutMs);
  let response;
  try {
    response = await fetch(`${getApiUrl()}${endpoint}`, { ...opciones, signal: control.signal });
  } catch (e) {
    const error = new Error(
      e?.name === 'AbortError'
        ? 'La solicitud tardó demasiado en responder'
        : 'Sin conexión con el servidor'
    );
    error.sinConexion = true;
    throw error;
  } finally {
    clearTimeout(reloj);
  }
  return handleResponse(response);
};

export const api = {
  get: (endpoint, timeoutMs) => pedir(endpoint, { method: 'GET', headers: getHeaders() }, timeoutMs),

  post: (endpoint, body, timeoutMs) =>
    pedir(endpoint, { method: 'POST', headers: getHeaders(), body: JSON.stringify(body) }, timeoutMs),

  put: (endpoint, body, timeoutMs) =>
    pedir(endpoint, { method: 'PUT', headers: getHeaders(), body: JSON.stringify(body) }, timeoutMs),

  patch: (endpoint, body, timeoutMs) =>
    pedir(endpoint, { method: 'PATCH', headers: getHeaders(), body: JSON.stringify(body) }, timeoutMs),

  delete: (endpoint, timeoutMs) => pedir(endpoint, { method: 'DELETE', headers: getHeaders() }, timeoutMs),

  // Método especial para enviar formularios con subidas de archivos (multipart/form-data).
  // Sin Content-Type para que el navegador lo ponga con el boundary correcto.
  upload: (endpoint, formData, isPut = false, timeoutMs) =>
    pedir(endpoint, { method: isPut ? 'PUT' : 'POST', headers: getHeaders(true), body: formData }, timeoutMs)
};
