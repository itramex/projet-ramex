import { useCallback, useEffect, useState } from 'react';
import { ArcElement, Chart as ChartJS, Legend, Tooltip } from 'chart.js';
import { Pie } from 'react-chartjs-2';
import Card from '../common/Card';
import Icon from '../common/Icon';
import { formationService } from '../../services/api';

ChartJS.register(ArcElement, Tooltip, Legend);

const CHART_COLORS = [
  '#2563EB',
  '#059669',
  '#D97706',
  '#DC2626',
  '#7C3AED',
  '#DB2777',
  '#0891B2',
  '#65A30D',
];

function CertificationHistoryView() {
  const [history, setHistory] = useState(null);
  const [certificationTypes, setCertificationTypes] = useState([]);
  const [availableYears, setAvailableYears] = useState([]);
  const [filters, setFilters] = useState({ certification: '', annee: '' });
  const [loading, setLoading] = useState(true);
  const [typesLoading, setTypesLoading] = useState(true);
  const [error, setError] = useState('');
  const [typesError, setTypesError] = useState('');

  const loadTypes = useCallback(async () => {
    setTypesLoading(true);
    setTypesError('');
    try {
      const response = await formationService.getAllTypesCertifications();
      setCertificationTypes(response.data.results || response.data);
    } catch (loadError) {
      console.error('Erreur lors du chargement des types de certification:', loadError);
      setTypesError(
        loadError.response?.data?.detail ||
        'Impossible de charger les types de certification.'
      );
    } finally {
      setTypesLoading(false);
    }
  }, []);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError('');
    const params = {};
    if (filters.certification) params.certification = filters.certification;
    if (filters.annee) params.annee = filters.annee;

    try {
      const response = await formationService.getProducteurCertificationHistory(params);
      setHistory(response.data);
      if (!filters.annee) setAvailableYears(response.data.annees || []);
    } catch (loadError) {
      console.error('Erreur lors du chargement de l’historique des certifications:', loadError);
      setError(
        loadError.response?.data?.detail ||
        'Impossible de charger l’historique des certifications.'
      );
    } finally {
      setLoading(false);
    }
  }, [filters.annee, filters.certification]);

  useEffect(() => {
    loadTypes();
  }, [loadTypes]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const certificationsParType = history?.par_type || [];
  const totalParType = certificationsParType.reduce(
    (total, item) => total + item.producteurs,
    0
  );
  const chartData = {
    labels: certificationsParType.map(item => item.type_certification__nom),
    datasets: [{
      data: certificationsParType.map(item => item.producteurs),
      backgroundColor: certificationsParType.map(
        (_, index) => CHART_COLORS[index % CHART_COLORS.length]
      ),
      borderColor: '#FFFFFF',
      borderWidth: 2,
    }],
  };
  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { position: 'bottom' },
      tooltip: {
        callbacks: {
          label: context => {
            const percentage = totalParType
              ? (context.raw / totalParType) * 100
              : 0;
            return `${context.label}: ${context.raw} producteur(s) (${percentage.toFixed(1)}%)`;
          },
        },
      },
    },
  };

  if (error && !history) {
    return (
      <Card padding="md">
        <div className="py-8 text-center">
          <Icon name="ExclamationTriangleIcon" size="lg" className="mx-auto mb-3 text-red-600" />
          <p className="mb-4 text-red-600">{error}</p>
          <button
            type="button"
            onClick={loadHistory}
            className="rounded-lg bg-chick-yellow px-4 py-2 font-medium text-dark hover:bg-yellow-500"
          >
            Réessayer
          </button>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <Card padding="md">
        <h2 className="mb-4 text-lg font-semibold">Filtres de l’historique</h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="history-certification-filter" className="mb-1 block text-sm font-medium text-gray-700">
              Certification
            </label>
            <select
              id="history-certification-filter"
              value={filters.certification}
              onChange={event => setFilters(current => ({
                ...current,
                certification: event.target.value,
              }))}
              disabled={typesLoading}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 focus:border-transparent focus:outline-none focus:ring-2 focus:ring-chick-yellow"
            >
              <option value="">Toutes les certifications</option>
              {certificationTypes.map(type => (
                <option key={type.id} value={type.id}>{type.nom}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="history-certification-year-filter" className="mb-1 block text-sm font-medium text-gray-700">
              Année d’obtention
            </label>
            <select
              id="history-certification-year-filter"
              value={filters.annee}
              onChange={event => setFilters(current => ({
                ...current,
                annee: event.target.value,
              }))}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 focus:border-transparent focus:outline-none focus:ring-2 focus:ring-chick-yellow"
            >
              <option value="">Toutes les années</option>
              {availableYears.map(year => (
                <option key={year} value={year}>{year}</option>
              ))}
            </select>
          </div>
        </div>
        {typesError && <p role="alert" className="mt-3 text-sm text-red-600">{typesError}</p>}
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card padding="md" className="lg:col-span-1">
          <h2 className="mb-1 text-lg font-semibold">Producteurs par type de certification</h2>
          <p className="mb-4 text-sm text-gray-500">
            {filters.annee ? `Année ${filters.annee}` : 'Toutes les années'}
          </p>
          {loading ? (
            <div className="flex h-72 items-center justify-center">
              <div className="h-10 w-10 animate-spin rounded-full border-b-4 border-chick-yellow" />
            </div>
          ) : certificationsParType.length > 0 ? (
            <div className="h-72">
              <Pie data={chartData} options={chartOptions} />
            </div>
          ) : (
            <p className="py-16 text-center text-gray-500">
              Aucune certification de producteur pour cette période.
            </p>
          )}
          <p className="mt-3 text-xs text-gray-500">
            Le filtre Certification affine le tableau; le graphique suit l’année sélectionnée. Un producteur titulaire de plusieurs types apparaît dans chaque type, et les pourcentages sont calculés sur la somme des producteurs par type.
          </p>
        </Card>

        <Card padding="md" className="lg:col-span-2">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">Certifications obtenues</h2>
            {history && (
              <span className="text-sm text-gray-500">
                {history.certifications.length} résultat(s) · {history.total_producteurs} producteur(s) certifié(s) sur la période
              </span>
            )}
          </div>

          {error && <p role="alert" className="mb-3 text-sm text-red-600">{error}</p>}
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th scope="col" className="px-4 py-3 text-left text-xs font-medium uppercase text-gray-500">Producteur</th>
                  <th scope="col" className="px-4 py-3 text-left text-xs font-medium uppercase text-gray-500">Certification</th>
                  <th scope="col" className="px-4 py-3 text-left text-xs font-medium uppercase text-gray-500">Date d’obtention</th>
                  <th scope="col" className="px-4 py-3 text-left text-xs font-medium uppercase text-gray-500">Année</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 bg-white">
                {loading ? (
                  <tr><td colSpan="4" className="px-4 py-10 text-center text-gray-500">Chargement de l’historique...</td></tr>
                ) : history?.certifications.length ? (
                  history.certifications.map(certification => {
                    const [year, month, day] = certification.date_obtention.split('-');
                    return (
                      <tr key={certification.id} className="hover:bg-amber-50">
                        <td className="px-4 py-3">
                          <div className="text-sm font-medium text-gray-900">{certification.producteur_code}</div>
                          <div className="text-sm text-gray-500">{certification.producteur_nom}</div>
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-700">{certification.type_certification_nom}</td>
                        <td className="px-4 py-3 text-sm text-gray-700">{`${day}/${month}/${year}`}</td>
                        <td className="px-4 py-3 text-sm text-gray-700">{year}</td>
                      </tr>
                    );
                  })
                ) : (
                  <tr><td colSpan="4" className="px-4 py-10 text-center text-gray-500">Aucune certification trouvée pour ces filtres.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  );
}

export default CertificationHistoryView;
