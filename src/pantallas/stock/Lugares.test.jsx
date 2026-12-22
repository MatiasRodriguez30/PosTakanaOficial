import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import Stock from '../Stock';
import HojaAdminLugares from './HojaAdminLugares';
import HojaFotosLugar from './HojaFotosLugar';
import {
  CLAVE_ULTIMO_LUGAR,
  esDatoViejo,
  estaSoloEnOtroLugar,
  formatearVisto,
} from './helpersLugares';
import { api } from '../../api';
import { AuthContext } from '../../context/AuthContext';
import { ModulosContext } from '../../context/ModulosContext';

vi.mock('../../api', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
    upload: vi.fn(),
  },
  getApiUrl: () => 'http://localhost:8000',
}));

vi.mock('../../catalogo', () => ({
  useCatalogo: () => ({
    productos: [
      {
        id: 10,
        nombre: 'Dogui Adultos',
        presentaciones: [
          {
            id: 101,
            sku: '779100',
            tipo_presentacion: { nombreTipoPresentacion: '15kg' },
          },
          {
            id: 102,
            sku: '779101',
            tipo_presentacion: { nombreTipoPresentacion: '1kg' },
          },
        ],
      },
    ],
    categorias: [],
    presentaciones: [],
    mediosPago: [],
    cargando: false,
    desactualizado: false,
    refrescar: vi.fn(),
  }),
}));

const LUGARES_BASE = [
  { codLugar: 1, nombre: 'Negocio', vende: true, orden: 0 },
  { codLugar: 2, nombre: 'Casa', vende: false, orden: 1 },
];

const STOCK_BASE = [
  {
    idProductoTipoPresentacion: 101,
    idProducto: 10,
    producto: 'Dogui Adultos',
    presentacion: '15kg',
    sku: '779100',
    stock: 4,
    stockMinimo: 2,
    falta: false,
  },
  {
    idProductoTipoPresentacion: 201,
    idProducto: 20,
    producto: 'Sabrosito Gato',
    presentacion: '10kg',
    sku: '779200',
    stock: 2,
    stockMinimo: 1,
    falta: false,
  },
];

function renderConContextos(ui, { rol = 'admin', lugaresActivo = true } = {}) {
  return render(
    <AuthContext.Provider value={{ user: { username: 'ana', rol } }}>
      <ModulosContext.Provider
        value={{
          activo: (clave) => clave === 'stock' || (clave === 'lugares' && lugaresActivo),
          modulos: [],
          cambiar: vi.fn(),
          cargando: false,
          refrescar: vi.fn(),
        }}
      >
        {ui}
      </ModulosContext.Provider>
    </AuthContext.Provider>
  );
}

describe('Helpers de lugares', () => {
  it('formatea visto para hoy, ayer y hace varios días', () => {
    const ahora = Date.parse('2026-12-22T15:00:00Z'); // 12:00 AR
    expect(formatearVisto('2026-12-22T11:12:00Z', ahora)).toBe('hoy 08:12');
    expect(formatearVisto('2026-12-21T22:30:00Z', ahora)).toBe('ayer 19:30');
    expect(formatearVisto('2026-12-17T12:00:00Z', ahora)).toBe('hace 5 días');
  });

  it('marca dato viejo cuando pasan más de 7 días', () => {
    const ahora = Date.parse('2026-12-22T15:00:00Z');
    expect(esDatoViejo('2026-12-14T14:00:00Z', ahora)).toBe(true);
    expect(esDatoViejo('2026-12-16T15:00:00Z', ahora)).toBe(false);
  });

  it('detecta productos que están sólo en otro lugar', () => {
    expect(
      estaSoloEnOtroLugar({
        lugares: [
          { codLugar: 1, vende: true, cantidad: 0 },
          { codLugar: 2, vende: false, cantidad: 3 },
        ],
      })
    ).toBe(true);
    expect(
      estaSoloEnOtroLugar({
        lugares: [
          { codLugar: 1, vende: true, cantidad: 1 },
          { codLugar: 2, vende: false, cantidad: 3 },
        ],
      })
    ).toBe(false);
  });
});

