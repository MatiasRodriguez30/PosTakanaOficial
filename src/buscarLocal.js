// Búsqueda local instantánea sobre el catálogo de productos y presentaciones.
// Sin acentos ni mayúsculas, multi-palabra en cualquier orden, prefijos,
// tolerante a 1 error de tipeo en palabras de 4+ letras, códigos de barras
// exactos y tamaños ("dogui 15", "gato 1kg").

const DIACRITICOS_RE = /[\u0300-\u036f]/g;
const SEPARADORES_RE = /[^a-z0-9.,]+/g;
const TAMANO_JUNTO_RE = /^(\d+(?:[.,]\d+)?)(kg|g|gr|l|lt|ml|u|unid)$/;
const UNIDADES_SUELTAS_RE = /^(kg|g|gr|l|lt|ml)$/;
const SOLO_NUM_RE = /^\d+(?:[.,]\d+)?$/;

export const normalizarTexto = (texto) =>
  String(texto ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(DIACRITICOS_RE, '')
    .trim();

const normalizarNumeroTexto = (t) => t.replace(',', '.');

// Extrae tokens normalizados de una cadena. Para tamaños como "15Kg" o "1,5 kg"
// genera tanto la forma compacta ("15kg", "1.5kg") como el número ("15", "1.5").
const tokenizarTexto = (texto) => {
  const norm = normalizarTexto(texto);
  if (!norm) return [];
  const crudos = norm.split(SEPARADORES_RE).filter(Boolean);
  const tokens = [];
  for (let i = 0; i < crudos.length; i += 1) {
    const t = crudos[i];
    const tDot = normalizarNumeroTexto(t);
    tokens.push(tDot);

    const m = TAMANO_JUNTO_RE.exec(tDot);
    if (m) {
      tokens.push(m[1]);
      if (m[2] === 'gr') tokens.push(`${m[1]}g`);
      if (m[2] === 'lt') tokens.push(`${m[1]}l`);
    } else if (SOLO_NUM_RE.test(tDot) && i + 1 < crudos.length && UNIDADES_SUELTAS_RE.test(crudos[i + 1])) {
      const u = crudos[i + 1] === 'gr' ? 'g' : crudos[i + 1] === 'lt' ? 'l' : crudos[i + 1];
      tokens.push(`${tDot}${u}`);
    }
  }
  return tokens;
};

// Tokeniza la consulta uniendo número + unidad separados ("gato 1 kg" -> ["gato", "1kg"])
const tokenizarConsulta = (texto) => {
  const norm = normalizarTexto(texto);
  if (!norm) return [];
  const crudos = norm.split(SEPARADORES_RE).filter(Boolean);
  const tokens = [];
  for (let i = 0; i < crudos.length; i += 1) {
    const t = normalizarNumeroTexto(crudos[i]);
    if (SOLO_NUM_RE.test(t) && i + 1 < crudos.length && UNIDADES_SUELTAS_RE.test(crudos[i + 1])) {
      const u = crudos[i + 1] === 'gr' ? 'g' : crudos[i + 1] === 'lt' ? 'l' : crudos[i + 1];
      tokens.push(`${t}${u}`);
      i += 1;
    } else {
      const m = TAMANO_JUNTO_RE.exec(t);
      if (m && (m[2] === 'gr' || m[2] === 'lt')) {
        tokens.push(`${m[1]}${m[2] === 'gr' ? 'g' : 'l'}`);
      } else {
        tokens.push(t);
      }
    }
  }
  return tokens;
};

// Distancia de edición (Damerau-Levenshtein) <= 1 en O(L) sin reservar matrices.
// Acepta 1 sustitución, 1 inserción, 1 borrado o 1 transposición adyacente.
const esDistanciaUno = (a, b) => {
  const la = a.length;
  const lb = b.length;
  const diff = la - lb;
  if (diff > 1 || diff < -1) return false;

  if (diff === 0) {
    let i = 0;
    while (i < la && a.charCodeAt(i) === b.charCodeAt(i)) i += 1;
    if (i === la) return true;
    // Transposición adyacente ("dgoui" vs "dogui")
    if (
      i + 1 < la &&
      a.charCodeAt(i) === b.charCodeAt(i + 1) &&
      a.charCodeAt(i + 1) === b.charCodeAt(i)
    ) {
      let j = i + 2;
      while (j < la && a.charCodeAt(j) === b.charCodeAt(j)) j += 1;
      return j === la;
    }
    // Una sustitución ("dogux" vs "dogui")
    let j = i + 1;
    while (j < la && a.charCodeAt(j) === b.charCodeAt(j)) j += 1;
    return j === la;
  }

  // Diferencia de 1 caracter: inserción o borrado
  const corta = diff < 0 ? a : b;
  const larga = diff < 0 ? b : a;
  let i = 0;
  const lc = corta.length;
  while (i < lc && corta.charCodeAt(i) === larga.charCodeAt(i)) i += 1;
  while (i < lc && corta.charCodeAt(i) === larga.charCodeAt(i + 1)) i += 1;
  return i === lc;
};

// Coincidencia tolerante a 1 error de tipeo también sobre prefijos (ej. "sabrs" en "sabrosito")
const coincideConTipeo = (token, palabra) => {
  if (token.length < 4 || palabra.length < 3) return false;
  if (esDistanciaUno(token, palabra)) return true;
  if (palabra.length > token.length) {
    if (esDistanciaUno(token, palabra.slice(0, token.length))) return true;
    if (esDistanciaUno(token, palabra.slice(0, token.length + 1))) return true;
  }
  return false;
};

const nombrePresentacion = (pres) =>
  pres?.tipo_presentacion?.nombreTipoPresentacion ||
  pres?.nombreTipoPresentacion ||
  pres?.nombrePresentacion ||
  pres?.presentacion ||
  '';

// Caché débil por referencia del array de productos para que teclear letra a letra sea < 1 ms
const cacheIndice = new WeakMap();

const construirIndice = (productos) => {
  const entradas = new Array(productos.length);
  const mapaSku = new Map();

  for (let i = 0; i < productos.length; i += 1) {
    const producto = productos[i];
    const nombreNorm = normalizarTexto(producto.nombre);
    const nombreTokens = tokenizarTexto(producto.nombre);

    const extraPartes = [];
    if (producto.descripcion) extraPartes.push(producto.descripcion);
    const cats = producto.categorias_asociadas || [];
    const catIds = new Set();
    for (let c = 0; c < cats.length; c += 1) {
      const cat = cats[c];
      if (cat?.codCategoria != null) catIds.add(String(cat.codCategoria));
      if (cat?.nombreCategoria) extraPartes.push(cat.nombreCategoria);
    }
    const extraTokens = extraPartes.length ? tokenizarTexto(extraPartes.join(' ')) : [];

    const presLista = producto.presentaciones || [];
    const presentaciones = new Array(presLista.length);
    for (let j = 0; j < presLista.length; j += 1) {
      const pres = presLista[j];
      const sku = pres?.sku ? String(pres.sku).trim() : '';
      const skuLower = sku.toLowerCase();
      if (skuLower && !mapaSku.has(skuLower)) {
        mapaSku.set(skuLower, { producto, presentacion: pres });
      }
      const pTokens = tokenizarTexto(nombrePresentacion(pres));
      if (skuLower) pTokens.push(skuLower);
      presentaciones[j] = {
        presentacion: pres,
        skuLower,
        tokens: pTokens,
      };
    }

    entradas[i] = {
      producto,
      nombreNorm,
      nombreTokens,
      extraTokens,
      catIds,
      presentaciones,
    };
  }

  return { entradas, mapaSku };
};

const obtenerIndice = (productos) => {
  if (!Array.isArray(productos)) return { entradas: [], mapaSku: new Map() };
  let indice = cacheIndice.get(productos);
  if (!indice) {
    indice = construirIndice(productos);
    cacheIndice.set(productos, indice);
  }
  return indice;
};

export function buscarPorCodigo(productos, codigo) {
  const limpio = String(codigo ?? '').trim().toLowerCase();
  if (!limpio || !Array.isArray(productos) || productos.length === 0) return null;
  const { mapaSku } = obtenerIndice(productos);
  return mapaSku.get(limpio) || null;
}

const puntuarTokenEnPalabras = (token, palabras, permitirTipeo) => {
  let mejor = 0;
  for (let i = 0; i < palabras.length; i += 1) {
    const w = palabras[i];
    if (w === token) {
      const pts = i === 0 ? 65 : 50;
      if (pts > mejor) mejor = pts;
      if (mejor === 65) return mejor;
    } else if (w.startsWith(token)) {
      const pts = i === 0 ? 45 : 35;
      if (pts > mejor) mejor = pts;
    } else if (token.length >= 3 && w.includes(token)) {
      if (20 > mejor) mejor = 20;
    } else if (permitirTipeo && coincideConTipeo(token, w)) {
      if (15 > mejor) mejor = 15;
    }
  }
  return mejor;
};

const puntuarTokenEnPresentacion = (token, presTokens, permitirTipeo) => {
  let mejor = 0;
  for (let i = 0; i < presTokens.length; i += 1) {
    const w = presTokens[i];
    if (w === token) return 45;
    if (w.startsWith(token)) {
      if (32 > mejor) mejor = 32;
    } else if (permitirTipeo && coincideConTipeo(token, w)) {
      if (14 > mejor) mejor = 14;
    }
  }
  return mejor;
};

export function buscar(productos, texto, { categoria = null, limite = null } = {}) {
  if (!Array.isArray(productos) || productos.length === 0) return [];

  const { entradas, mapaSku } = obtenerIndice(productos);
  const filtroCat = categoria !== null && categoria !== undefined && categoria !== '' ? String(categoria) : null;
  const textoCrudo = String(texto ?? '').trim();

  // Sin texto: devuelve los productos (filtrados por categoría si aplica)
  if (!textoCrudo) {
    const sinTexto = [];
    for (let i = 0; i < entradas.length; i += 1) {
      const e = entradas[i];
      if (filtroCat && !e.catIds.has(filtroCat)) continue;
      sinTexto.push({ producto: e.producto, presentacion: null, puntaje: 0 });
      if (limite && limite > 0 && sinTexto.length >= limite) break;
    }
    return sinTexto;
  }

  // Atajo O(1) por código de barras exacto
  const codigoExacto = mapaSku.get(textoCrudo.toLowerCase());
  if (codigoExacto) {
    const cumpleCat =
      !filtroCat ||
      (codigoExacto.producto.categorias_asociadas || []).some(
        (c) => String(c.codCategoria) === filtroCat
      );
    if (cumpleCat) {
      return [{ producto: codigoExacto.producto, presentacion: codigoExacto.presentacion, puntaje: 1000 }];
    }
  }

  const consultaNorm = normalizarTexto(textoCrudo);
  const tokens = tokenizarConsulta(textoCrudo);
  if (tokens.length === 0) return [];

  const resultados = [];

  for (let i = 0; i < entradas.length; i += 1) {
    const e = entradas[i];
    if (filtroCat && !e.catIds.has(filtroCat)) continue;

    let puntajeTotal = 0;
    let coincideTodo = true;
    let mejorPresentacion = null;
    let mejorPuntajePres = 0;

    // Acumulador por presentación para elegir la que mejor calce si hay varios tokens de tamaño
    const puntajesPres = e.presentaciones.length > 0 ? new Array(e.presentaciones.length).fill(0) : null;

    for (let t = 0; t < tokens.length; t += 1) {
      const token = tokens[t];
      const permitirTipeo = token.length >= 4 && !SOLO_NUM_RE.test(token);

      const ptsNombre = puntuarTokenEnPalabras(token, e.nombreTokens, permitirTipeo);
      const ptsExtra = ptsNombre >= 35 ? 0 : Math.floor(puntuarTokenEnPalabras(token, e.extraTokens, permitirTipeo) * 0.45);

      let ptsPresMax = 0;
      if (puntajesPres) {
        for (let p = 0; p < e.presentaciones.length; p += 1) {
          const ptsP = puntuarTokenEnPresentacion(token, e.presentaciones[p].tokens, permitirTipeo);
          if (ptsP > 0) {
            puntajesPres[p] += ptsP;
            if (ptsP > ptsPresMax) ptsPresMax = ptsP;
          }
        }
      }

      const mejorDelToken = Math.max(ptsNombre, ptsExtra, ptsPresMax);
      if (mejorDelToken === 0) {
        coincideTodo = false;
        break;
      }
      puntajeTotal += mejorDelToken;
    }

    if (!coincideTodo) continue;

    // Bonus si el nombre completo coincide exactamente o arranca con la consulta
    if (e.nombreNorm === consultaNorm) {
      puntajeTotal += 200;
    } else if (e.nombreNorm.startsWith(consultaNorm)) {
      puntajeTotal += 100;
    }

    if (puntajesPres) {
      for (let p = 0; p < puntajesPres.length; p += 1) {
        if (puntajesPres[p] > mejorPuntajePres) {
          mejorPuntajePres = puntajesPres[p];
          mejorPresentacion = e.presentaciones[p].presentacion;
        }
      }
    }

    resultados.push({
      producto: e.producto,
      presentacion: mejorPresentacion,
      puntaje: puntajeTotal,
    });
  }

  resultados.sort((a, b) => {
    if (b.puntaje !== a.puntaje) return b.puntaje - a.puntaje;
    return (a.producto.nombre || '').localeCompare(b.producto.nombre || '', 'es-AR');
  });

  if (limite && limite > 0 && resultados.length > limite) {
    return resultados.slice(0, limite);
  }
  return resultados;
}
