import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import TrendAnalysisDashboard from '../components/history/TrendAnalysisDashboard';
import { cooperativeService, historyService, producteurService } from '../services/api';

vi.mock('../services/api', () => ({
  cooperativeService: { getAll: vi.fn() },
  historyService: {
    getAGRTrendsAnalysis: vi.fn(),
    getSocialTrendsAnalysis: vi.fn(),
  },
  producteurService: { getAllForDropdown: vi.fn() },
}));

vi.mock('../components/common/Icon', () => ({ default: () => null }));
vi.mock('../components/common/Card', () => ({
  default: ({ children, title }) => (
    <div>{title && <h2>{title}</h2>}{children}</div>
  ),
}));
vi.mock('../components/history/AGRHistoryChart', () => ({
  default: () => <div>Historique des Revenus AGR</div>,
}));
vi.mock('../components/history/SocialIndicatorChart', () => ({
  default: ({ typeIndicateur }) => <div>{typeIndicateur}</div>,
}));

describe('TrendAnalysisDashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    cooperativeService.getAll.mockResolvedValue({
      data: [
        { id: 1, nom: 'Coopérative A', villages: ['Village A'] },
        { id: 2, nom: 'Coopérative B', villages: [] },
        { id: 3, nom: 'Coopérative C', villages: [] },
        { id: 4, nom: 'Coopérative D', villages: [] },
        { id: 5, nom: 'Coopérative E', villages: [] },
      ],
    });
    producteurService.getAllForDropdown.mockResolvedValue({
      data: [{
        id: 42,
        code: 'P-42',
        nom: 'Producteur',
        prenom: 'Test',
        nom_complet: 'Test Producteur',
        cooperative: 1,
        village: 'Village A',
      }],
    });
    historyService.getAGRTrendsAnalysis.mockResolvedValue({
      data: { growth_rate: 12, anomalies: [], trend_line: { r_squared: 0.9 }, data: [] },
    });
    historyService.getSocialTrendsAnalysis.mockResolvedValue({
      data: { growth_rate: 5, anomalies: [], trend_line: { r_squared: 0.8 } },
    });
  });

  it('navigates cooperative → village → producer and closes the analysis without resetting the map', async () => {
    render(<TrendAnalysisDashboard />);

    expect(await screen.findByText('Coopérative E')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Coopérative A/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Village A' }));
    const producerNode = await screen.findByRole('button', { name: /P-42/ });

    fireEvent.click(producerNode);

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Évolution des Revenus AGR')).toBeInTheDocument();
    expect(screen.getByText('Historique des Revenus AGR')).toBeInTheDocument();
    expect(screen.getByText('Évolution des Indicateurs Sociaux')).toBeInTheDocument();
    expect(screen.getByText('Revenus AGR')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Fermer l’analyse des tendances/ }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: /Coopérative A/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Village A' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /P-42/ })).toHaveAttribute('aria-pressed', 'true');
  });
});