describe('Stock con módulo lugares', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('esconde todas las funciones de lugares cuando el módulo está apagado', async () => {
    api.get.mockResolvedValue(STOCK_BASE);
    renderConContextos(<Stock />, { rol: 'admin', lugaresActivo: false });

    await waitFor(() => expect(screen.getByText('Dogui Adultos')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /Sacar fotos/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Lugares$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Sólo en/i })).not.toBeInTheDocument();
  });

  it('muestra existencias por lugar, dato viejo, foto, filtro Sólo en Casa y traslado', async () => {
    const ahoraIso = new Date().toISOString();
    const viejoIso = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString();

    api.get.mockImplementation((url) => {
      if (url === '/api/stock') return Promise.resolve(STOCK_BASE);
      if (url === '/api/lugares') return Promise.resolve(LUGARES_BASE);
      if (url === '/api/lugares/existencias') {
        return Promise.resolve([
          {
            idProductoTipoPresentacion: 101,
            idProducto: 10,
            producto: 'Dogui Adultos',
            presentacion: '15kg',
            total: 4,
            lugares: [
              { codLugar: 1, nombre: 'Negocio', vende: true, cantidad: 1, visto: ahoraIso, origen: 'foto', foto: '/static/uploads/revisiones/f1.webp' },
              { codLugar: 2, nombre: 'Casa', vende: false, cantidad: 3, visto: ahoraIso, origen: 'foto', foto: '/static/uploads/revisiones/f2.webp' },
            ],
          },
          {
            idProductoTipoPresentacion: 201,
            idProducto: 20,
            producto: 'Sabrosito Gato',
            presentacion: '10kg',
            total: 2,
            lugares: [
              { codLugar: 1, nombre: 'Negocio', vende: true, cantidad: 0, visto: viejoIso, origen: 'foto', foto: null },
              { codLugar: 2, nombre: 'Casa', vende: false, cantidad: 2, visto: viejoIso, origen: 'foto', foto: '/static/uploads/revisiones/f3.webp' },
            ],
          },
        ]);
      }
      return Promise.resolve([]);
    });
    api.post.mockResolvedValue({ ok: true });

    renderConContextos(<Stock />, { rol: 'admin', lugaresActivo: true });

    await waitFor(() => expect(screen.getByText('Negocio 1 · Casa 3')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: /Sacar fotos/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Lugares$/i })).toBeInTheDocument();
    expect(screen.getByText('Dato viejo')).toBeInTheDocument();

    // Tocar "visto ..." abre la hoja con la foto
    const botonVisto = screen.getAllByRole('button', { name: /visto/i })[0];
    fireEvent.click(botonVisto);
    await waitFor(() =>
      expect(screen.getByAltText(/Foto 1 de/i)).toHaveAttribute(
        'src',
        'http://localhost:8000/static/uploads/revisiones/f1.webp'
      )
    );
    fireEvent.click(screen.getAllByRole('button', { name: /^Cerrar$/i })[0]);

    // Filtro "Sólo en Casa (1)" deja únicamente Sabrosito Gato
    fireEvent.click(screen.getByRole('button', { name: /Sólo en Casa \(1\)/i }));
    expect(screen.getByText('Sabrosito Gato')).toBeInTheDocument();
    expect(screen.queryByText('Dogui Adultos')).not.toBeInTheDocument();

    // "Traer al negocio" traslada 1 unidad desde Casa (2) a Negocio (1)
    fireEvent.click(screen.getByRole('button', { name: /Traer al negocio/i }));
    await waitFor(() => expect(screen.getByText(/¿Cuántas traés a Negocio\?/i)).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /Confirmar traslado/i }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/api/lugares/trasladar', {
        idProductoTipoPresentacion: 201,
        desde: 2,
        hacia: 1,
        cantidad: 1,
      });
    });
  });

  it('oculta el botón de administrar lugares para vendedor pero deja sacar fotos', async () => {
    api.get.mockImplementation((url) => {
      if (url === '/api/stock') return Promise.resolve(STOCK_BASE);
      if (url === '/api/lugares') return Promise.resolve(LUGARES_BASE);
      return Promise.resolve([]);
    });

    renderConContextos(<Stock />, { rol: 'vendedor', lugaresActivo: true });
    await waitFor(() => expect(screen.getByRole('button', { name: /Sacar fotos/i })).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /^Lugares$/i })).not.toBeInTheDocument();
  });
});

