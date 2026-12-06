import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import Activite from '../components/activite/Activite';
import { dashboardService, producteurService } from '../services/api';

vi.mock('../services/api', () => ({
  dashboardService: { getGlobal: vi.fn() },
  producteurService: { getAllForDropdown: vi.fn() },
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
});
