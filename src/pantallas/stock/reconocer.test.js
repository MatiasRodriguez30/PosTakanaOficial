import { beforeEach, expect, it, vi } from 'vitest';
import { api } from '../../api';
import { reconocerFotos } from './reconocer';

vi.mock('../../api', () => ({ api: { upload: vi.fn(), get: vi.fn(), delete: vi.fn(() => Promise.resolve()) } }));
const foto = new File(['x'], 'a.webp');
const opciones = (extra) => ({ signal: new AbortController().signal, alAvanzar: vi.fn(), cada: 1, ...extra });
const corte = Object.assign(new Error('Sin conexión'), { sinConexion: true });
beforeEach(() => vi.clearAllMocks());

it('pregunta cómo va, avisa el avance y aguanta un corte de señal', async () => {
  api.upload.mockResolvedValue({ id: 'n1' });
  api.get.mockResolvedValueOnce({ estado: 'trabajando', leidas: 1 }).mockRejectedValueOnce(corte).mockResolvedValueOnce({ estado: 'listo', respuesta: { items: [7] } });
  const o = opciones();
  expect(await reconocerFotos(2, [foto], o)).toEqual({ items: [7] });
  expect(o.alAvanzar).toHaveBeenCalledWith(1);
  expect(api.upload.mock.calls[0][1].get('aparte')).toBe('1');
});

it('muestra el error del servidor, y con uno anterior usa la respuesta directa', async () => {
  api.upload.mockResolvedValueOnce({ id: 'n1' });
  api.get.mockResolvedValueOnce({ estado: 'error', error: 'La IA no contestó' });
  await expect(reconocerFotos(2, [foto], opciones())).rejects.toThrow('La IA no contestó');
  api.upload.mockResolvedValueOnce({ items: [] });
  expect(await reconocerFotos(2, [foto], opciones())).toEqual({ items: [] });
});

it('al cancelar frena también al servidor', async () => {
  const c = new AbortController();
  api.upload.mockResolvedValue({ id: 'n1' });
  api.get.mockImplementation(async () => { c.abort(); return { estado: 'listo', respuesta: {} }; });
  await expect(reconocerFotos(2, [foto], opciones({ signal: c.signal }))).rejects.toMatchObject({ name: 'AbortError' });
  expect(api.delete).toHaveBeenCalledWith('/api/lugares/analisis/n1');
});