describe('HojaFotosLugar', () => {
  const fetchOriginal = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    global.URL.createObjectURL = vi.fn(() => 'blob:foto-prueba');
    global.URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    global.fetch = fetchOriginal;
  });

  it('recuerda el último lugar, ordena confianza < 0.6 arriba con Revisá y guarda revisión completa', async () => {
    localStorage.setItem(CLAVE_ULTIMO_LUGAR, '2'); // Casa
    api.upload.mockResolvedValue({ id: 'n1' });
    api.get.mockResolvedValue({
      estado: 'listo',
      respuesta: {
        items: [
          { idProductoTipoPresentacion: 101, producto: 'Dogui Adultos', presentacion: '15kg', cantidad: 3, confianza: 0.92 },
          { idProductoTipoPresentacion: 102, producto: 'Dogui Adultos', presentacion: '1kg', cantidad: 2, confianza: 0.45 },
        ],
        dudas: ['Bolsa azul atrás sin etiqueta clara'],
        fotos: ['/static/uploads/revisiones/rev1.webp'],
      },
    });
    api.post.mockResolvedValue({ idRevision: 55, guardados: 2 });

    const onGuardado = vi.fn().mockResolvedValue();
    const onCerrar = vi.fn();

    render(
      <HojaFotosLugar
        abierta
        onCerrar={onCerrar}
        lugares={LUGARES_BASE}
        onGuardado={onGuardado}
      />
    );

    // Arranca en Casa porque lo recuerda de localStorage
    expect(screen.getByRole('radio', { name: 'Casa' })).toHaveAttribute('aria-checked', 'true');

    // Adjuntar foto por galería
    const inputGaleria = screen.getByLabelText(/Elegir fotos de la galería/i);
    const archivo = new File(['fake'], 'bolsas.jpg', { type: 'image/jpeg' });
    fireEvent.change(inputGaleria, { target: { files: [archivo] } });

    expect(screen.getByAltText('Foto 1')).toBeInTheDocument();

    // Reconocer con IA
    fireEvent.click(screen.getByRole('button', { name: /Reconocer \(1\)/i }));

    await waitFor(() => expect(screen.getByText('Revisá')).toBeInTheDocument());
    expect(screen.getByText('Bolsa azul atrás sin etiqueta clara')).toBeInTheDocument();

    // El item con confianza < 0.6 ("1kg") debe aparecer ANTES que el de 0.92 ("15kg")
    const listaProductos = screen.getByRole('list', { name: /Productos a revisar/i });
    const itemsLista = Array.from(listaProductos.querySelectorAll('li'));
    expect(itemsLista[0].textContent).toContain('1kg');
    expect(itemsLista[0].textContent).toContain('Revisá');
    expect(itemsLista[1].textContent).toContain('15kg');

    // Sumar 1 al primer ítem y marcar revisión completa
    const botonesMas = screen.getAllByRole('button', { name: /Sumar 1 a Dogui Adultos/i });
    fireEvent.click(botonesMas[0]);

    const checkCompleta = screen.getByRole('checkbox');
    expect(screen.getByText(/En las fotos está todo lo que hay en Casa/i)).toBeInTheDocument();
    expect(screen.getByText(/pasa a 0/i)).toBeInTheDocument();
    fireEvent.click(checkCompleta);

    fireEvent.click(screen.getByRole('button', { name: /Guardar en Casa/i }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/api/lugares/2/revision', {
        items: [
          { idProductoTipoPresentacion: 102, cantidad: 3 },
          { idProductoTipoPresentacion: 101, cantidad: 3 },
        ],
        completa: true,
        codEstante: null,
        fotos: ['/static/uploads/revisiones/rev1.webp'],
      });
    });
    expect(onGuardado).toHaveBeenCalled();
  });

  it('si falla la IA conserva las fotos y permite seguir a mano buscando en el catálogo', async () => {
    api.upload.mockResolvedValue({ id: 'n1' });
    api.get.mockResolvedValue({ estado: 'error', error: 'Falta configurar GEMINI_API_KEY' });
    api.post.mockResolvedValue({ idRevision: 56, guardados: 1 });

    render(
      <HojaFotosLugar
        abierta
        onCerrar={vi.fn()}
        lugares={LUGARES_BASE}
        onGuardado={vi.fn().mockResolvedValue()}
      />
    );

    const inputGaleria = screen.getByLabelText(/Elegir fotos de la galería/i);
    fireEvent.change(inputGaleria, {
      target: { files: [new File(['fake'], 'bolsa.jpg', { type: 'image/jpeg' })] },
    });

    fireEvent.click(screen.getByRole('button', { name: /Reconocer \(1\)/i }));

    await waitFor(() => expect(screen.getByText(/GEMINI_API_KEY/i)).toBeInTheDocument());
    // La foto sigue cargada
    expect(screen.getByAltText('Foto 1')).toBeInTheDocument();

    // Seguir a mano y agregar desde el buscador
    fireEvent.click(screen.getByRole('button', { name: /Seguir a mano/i }));
    fireEvent.change(screen.getByLabelText(/Agregar otro producto/i), {
      target: { value: 'dogui' },
    });
    fireEvent.click(screen.getByRole('button', { name: /\+ 15kg/i }));
    fireEvent.click(screen.getByRole('button', { name: /Guardar en Negocio/i }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/api/lugares/1/revision', {
        items: [{ idProductoTipoPresentacion: 101, cantidad: 1 }],
        completa: false,
        codEstante: null,
        fotos: [],
      });
    });
  });
});

describe('HojaAdminLugares', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('crea, marca como lugar de venta y da de baja lugares que no venden', async () => {
    api.post.mockResolvedValue({ codLugar: 3, nombre: 'Depósito', vende: false });
    api.put.mockResolvedValue({ codLugar: 2, nombre: 'Casa', vende: true });
    api.delete.mockResolvedValue({ ok: true });
    const onActualizado = vi.fn().mockResolvedValue();

    render(
      <HojaAdminLugares
        abierta
        onCerrar={vi.fn()}
        lugares={LUGARES_BASE}
        onActualizado={onActualizado}
      />
    );

    // No ofrece borrar el lugar que vende ("Negocio")
    expect(screen.queryByRole('button', { name: /Dar de baja Negocio/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Dar de baja Casa/i })).toBeInTheDocument();

    // Crear Depósito
    fireEvent.change(screen.getByLabelText(/Nombre del nuevo lugar/i), {
      target: { value: 'Depósito' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Agregar/i }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('/api/lugares', { nombre: 'Depósito', vende: false })
    );

    // Borrar Casa
    fireEvent.click(screen.getByRole('button', { name: /Dar de baja Casa/i }));
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith('/api/lugares/2'));
  });
});
