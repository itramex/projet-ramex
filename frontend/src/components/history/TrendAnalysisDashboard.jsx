import { useEffect, useState, memo } from 'react';
import Card from '../common/Card';
import Icon from '../common/Icon';
import { iconMap } from '../../styles/icons';
import AGRHistoryChart from './AGRHistoryChart';
import SocialIndicatorChart from './SocialIndicatorChart';
import { historyService, cooperativeService, producteurService } from '../../services/api';

function TrendAnalysisDashboard() {
  const [anneeDebut, setAnneeDebut] = useState(new Date().getFullYear() - 5);
  const [anneeFin, setAnneeFin] = useState(new Date().getFullYear());
  const [cooperatives, setCooperatives] = useState([]);
  const [selectedCooperativeId, setSelectedCooperativeId] = useState(null);
  const [selectedVillage, setSelectedVillage] = useState('');
  const [producteurs, setProducteurs] = useState([]);
  const [selectedProducteur, setSelectedProducteur] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);

  const [loadingCooperatives, setLoadingCooperatives] = useState(true);
  const [loadingProducteurs, setLoadingProducteurs] = useState(false);
  const [error, setError] = useState(null);
  const [producteursError, setProducteursError] = useState(null);
  const [agrTrends, setAgrTrends] = useState(null);
  const [socialTrends, setSocialTrends] = useState(null);
  const [trendsLoading, setTrendsLoading] = useState(false);
  const [trendsError, setTrendsError] = useState(null);

  const selectedCooperative = cooperatives.find(
    (cooperative) => cooperative.id === selectedCooperativeId
  );
  const villages = selectedCooperative?.villages || [];

  useEffect(() => {
    let cancelled = false;
    cooperativeService.getAll()
      .then((response) => {
        if (cancelled) return;
        const data = response.data.results || response.data;
        setCooperatives(Array.isArray(data) ? data : []);
      })
      .catch((loadError) => {
        console.error('Erreur lors du chargement des coopératives:', loadError);
        if (!cancelled) setError('Erreur lors du chargement des coopératives.');
      })
      .finally(() => {
        if (!cancelled) setLoadingCooperatives(false);
      });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!selectedCooperativeId || !selectedVillage) {
      setProducteurs([]);
      setProducteursError(null);
      setLoadingProducteurs(false);
      return undefined;
    }

    let cancelled = false;
    setLoadingProducteurs(true);
    setProducteursError(null);
    producteurService.getAllForDropdown({ village: selectedVillage })
      .then((response) => {
        if (cancelled) return;
        const results = response.data.results || response.data;
        setProducteurs(
          (Array.isArray(results) ? results : []).filter((producteur) =>
            producteur.cooperative === selectedCooperativeId &&
            producteur.village === selectedVillage
          )
        );
      })
      .catch((loadError) => {
        console.error('Erreur lors du chargement des producteurs:', loadError);
        if (!cancelled) {
          setProducteurs([]);
          setProducteursError('Erreur lors du chargement des producteurs.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingProducteurs(false);
      });
    return () => { cancelled = true; };
  }, [selectedCooperativeId, selectedVillage]);

  useEffect(() => {
    if (!selectedProducteur) {
      setAgrTrends(null);
      setSocialTrends(null);
      setTrendsError(null);
      setTrendsLoading(false);
      return undefined;
    }

    let cancelled = false;
    setTrendsLoading(true);
    setTrendsError(null);
    const params = {
      annee_debut: anneeDebut,
      annee_fin: anneeFin,
      producteur_id: selectedProducteur.id,
    };

    Promise.all([
      historyService.getAGRTrendsAnalysis(params),
      historyService.getSocialTrendsAnalysis(params),
    ])
      .then(([agrResponse, socialResponse]) => {
        if (cancelled) return;
        setAgrTrends(agrResponse.data);
        setSocialTrends(socialResponse.data);
      })
      .catch((loadError) => {
        console.error('Erreur lors du chargement des tendances:', loadError);
        if (!cancelled) {
          setAgrTrends(null);
          setSocialTrends(null);
          setTrendsError('Erreur lors du chargement des tendances.');
        }
      })
      .finally(() => {
        if (!cancelled) setTrendsLoading(false);
      });

    return () => { cancelled = true; };
  }, [selectedProducteur, anneeDebut, anneeFin]);

  const selectCooperative = (cooperativeId) => {
    setSelectedCooperativeId((currentId) => (
      currentId === cooperativeId ? null : cooperativeId
    ));
    setSelectedVillage('');
    setProducteurs([]);
    setSelectedProducteur(null);
    setModalOpen(false);
  };

  const selectVillage = (village) => {
    setSelectedVillage(village);
    setProducteurs([]);
    setSelectedProducteur(null);
    setModalOpen(false);
  };

  const exportToCSV = () => {
    const rows = [['Type', 'Année', 'Valeur', 'Variation']];
    if (agrTrends?.data) {
      agrTrends.data.forEach((item) => {
        rows.push(['AGR', item.annee, item.revenu_annuel, item.variation || '']);
      });
    }

    const csv = rows.map((row) => row.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `tendances_${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const closeModal = () => setModalOpen(false);

  if (loadingCooperatives) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-4 border-primary-yellow mx-auto"></div>
          <p className="mt-4 text-gray-600">Chargement des coopératives...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <Card padding="md">
        <div className="text-center py-12">
          <Icon name={iconMap.warning} size="xl" className="text-red-600 mx-auto mb-4" />
          <p className="text-red-600">{error}</p>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold text-dark">
            Analyse des <span className="text-primary-yellow">Tendances</span>
          </h1>
          <p className="text-gray-600 mt-1">
            Sélectionnez une coopérative, un village, puis un producteur.
          </p>
        </div>
        <button
          onClick={exportToCSV}
          disabled={!selectedProducteur}
          className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors disabled:bg-gray-300 disabled:cursor-not-allowed"
        >
          <Icon name={iconMap.export} size="sm" />
          Exporter CSV
        </button>
      </div>

      <Card title="Filtres" padding="md">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Année de début
            </label>
            <input
              type="number"
              value={anneeDebut}
              onChange={(event) => setAnneeDebut(parseInt(event.target.value))}
              min="2000"
              max={new Date().getFullYear()}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-yellow focus:border-transparent"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Année de fin
            </label>
            <input
              type="number"
              value={anneeFin}
              onChange={(event) => setAnneeFin(parseInt(event.target.value))}
              min="2000"
              max={new Date().getFullYear() + 1}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-yellow focus:border-transparent"
            />
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 lg:grid-cols-3 gap-4">
          <MindMapColumn title="Coopératives" count={cooperatives.length}>
            {cooperatives.map((cooperative) => (
              <MindMapNode
                key={cooperative.id}
                selected={selectedCooperativeId === cooperative.id}
                onClick={() => selectCooperative(cooperative.id)}
                title={cooperative.nom}
                detail={`${cooperative.villages?.length || 0} villages`}
              />
            ))}
            {cooperatives.length === 0 && <EmptyNode text="Aucune coopérative disponible." />}
          </MindMapColumn>

          <MindMapColumn
            title="Villages"
            count={villages.length}
            hint={selectedCooperative?.nom}
          >
            {!selectedCooperative && <EmptyNode text="Cliquez sur une coopérative." />}
            {selectedCooperative && villages.map((village) => (
              <MindMapNode
                key={village}
                selected={selectedVillage === village}
                onClick={() => selectVillage(village)}
                title={village}
              />
            ))}
            {selectedCooperative && villages.length === 0 && (
              <EmptyNode text="Aucun village associé." />
            )}
          </MindMapColumn>

          <MindMapColumn
            title="Producteurs"
            count={producteurs.length}
            hint={selectedVillage}
          >
            {!selectedVillage && <EmptyNode text="Cliquez sur un village." />}
            {loadingProducteurs && <EmptyNode text="Chargement des producteurs..." />}
            {producteursError && <p className="text-sm text-red-600">{producteursError}</p>}
            {selectedVillage && !loadingProducteurs && !producteursError && producteurs.map((producteur) => (
              <MindMapNode
                key={producteur.id}
                selected={selectedProducteur?.id === producteur.id}
                onClick={() => {
                  setSelectedProducteur(producteur);
                  setModalOpen(true);
                }}
                title={producteur.nom_complet || `${producteur.nom} ${producteur.prenom || ''}`.trim()}
                detail={producteur.code}
              />
            ))}
            {selectedVillage && !loadingProducteurs && !producteursError && producteurs.length === 0 && (
              <EmptyNode text="Aucun producteur associé à ce village." />
            )}
          </MindMapColumn>
        </div>
      </Card>

      {modalOpen && selectedProducteur && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-6"
          onClick={(event) => {
            if (event.target === event.currentTarget) closeModal();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="trend-modal-title"
            className="bg-gray-50 rounded-xl shadow-2xl w-full max-w-7xl max-h-[92vh] overflow-y-auto"
          >
            <div className="sticky top-0 z-10 bg-white border-b border-gray-200 px-5 py-4 flex justify-between items-center">
              <div>
                <h2 id="trend-modal-title" className="text-xl font-bold text-dark">
                  Analyse des tendances
                </h2>
                <p className="text-sm text-gray-600">
                  {selectedProducteur.nom_complet || `${selectedProducteur.nom} ${selectedProducteur.prenom || ''}`.trim()}
                  {selectedProducteur.code ? ` (${selectedProducteur.code})` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={closeModal}
                className="ml-4 px-3 py-2 rounded-lg text-gray-600 hover:bg-gray-100"
                aria-label="Fermer l’analyse des tendances"
              >
                Fermer <span aria-hidden="true">×</span>
              </button>
            </div>

            <div className="p-4 sm:p-6 space-y-6">
              {trendsLoading && (
                <div className="flex items-center justify-center py-4 text-gray-600">
                  <span className="mr-3 inline-block animate-spin rounded-full h-5 w-5 border-b-2 border-primary-yellow" />
                  Chargement des indicateurs de tendances...
                </div>
              )}
              {trendsError && <p className="text-sm text-red-600">{trendsError}</p>}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {agrTrends && (
                  <KPICard
                    title="Revenus AGR"
                    icon={iconMap.activite}
                    color="bg-green-600"
                    trends={agrTrends}
                  />
                )}
                {socialTrends && (
                  <KPICard
                    title="Indicateurs Sociaux"
                    icon={iconMap.info}
                    color="bg-purple-600"
                    trends={socialTrends}
                  />
                )}
              </div>

              <section>
                <h3 className="text-xl font-bold text-dark mb-4">
                  <Icon name={iconMap.activite} size="md" className="inline mr-2" />
                  Évolution des Revenus AGR
                </h3>
                <AGRHistoryChart
                  producteurId={selectedProducteur.id}
                  anneeDebut={anneeDebut}
                  anneeFin={anneeFin}
                />
              </section>

              <section>
                <h3 className="text-xl font-bold text-dark mb-4">
                  <Icon name={iconMap.info} size="md" className="inline mr-2" />
                  Évolution des Indicateurs Sociaux
                </h3>
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                  <SocialIndicatorChart
                    producteurId={selectedProducteur.id}
                    typeIndicateur="scolarisation"
                    anneeDebut={anneeDebut}
                    anneeFin={anneeFin}
                  />
                  <SocialIndicatorChart
                    producteurId={selectedProducteur.id}
                    typeIndicateur="eau_potable"
                    anneeDebut={anneeDebut}
                    anneeFin={anneeFin}
                  />
                </div>
              </section>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const MindMapColumn = ({ title, count, hint, children }) => (
  <div className="rounded-xl border border-gray-200 bg-white p-3 min-w-0">
    <div className="mb-3 border-b border-gray-100 pb-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold text-dark">{title}</h3>
        <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600">{count}</span>
      </div>
      {hint && <p className="mt-1 truncate text-xs text-gray-500">{hint}</p>}
    </div>
    <div className="max-h-80 space-y-2 overflow-y-auto pr-1">{children}</div>
  </div>
);

const MindMapNode = ({ title, detail, selected, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={selected}
    className={`w-full rounded-lg border px-3 py-2 text-left transition-colors ${
      selected
        ? 'border-primary-yellow bg-amber-50 text-dark'
        : 'border-gray-200 bg-white text-gray-700 hover:border-primary-yellow hover:bg-amber-50'
    }`}
  >
    <span className="block truncate text-sm font-medium">{title}</span>
    {detail && <span className="mt-0.5 block truncate text-xs text-gray-500">{detail}</span>}
  </button>
);

const EmptyNode = ({ text }) => (
  <p className="rounded-lg bg-gray-50 px-3 py-3 text-sm text-gray-500">{text}</p>
);

const KPICard = memo(({ title, icon, color, trends }) => (
  <Card padding="md">
    <div className="flex items-center gap-3 mb-4">
      <div className={`${color} w-12 h-12 rounded-full flex items-center justify-center`}>
        <Icon name={icon} size="md" className="text-white" />
      </div>
      <h3 className="text-lg font-bold text-dark">{title}</h3>
    </div>
    <div className="space-y-3">
      <TrendMetric
        label="Taux de croissance"
        value={`${trends.growth_rate?.toFixed(1) || 0}%`}
        className={trends.growth_rate > 0 ? 'text-green-600' : 'text-red-600'}
      />
      <TrendMetric
        label="Anomalies"
        value={trends.anomalies?.length || 0}
        className={trends.anomalies?.length > 0 ? 'text-orange-600' : 'text-gray-600'}
      />
      <TrendMetric
        label="R²"
        value={trends.trend_line?.r_squared?.toFixed(3) || 'N/A'}
        className={title === 'Revenus AGR' ? 'text-green-600' : 'text-purple-600'}
      />
    </div>
  </Card>
));

KPICard.displayName = 'KPICard';

const TrendMetric = ({ label, value, className }) => (
  <div className="flex justify-between items-center">
    <span className="text-sm text-gray-600">{label}</span>
    <span className={`text-lg font-bold ${className}`}>{value}</span>
  </div>
);

export default TrendAnalysisDashboard;
