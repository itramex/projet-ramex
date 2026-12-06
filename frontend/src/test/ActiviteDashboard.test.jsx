import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import Activite from '../components/activite/Activite';
import { dashboardService, producteurService } from '../services/api';

vi.mock('../services/api', () => ({
  dashboardService: { getGlobal: vi.fn() },
  producteurService: {
    getAll: vi.fn(),
    getAllForDropdown: vi.fn(),
    getMahavelonaYearCounts: vi.fn(),
  },
}));

vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
}));

vi.mock('../components/recommandations/ActiviteList', () => ({
  default: () => null,
}));

vi.mock('../components/activite/AGRList', () => ({
  default: () => null,
}));

vi.mock('../components/activite/AGRForm', () => ({
  default: () => null,
}));

vi.mock('../components/history/AGRHistoryChart', () => ({
  default: () => null,
}));

describe('Activite dashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dashboardService.getGlobal.mockResolvedValue({
      data: {
        activites: {
          dotation: 0,
          dotation_types: [],
          pisciculture: 1,
          pisciculture_pct: 50,
          aviculture: 1,
          aviculture_pct: 50,
          mahavelona: 0,
        },
      },
    });
    producteurService.getAllForDropdown.mockResolvedValue({
      data: { results: [{ id: 1, code: 'P001', nom_complet: 'Producteur test', village: 'Village' }] },
    });
  });

  it('affiche les statistiques Pisciculture et Aviculture et filtre par activité', async () => {
    render(<Activite />);

    expect(await screen.findByText('Pisciculture')).toBeInTheDocument();
    expect(screen.getByText('Aviculture')).toBeInTheDocument();
    expect(screen.queryByText('AGR 1')).not.toBeInTheDocument();
    expect(screen.queryByText('AGR 2')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Voir les producteurs Pisciculture' }));

    expect(producteurService.getAllForDropdown).toHaveBeenCalledWith({
      actif: true,
      programme: 'Pisciculture',
    });
    expect(await screen.findByText('Producteur test')).toBeInTheDocument();
  });

  it('recherche un producteur pendant la saisie sans bouton de validation', async () => {
    producteurService.getAll.mockResolvedValue({
      data: {
        results: [
          {
            id: 8,
            code: 'P008',
            nom_complet: 'Producteur recherché',
            village: 'Village recherché',
          },
        ],
      },
    });
    render(<Activite />);

    fireEvent.click(await screen.findByRole('button', { name: 'Gestion AGR' }));
    fireEvent.change(screen.getByPlaceholderText('Nom, code, ou village...'), {
      target: { value: 'Village recherché' },
    });

    expect(screen.queryByRole('button', { name: 'Rechercher' })).not.toBeInTheDocument();
    expect(await screen.findByText('Producteur recherché')).toBeInTheDocument();
    expect(producteurService.getAll).toHaveBeenCalledWith({
      search: 'Village recherché',
      page_size: 20,
    });
    expect(producteurService.getAllForDropdown).not.toHaveBeenCalled();
  });

  it('regroupe les membres Mahavelona par année et trie les colonnes', async () => {
    dashboardService.getGlobal.mockResolvedValue({
      data: {
        activites: {
          dotation: 0,
          dotation_types: [],
          pisciculture: 0,
          aviculture: 0,
          mahavelona: 2,
        },
      },
    });
    producteurService.getMahavelonaYearCounts.mockResolvedValue({
      data: {
        total: 25,
        annees: [
          { mahavelona_annee: 2026, count: 22 },
          { mahavelona_annee: 2024, count: 1 },
          { mahavelona_annee: null, count: 2 },
        ],
      },
    });
    const zoe = {
      id: 1,
      code: 'P002',
      nom_complet: 'Zoé Producteur',
      village: 'Village B',
      mahavelona_annee: 2026,
    };
    const alice = {
      id: 2,
      code: 'P001',
      nom_complet: 'Alice Producteur',
      village: 'Village A',
      mahavelona_annee: 2026,
    };
    producteurService.getAll
      .mockResolvedValueOnce({ data: { count: 22, results: [zoe, alice] } })
      .mockResolvedValueOnce({ data: { count: 22, results: [alice, zoe] } })
      .mockResolvedValueOnce({
        data: {
          count: 22,
          results: [
            { id: 3, code: 'P003', nom_complet: 'Dernier A', village: 'Village C' },
            { id: 4, code: 'P004', nom_complet: 'Dernier B', village: 'Village D' },
          ],
        },
      });
    render(<Activite />);

    fireEvent.click(await screen.findByRole('button', { name: 'Voir la liste' }));

    await waitFor(() => {
      expect(producteurService.getMahavelonaYearCounts).toHaveBeenCalledWith({ actif: true });
    });
    expect(await screen.findByRole('button', { name: 'Année 2026 (22)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Année 2024 (1)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Année non précisée (2)' })).toBeInTheDocument();
    await waitFor(() => {
      expect(producteurService.getAll).toHaveBeenCalledWith({
        actif: true,
        mahavelona: true,
        mahavelona_annee: '2026',
        page: 1,
        page_size: 20,
        ordering: 'code',
      });
    });

    fireEvent.click(screen.getByRole('button', { name: 'Nom complet' }));
    await waitFor(() => {
      expect(producteurService.getAll).toHaveBeenLastCalledWith({
        actif: true,
        mahavelona: true,
        mahavelona_annee: '2026',
        page: 1,
        page_size: 20,
        ordering: 'nom',
      });
    });
    expect(screen.getAllByRole('row')[1].textContent).toContain('Alice Producteur');

    fireEvent.click(screen.getByRole('button', { name: 'Suivant' }));
    await waitFor(() => {
      expect(producteurService.getAll).toHaveBeenLastCalledWith({
        actif: true,
        mahavelona: true,
        mahavelona_annee: '2026',
        page: 2,
        page_size: 20,
        ordering: 'nom',
      });
    });
    expect(await screen.findByText('Page 2 sur 2')).toBeInTheDocument();
  });
});
