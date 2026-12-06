import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import AGRHistoryChart from '../components/history/AGRHistoryChart';
import { historyService } from '../services/api';

vi.mock('../services/api', () => ({
  historyService: {
    getAGRByProducteur: vi.fn(),
    getAGRTrendsAnalysis: vi.fn(),
  },
}));

vi.mock('../components/common/Icon', () => ({
  default: () => null,
}));

vi.mock('react-chartjs-2', () => ({
  Bar: () => null,
  Line: () => null,
}));

describe('AGRHistoryChart', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows the empty state without requesting trends when no AGR history exists', async () => {
    historyService.getAGRByProducteur.mockResolvedValue({ data: [] });

    render(
      <AGRHistoryChart
        producteurId={384}
        anneeDebut={2021}
        anneeFin={2026}
      />
    );

    expect(await screen.findByText('Aucune donnée AGR disponible')).toBeInTheDocument();
    expect(historyService.getAGRTrendsAnalysis).not.toHaveBeenCalled();
  });
});
