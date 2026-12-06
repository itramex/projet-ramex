import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Login from '../components/common/Login';
import { authService } from '../services/api';
import { tokenStorage } from '../services/tokenStorage';

vi.mock('../services/api', () => ({
  authService: {
    getAgences: vi.fn(),
    login: vi.fn(),
  },
}));

vi.mock('../services/tokenStorage', () => ({
  tokenStorage: {
    saveUserData: vi.fn(),
  },
}));

describe('Login', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    authService.getAgences.mockResolvedValue({
      data: [{ id: 7, nom: 'Agence Andapa', district_nom: 'Andapa' }],
    });
    authService.login.mockResolvedValue({
      data: {
        user: { id: 12, role: 'animateur' },
      },
    });
  });

  it('charge les agences et transmet celle choisie à la connexion', async () => {
    render(
      <MemoryRouter>
        <Login />
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: 'GeoRENTE' })).toBeInTheDocument();
    await screen.findByRole('option', { name: 'Agence Andapa — Andapa' });
    fireEvent.change(screen.getByLabelText('Quelle agence ?'), {
      target: { value: '7' },
    });
    fireEvent.change(screen.getByLabelText("Nom d'utilisateur"), {
      target: { value: 'user-test' },
    });
    fireEvent.change(screen.getByLabelText('Mot de passe'), {
      target: { value: 'password-test' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Se connecter/ }));

    await waitFor(() => {
      expect(authService.login).toHaveBeenCalledWith(
        'user-test',
        'password-test',
        '7'
      );
    });
    expect(tokenStorage.saveUserData).toHaveBeenCalled();
  });
});
