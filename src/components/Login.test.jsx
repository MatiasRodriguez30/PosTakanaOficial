import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import Login, { saludoPorHora } from './Login';
import { AuthContext } from '../context/AuthContext';

const renderLogin = (loginMock = vi.fn(), props = {}) =>
  render(
    <AuthContext.Provider value={{ login: loginMock }}>
      <Login {...props} />
    </AuthContext.Provider>
  );

describe('Login', () => {
  beforeEach(() => {
    localStorage.clear();
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
  });

  it('renderiza el título, los campos de usuario/contraseña y el botón de ingreso', () => {
    renderLogin();

    expect(screen.getByRole('heading', { name: 'Takana' })).toBeInTheDocument();
    expect(screen.getByText('Ventas del negocio')).toBeInTheDocument();
    expect(screen.getByLabelText('Usuario')).toBeRequired();
    expect(screen.getByLabelText('Contraseña')).toBeRequired();
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeEnabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('muestra el botón de tema sólo si se pasa onAlternarTema y responde al clic', () => {
    const onAlternarTema = vi.fn();
    const { rerender } = renderLogin(vi.fn(), { temaOscuro: false });

    expect(screen.queryByRole('button', { name: /Cambiar a/ })).not.toBeInTheDocument();

    rerender(
      <AuthContext.Provider value={{ login: vi.fn() }}>
        <Login temaOscuro={false} onAlternarTema={onAlternarTema} />
      </AuthContext.Provider>
    );

    const btnTema = screen.getByRole('button', { name: 'Cambiar a modo oscuro' });
    fireEvent.click(btnTema);
    expect(onAlternarTema).toHaveBeenCalledTimes(1);

    rerender(
      <AuthContext.Provider value={{ login: vi.fn() }}>
        <Login temaOscuro={true} onAlternarTema={onAlternarTema} />
      </AuthContext.Provider>
    );
    expect(screen.getByRole('button', { name: 'Cambiar a tema claro' })).toBeInTheDocument();
  });

  it('envía usuario y contraseña, muestra estado "Conectando..." y maneja errores con alerta', async () => {
    let rechazarLogin;
    const loginMock = vi.fn(
      () =>
        new Promise((_resolve, reject) => {
          rechazarLogin = reject;
        })
    );

    renderLogin(loginMock);

    fireEvent.change(screen.getByLabelText('Usuario'), { target: { value: 'ana' } });
    fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: 'secreto' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Entrar' }).closest('form'));

    expect(loginMock).toHaveBeenCalledWith('ana', 'secreto');
    const botonCargando = screen.getByRole('button', { name: 'Conectando...' });
    expect(botonCargando).toBeDisabled();

    rechazarLogin(new Error('Usuario o contraseña incorrectos'));

    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent('Usuario o contraseña incorrectos');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Entrar' })).toBeEnabled();
    });
  });

  it('muestra el mensaje por defecto cuando el error no trae texto', async () => {
    const loginMock = vi.fn().mockRejectedValue(new Error(''));
    renderLogin(loginMock);

    fireEvent.change(screen.getByLabelText('Usuario'), { target: { value: 'ana' } });
    fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: '1234' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Entrar' }).closest('form'));

    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent(
      'No se pudo iniciar sesión. Revisá tus datos e intentá de nuevo.'
    );
  });

  it('saluda según la hora del día', () => {
    expect(saludoPorHora(8)).toBe('Buen día');
    expect(saludoPorHora(15)).toBe('Buenas tardes');
    expect(saludoPorHora(22)).toBe('Buenas noches');
    expect(saludoPorHora(2)).toBe('Buenas noches');
  });

  it('recuerda sólo el último usuario (jamás la contraseña) y enfoca directo la contraseña al volver', async () => {
    const loginMock = vi.fn().mockResolvedValue(true);
    const { unmount } = renderLogin(loginMock);

    fireEvent.change(screen.getByLabelText('Usuario'), { target: { value: 'marta' } });
    fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: 'clave-privada' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Entrar' }).closest('form'));

    await waitFor(() => {
      expect(localStorage.getItem('TAKANA_ULTIMO_USUARIO')).toBe('marta');
    });
    // Ninguna clave en localStorage debe contener la contraseña
    for (let i = 0; i < localStorage.length; i += 1) {
      expect(localStorage.getItem(localStorage.key(i))).not.toContain('clave-privada');
    }

    unmount();

    renderLogin();
    expect(screen.getByLabelText('Usuario')).toHaveValue('marta');
    expect(screen.getByLabelText('Contraseña')).toHaveValue('');
    expect(document.activeElement).toBe(screen.getByLabelText('Contraseña'));
  });

  it('permite ver/ocultar la clave sin romper getByLabelText("Contraseña"), avisa Bloq Mayús y anima el sabueso', async () => {
    const errRed = new Error('Sin conexión con el servidor');
    errRed.sinConexion = true;
    const loginMock = vi.fn().mockRejectedValue(errRed);
    const { container } = renderLogin(loginMock);

    const sabueso = container.querySelector('[data-sabueso]');
    expect(sabueso).toHaveAttribute('aria-hidden', 'true');
    expect(sabueso).toHaveAttribute('data-estado', 'reposo');

    const inputUsuario = screen.getByLabelText('Usuario');
    fireEvent.focus(inputUsuario);
    expect(sabueso).toHaveAttribute('data-estado', 'usuario');

    const inputClave = screen.getByLabelText('Contraseña');
    fireEvent.focus(inputClave);
    expect(sabueso).toHaveAttribute('data-estado', 'clave');
    expect(inputClave).toHaveAttribute('type', 'password');

    const btnVer = screen.getByRole('button', { name: 'Ver clave' });
    fireEvent.click(btnVer);
    expect(inputClave).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'Ocultar clave' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(sabueso).toHaveAttribute('data-estado', 'espiando');
    // getByLabelText('Contraseña') sigue encontrando únicamente el input
    expect(screen.getByLabelText('Contraseña')).toBe(inputClave);

    // Bloq Mayús activado
    fireEvent.keyDown(inputClave, { key: 'A', modifierCapsLock: true });
    expect(screen.getByText('Bloq Mayús activado')).toBeInTheDocument();

    // Error de conexión distinto a clave mala
    fireEvent.change(inputUsuario, { target: { value: 'ana' } });
    fireEvent.change(inputClave, { target: { value: '1234' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Entrar' }).closest('form'));

    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent(/Sin conexión con el servidor/);
    expect(sabueso).toHaveAttribute('data-estado', 'error');
  });
});
