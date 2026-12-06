import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import AttachmentsHistoryView from '../components/history/AttachmentsHistoryView';
import { formationService, producteurService } from '../services/api';

vi.mock('../services/api', () => ({
  formationService: {
    getProducteurPiecesJointes: vi.fn(),
    createProducteurPieceJointe: vi.fn(),
  },
  producteurService: {
    getAll: vi.fn(),
  },
}));

describe('AttachmentsHistoryView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    producteurService.getAll.mockResolvedValue({
      data: {
        results: [{
          id: 7,
          code: 'WJMO-012',
          nom_complet: 'Producteur test',
        }],
      },
    });
    formationService.getProducteurPiecesJointes.mockResolvedValue([{
      id: 4,
      fichier: 'https://example.test/ancien-rapport.pdf',
      fichier_url: 'https://example.test/ancien-rapport.pdf',
      date_ajout: '2026-03-04T10:00:00Z',
    }]);
    formationService.createProducteurPieceJointe.mockResolvedValue({ data: { id: 5 } });
  });

  it('propose trois types sans charger tous les producteurs et garde l’historique après un envoi', async () => {
    render(<AttachmentsHistoryView />);

    expect(screen.getByRole('heading', { name: 'Certificat-Résultat' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: "Rapport d'audit" })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Suivi non-conformité et preuve' })
    ).toBeInTheDocument();
    expect(screen.getAllByLabelText(/Rechercher un producteur pour/)).toHaveLength(3);
    expect(producteurService.getAll).not.toHaveBeenCalled();

    fireEvent.change(
      screen.getByLabelText('Rechercher un producteur pour Certificat-Résultat'),
      { target: { value: 'WJ' } }
    );
    fireEvent.click(await screen.findByRole('button', { name: 'WJMO-012 — Producteur test' }));

    const file = new File(['certificat'], 'resultat.pdf', { type: 'application/pdf' });
    fireEvent.change(screen.getByLabelText('Fichier Certificat-Résultat'), {
      target: { files: [file] },
    });

    await waitFor(() => {
      expect(formationService.createProducteurPieceJointe).toHaveBeenCalledWith(
        expect.any(FormData)
      );
    });
    const formData = formationService.createProducteurPieceJointe.mock.calls[0][0];
    expect(formData.get('producteur')).toBe('7');
    expect(formData.get('type_piece')).toBe('certificat_resultat');
    expect(formData.get('fichier')).toBe(file);
    expect(await screen.findByRole('link', { name: 'ancien-rapport.pdf' })).toHaveAttribute(
      'href',
      'https://example.test/ancien-rapport.pdf'
    );
    expect(producteurService.getAll).toHaveBeenCalledWith({ search: 'WJ', page: 1 });
    expect(formationService.getProducteurPiecesJointes).toHaveBeenCalledWith(
      7,
      'certificat_resultat'
    );
  });
});
