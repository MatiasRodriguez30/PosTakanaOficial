import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import Login from './Login';
import { AuthContext } from '../context/AuthContext';

const renderLogin = (loginMock = vi.fn(), props = {}) =>
  render(
    <AuthContext.Provider value={{ login: loginMock }}>
      <Login {...props} />
    </AuthContext.Provider>
  );

describe('Login', () => {
  it('renderiza el título, los campos de usuario/contraseña y el botón de ingreso', () => {
    renderLogin();

    expect(screen.getByRole('heading', { name: 'Takana Mascota' })).toBeInTheDocument();
    expect(screen.getByText('Terminal de Punto de Venta')).toBeInTheDocument();
    expect(screen.getByLabelText('Usuario')).toBeRequired();
    expect(screen.getByLabelText('Contraseña')).toBeRequired();
    expect(screen.getByRole('button', { name: 'Entrar al sistema' })).toBeEnabled();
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
    fireEvent.submit(screen.getByRole('button', { name: 'Entrar al sistema' }).closest('form'));

    expect(loginMock).toHaveBeenCalledWith('ana', 'secreto');
    const botonCargando = screen.getByRole('button', { name: 'Conectando...' });
    expect(botonCargando).toBeDisabled();

    rechazarLogin(new Error('Usuario o contraseña incorrectos'));

    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent('Usuario o contraseña incorrectos');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Entrar al sistema' })).toBeEnabled();
    });
  });

  it('muestra el mensaje por defecto cuando el error no trae texto', async () => {
    const loginMock = vi.fn().mockRejectedValue(new Error(''));
    renderLogin(loginMock);

    fireEvent.change(screen.getByLabelText('Usuario'), { target: { value: 'ana' } });
    fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: '1234' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Entrar al sistema' }).closest('form'));

    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent(
      'No se pudo iniciar sesión. Revisá tus datos e intentá de nuevo.'
    );
  });
});
