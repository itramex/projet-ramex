import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { dotationService, producteurService, typeDotationService } from '../../services/api';
import Icon from '../common/Icon';

const CREATE_TYPE_OPTION = '__create_type__';
const TYPE_DOTATION_DEFAULTS = {
  kit_scolaire: { label: 'Kit scolaire', color: 'bg-blue-100 text-blue-800' },
  poisson: { label: 'Poisson', color: 'bg-cyan-100 text-cyan-800' },
  volaille: { label: 'Volaille', color: 'bg-green-100 text-green-800' },
  autre: { label: 'Autre', color: 'bg-gray-100 text-gray-800' },
};

// Méthodes de calcul du taux de scolarisation (cascade backend, cf. dashboard)
const METHODES_SCOLARISATION = {
  declare_agrege: 'compteurs déclarés (agrégés)',
  deduit_compteurs: 'déduite des compteurs d\u2019enfants déclarés',
  slots: 'années de naissance des enfants (3-18 ans)',
};

const DEFAULT_FORM = { producteur: '', type_dotation: 'kit_scolaire', annee: new Date().getFullYear(), quantite: 1, details: '' };

/**
 * Gestion centrale des dotations (kit scolaire, poisson, volaille…)
 * historisées par année avec agrégats cumulés par type.
 */
function Dotations() {
  const [dotations, setDotations] = useState([]);
  // Détail PAR RUBRIQUE (kit scolaire, poisson, volaille, autre) : nb de
  // dotations, quantité et bénéficiaires distincts — agrégé côté serveur sur
  // TOUTES les lignes (pas de cumul global : les unités sont hétérogènes).
  const [statsParType, setStatsParType] = useState({});
  const [typesDotation, setTypesDotation] = useState([]);
  const [typesError, setTypesError] = useState('');
  const [producteurs, setProducteurs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filtres
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  // Période d'années — permet de cumuler plusieurs exercices (ex. 2023 → 2025)
  const [anneeDe, setAnneeDe] = useState('');
  const [anneeA, setAnneeA] = useState('');

  // Modale
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(DEFAULT_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // CRUD des types de dotation
  const [showTypeCreate, setShowTypeCreate] = useState(false);
  const [showTypeManager, setShowTypeManager] = useState(false);
  const [newTypeName, setNewTypeName] = useState('');
  const [typeSaving, setTypeSaving] = useState(false);
  const [typeManagerError, setTypeManagerError] = useState('');
  const [editingTypeId, setEditingTypeId] = useState(null);
  const [editingTypeName, setEditingTypeName] = useState('');

  // Suppression
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Bénéficiaires (liste des producteurs ayant reçu une rubrique)
  const [beneficiairesModal, setBeneficiairesModal] = useState(null); // { type, label }
  const [beneficiaires, setBeneficiaires] = useState([]);
  const [beneficiairesLoading, setBeneficiairesLoading] = useState(false);
  // Colonnes années du tableau croisé (producteur × année, 0 compris)
  const [beneficiairesAnnees, setBeneficiairesAnnees] = useState([]);

  // Impact des dotations (#28) — kits → scolarisation, volaille/poisson → revenus AGR
  const [impact, setImpact] = useState(null);
  const [impactLoading, setImpactLoading] = useState(false);

  const openBeneficiaires = async (type, label) => {
    setBeneficiairesModal({ type, label });
    setBeneficiairesLoading(true);
    try {
      const params = { type_dotation: type };
      if (anneeDe) params.from_year = anneeDe;
      if (anneeA) params.to_year = anneeA;
      // Endpoint dédié : quantités par année + indicateurs ménage
      // (enfants scolarisés/total, taux, revenu AGR) en un seul appel.
      const res = await dotationService.getBeneficiaires(params);
      const data = res.data || {};
      // Colonnes du tableau croisé : toute la période demandée (De→A, 0 compris),
      // sinon les années présentes dans les données de la rubrique.
      let anneesCols;
      if (anneeDe && anneeA && Number(anneeA) >= Number(anneeDe)) {
        anneesCols = [];
        for (let y = Number(anneeDe); y <= Number(anneeA); y += 1) anneesCols.push(y);
      } else {
        anneesCols = [...(data.annees || [])].sort((a, b) => a - b);
      }
      setBeneficiairesAnnees(anneesCols);
      setBeneficiaires(data.beneficiaires || []);
    } catch (err) {
      console.error('Erreur chargement bénéficiaires:', err);
      setBeneficiaires([]);
      setBeneficiairesAnnees([]);
    } finally {
      setBeneficiairesLoading(false);
    }
  };

  const loadDotations = async () => {
    setLoading(true);
    setError('');
    try {
      const params = {};
      if (search.trim()) params.search = search.trim();
      if (typeFilter) params.type_dotation = typeFilter;
      if (anneeDe) params.from_year = anneeDe;
      if (anneeA) params.to_year = anneeA;
      const res = await dotationService.getAllPaginated(params);
      const data = res.data || {};
      setDotations(data.results || []);
      // Détail par rubrique renvoyé par le backend (queryset complet)
      setStatsParType(data.stats_par_type || {});
    } catch (err) {
      console.error('Erreur chargement dotations:', err);
      setError('Erreur lors du chargement des dotations.');
    } finally {
      setLoading(false);
    }
  };

  const loadProducteurs = async () => {
    try {
      const res = await producteurService.getAllForDropdown({ actif: 'true', page_size: 500 });
      setProducteurs(res.data || []);
    } catch (err) {
      console.error('Erreur chargement producteurs:', err);
    }
  };

  const loadTypesDotation = async () => {
    try {
      const res = await typeDotationService.getAll({ page_size: 100 });
      setTypesDotation(res.data.results || res.data || []);
      setTypesError('');
    } catch (err) {
      console.error('Erreur chargement des types de dotation:', err);
      setTypesError('Impossible de charger les types de dotation.');
    }
  };

  useEffect(() => {
    loadDotations();
    loadProducteurs();
    loadTypesDotation();
    // Chargement initial uniquement : le rechargement filtré est déjà géré
    // par l'effet debouncé ci-dessous (search/typeFilter/anneeDe/anneeA).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const t = setTimeout(loadDotations, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, typeFilter, anneeDe, anneeA]);

  // Impact (#28) : recalculé quand la période change.
  // L'action `impact` accepte une année unique : on lui passe l'année de fin
  // de la période (référence de scolarisation) ; sans filtre → toutes années.
  useEffect(() => {
    let cancelled = false;
    setImpactLoading(true);
    dotationService
      .getImpact(anneeA ? { annee: anneeA } : {})
      .then((res) => { if (!cancelled) setImpact(res.data); })
      .catch((err) => {
        console.error('Erreur chargement impact dotations:', err);
        if (!cancelled) setImpact(null);
      })
      .finally(() => { if (!cancelled) setImpactLoading(false); });
    return () => { cancelled = true; };
  }, [anneeDe, anneeA]);

  const openCreate = () => {
    setEditing(null);
    setForm(DEFAULT_FORM);
    setFormError('');
    setShowForm(true);
  };

  const openEdit = (d) => {
    setEditing(d);
    setForm({
      producteur: d.producteur,
      type_dotation: d.type_dotation,
      annee: d.annee,
      quantite: d.quantite,
      details: d.details || '',
    });
    setFormError('');
    setShowForm(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.producteur) {
      setFormError('Veuillez sélectionner un producteur.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      const payload = {
        producteur: Number(form.producteur),
        type_dotation: form.type_dotation,
        annee: Number(form.annee),
        quantite: Number(form.quantite),
        details: form.details,
      };
      if (editing) {
        await dotationService.update(editing.id, payload);
      } else {
        await dotationService.create(payload);
      }
      setShowForm(false);
      await loadDotations();
    } catch (err) {
      console.error('Erreur enregistrement:', err);
      setFormError(
        err.response?.data?.non_field_errors?.[0] ||
        err.response?.data?.detail ||
        'Erreur lors de l\u2019enregistrement.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      await dotationService.delete(confirmDelete.id);
      setConfirmDelete(null);
      await loadDotations();
    } catch (err) {
      console.error('Erreur suppression:', err);
      alert('Erreur lors de la suppression.');
    } finally {
      setDeleting(false);
    }
  };

  const typeLabel = useCallback((code, storedLabel) => (
    storedLabel ||
    typesDotation.find((type) => type.code === code)?.nom ||
    TYPE_DOTATION_DEFAULTS[code]?.label ||
    code
  ), [typesDotation]);
  const typeColor = (code) => TYPE_DOTATION_DEFAULTS[code]?.color || 'bg-gray-100 text-gray-800';

  const handleCreateType = async (e) => {
    e.preventDefault();
    const nom = newTypeName.trim();
    if (!nom) {
      setTypeManagerError('Saisissez le nom du nouveau type.');
      return;
    }
    setTypeSaving(true);
    setTypeManagerError('');
    try {
      const response = await typeDotationService.create({ nom });
      setTypesDotation((current) => (
        current.some((type) => type.id === response.data.id)
          ? current
          : [...current, response.data]
      ));
      setForm((current) => ({ ...current, type_dotation: response.data.code }));
      setNewTypeName('');
      setShowTypeCreate(false);
    } catch (err) {
      console.error('Erreur création du type de dotation:', err);
      setTypeManagerError(
        err.response?.data?.nom?.[0] ||
        err.response?.data?.detail ||
        'Erreur lors de la création du type.'
      );
    } finally {
      setTypeSaving(false);
    }
  };

  const handleUpdateType = async (type) => {
    setTypeSaving(true);
    setTypeManagerError('');
    try {
      await typeDotationService.update(type.id, { nom: editingTypeName.trim() });
      setEditingTypeId(null);
      await loadTypesDotation();
    } catch (err) {
      console.error('Erreur modification du type de dotation:', err);
      setTypeManagerError(
        err.response?.data?.nom?.[0] ||
        err.response?.data?.detail ||
        'Erreur lors de la modification du type.'
      );
    } finally {
      setTypeSaving(false);
    }
  };

  const handleToggleType = async (type) => {
    setTypeSaving(true);
    setTypeManagerError('');
    try {
      await typeDotationService.update(type.id, { actif: !type.actif });
      await loadTypesDotation();
    } catch (err) {
      console.error('Erreur de mise à jour du type de dotation:', err);
      setTypeManagerError(err.response?.data?.detail || 'Erreur lors de la mise à jour du type.');
    } finally {
      setTypeSaving(false);
    }
  };

  const handleDeleteType = async (type) => {
    if (!window.confirm(`Supprimer le type « ${type.nom} » ?`)) return;
    setTypeSaving(true);
    setTypeManagerError('');
    try {
      await typeDotationService.delete(type.id);
      await loadTypesDotation();
    } catch (err) {
      console.error('Erreur suppression du type de dotation:', err);
      setTypeManagerError(err.response?.data?.detail || 'Impossible de supprimer ce type.');
    } finally {
      setTypeSaving(false);
    }
  };

  // Rubriques présentes (kit scolaire, poisson, volaille, autre) avec leur
  // propre décompte — les cumuls globaux ont été retirés : additionner des
  // kits et des poissons n'a aucun sens (#27).
  const rubriques = useMemo(() => {
    const src = Object.keys(statsParType).length
      ? statsParType
      : dotations.reduce((acc, d) => {
          // Fallback local si l'API ne renvoie pas stats_par_type
          const t = d.type_dotation || 'autre';
          if (!acc[t]) acc[t] = { nb_dotations: 0, total_quantite: 0, benef: new Set() };
          acc[t].nb_dotations += 1;
          acc[t].total_quantite += d.quantite || 0;
          if (d.producteur) acc[t].benef.add(d.producteur);
          return acc;
        }, {});
    const norm = {};
    Object.entries(src).forEach(([type, v]) => {
      norm[type] = {
        nbDotations: v.nb_dotations ?? 0,
        unites: v.total_quantite ?? 0,
        beneficiaires: v.nb_beneficiaires ?? (v.benef ? v.benef.size : 0),
      };
    });
    return Object.entries(norm)
      .map(([value, stats]) => ({
        value,
        label: typeLabel(value),
        color: typeColor(value),
        ...stats,
      }))
      .sort((a, b) => a.label.localeCompare(b.label, 'fr'));
  }, [statsParType, dotations, typeLabel]);

  const anneesDispo = useMemo(() => {
    const set = new Set(dotations.map((d) => d.annee));
    return [...set].sort((a, b) => b - a);
  }, [dotations]);

  // Impact (#28) — données préparées pour l'affichage
  const kitImpact = impact?.kit_scolaire_vs_scolarisation;
  const agrImpact = impact?.elevage_vs_agr;
  const kitTauxB = kitImpact?.beneficiaires?.taux_scolarisation;
  const kitTauxN = kitImpact?.non_beneficiaires?.taux_scolarisation;
  const kitDelta = kitTauxB != null && kitTauxN != null
    ? Number((kitTauxB - kitTauxN).toFixed(2))
    : null;
  const agrB = agrImpact?.beneficiaires;
  const agrN = agrImpact?.non_beneficiaires;
  const fmtAr = (v) => `${Number(v ?? 0).toLocaleString('fr-FR')} Ar`;

return (
    <div className="p-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-dark flex items-center gap-2">
            <Icon name="dotations" size="lg" className="text-primary-yellow" />
            Dotations
          </h1>
          <p className="text-gray-600 mt-1">
            Gestion centrale des dotations (kit scolaire, poisson, volaille…) historisées par année
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => { setTypeManagerError(''); setShowTypeManager(true); }}
            className="px-4 py-2 border border-gray-300 text-gray-700 rounded-lg font-medium hover:bg-gray-50 transition-colors"
          >
            Gérer les types
          </button>
          <button
            onClick={openCreate}
            className="px-4 py-2 bg-primary-yellow text-dark rounded-lg font-medium hover:bg-yellow-500 transition-colors"
          >
            ＋ Nouvelle dotation
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-4 p-4 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">{error}</div>
      )}

      {/* Détail PAR RUBRIQUE — chaque rubrique a son propre décompte (pas de
          cumul global : kits, poissons et volailles n'ont pas la même unité)
          + bouton d'accès à la liste des bénéficiaires de la rubrique */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
        {rubriques.length === 0 ? (
          <div className="bg-white rounded-lg shadow-md p-4 md:col-span-2 xl:col-span-4 text-sm text-gray-400 italic">
            Aucune dotation pour ces filtres.
          </div>
        ) : rubriques.map((r) => (
          <div key={r.value} className="bg-white rounded-lg shadow-md p-4 flex flex-col gap-2">
            <span className={`inline-block w-fit px-2 py-0.5 rounded-full text-xs font-semibold ${r.color}`}>
              {r.label}
            </span>
            <p className="text-2xl font-bold text-dark">
              {r.nbDotations}
              <span className="ml-1 text-sm font-medium text-gray-500">dotation(s)</span>
            </p>
            <div className="text-xs text-gray-600 space-y-0.5">
              <p>
                Quantité distribuée : <strong className="text-dark">{r.unites.toLocaleString('fr-FR')}</strong>
              </p>
              <p>
                Bénéficiaires : <strong className="text-dark">{r.beneficiaires}</strong> producteur(s)
              </p>
            </div>
            <button
              type="button"
              onClick={() => openBeneficiaires(r.value, r.label)}
              className="mt-auto w-full text-xs px-2 py-1.5 rounded bg-blue-50 text-blue-700 hover:bg-blue-100 font-medium"
              title={`Voir la liste des bénéficiaires — ${r.label}`}
            >
              Voir la liste des bénéficiaires
            </button>
          </div>
        ))}
      </div>

      {/* Impact des dotations (#28) : kits → scolarisation, volaille/poisson → revenus AGR */}
      <div className="bg-white rounded-lg shadow-md p-4 mb-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-bold text-dark uppercase tracking-wide flex items-center gap-2">
            <Icon name="dashboard" size="sm" className="text-primary-yellow" />
            Impact des dotations
            {impact?.annee ? ` — année ${impact.annee}` : ' — toutes années'}
          </h2>
          {impactLoading && (
            <span className="inline-block animate-spin rounded-full h-4 w-4 border-b-2 border-primary-yellow" />
          )}
        </div>

        {/* Alertes : groupe vide → comparaison non mesurable sur la période */}
        {impact && impact.kit_scolaire_vs_scolarisation?.beneficiaires?.nb_producteurs === 0 && (
          <div className="mb-3 p-3 bg-amber-50 border border-amber-200 text-amber-800 text-sm rounded-lg">
            ⚠ Aucun bénéficiaire de kit scolaire{anneeA ? ` en ${anneeA}` : ' sur la période'} —
            le comparatif de scolarisation n&rsquo;est pas disponible.
          </div>
        )}
        {impact && impact.elevage_vs_agr?.beneficiaires?.nb_producteurs === 0 && (
          <div className="mb-3 p-3 bg-amber-50 border border-amber-200 text-amber-800 text-sm rounded-lg">
            ⚠ Aucune dotation <strong>Poisson/Volaille</strong> enregistrée{anneeA ? ` en ${anneeA}` : ' sur la période'} —
            la comparaison des revenus AGR (bénéficiaires vs non) n&rsquo;est pas disponible.
            Saisissez des dotations de ces rubriques pour activer l&rsquo;axe.
          </div>
        )}

        {!impact && !impactLoading && (
          <p className="text-sm text-gray-400 italic">Données d&rsquo;impact indisponibles.</p>
        )}

        {impact && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Axe 1 : kits scolaires → scolarisation */}
            <div>
              <h3 className="text-xs font-semibold text-gray-500 uppercase mb-2">
                Kits scolaires → Scolarisation des enfants
              </h3>
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-gray-500 uppercase">
                    <th className="py-1.5 font-medium">Indicateur</th>
                    <th className="py-1.5 text-right font-medium">Bénéficiaires</th>
                    <th className="py-1.5 text-right font-medium">Non-bénéf.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  <tr>
                    <td className="py-1.5 text-gray-600">Producteurs</td>
                    <td className="py-1.5 text-right">{kitImpact?.beneficiaires?.nb_producteurs ?? '—'}</td>
                    <td className="py-1.5 text-right">{kitImpact?.non_beneficiaires?.nb_producteurs ?? '—'}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 text-gray-600">Enfants en âge scolaire (3-18 ans)</td>
                    <td className="py-1.5 text-right">{kitImpact?.beneficiaires?.enfants_en_age_scolaire ?? '—'}</td>
                    <td className="py-1.5 text-right">{kitImpact?.non_beneficiaires?.enfants_en_age_scolaire ?? '—'}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 text-gray-600">Enfants scolarisés</td>
                    <td className="py-1.5 text-right font-medium text-green-700">
                      {kitImpact?.beneficiaires?.enfants_scolarises ?? '—'}
                    </td>
                    <td className="py-1.5 text-right">{kitImpact?.non_beneficiaires?.enfants_scolarises ?? '—'}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 text-gray-600">Enfants non scolarisés</td>
                    <td className="py-1.5 text-right font-medium text-red-600">
                      {kitImpact?.beneficiaires?.enfants_non_scolarises ?? '—'}
                    </td>
                    <td className="py-1.5 text-right">{kitImpact?.non_beneficiaires?.enfants_non_scolarises ?? '—'}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 font-semibold text-dark">Taux de scolarisation</td>
                    <td className="py-1.5 text-right font-bold text-blue-600">
                      {kitTauxB != null ? `${kitTauxB.toLocaleString('fr-FR')} %` : '—'}
                    </td>
                    <td className="py-1.5 text-right">
                      {kitTauxN != null ? `${kitTauxN.toLocaleString('fr-FR')} %` : '—'}
                      {kitDelta != null && (
                        <span
                          className={`ml-1 text-[11px] font-semibold ${
                            kitDelta > 0 ? 'text-green-700' : kitDelta < 0 ? 'text-red-600' : 'text-gray-400'
                          }`}
                        >
                          ({kitDelta > 0 ? '+' : ''}{kitDelta.toLocaleString('fr-FR')} pts)
                        </span>
                      )}
                    </td>
                  </tr>
                </tbody>
              </table>
              {kitImpact?.beneficiaires?.methode && (
                <p className="text-[11px] text-gray-400 mt-2">
                  Méthode de calcul :{' '}
                  {METHODES_SCOLARISATION[kitImpact.beneficiaires.methode] || kitImpact.beneficiaires.methode}
                </p>
              )}
            </div>

            {/* Axe 2 : volaille/poisson → revenus AGR */}
            <div>
              <h3 className="text-xs font-semibold text-gray-500 uppercase mb-2">
                Volaille / Poisson → Revenus AGR
              </h3>
              {agrB && agrB.nb_producteurs === 0 ? (
                <p className="text-sm text-gray-500 italic">
                  Aucune dotation volaille ou poisson enregistrée pour cette période —
                  comparaison indisponible.
                </p>
              ) : (
                <table className="min-w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-gray-500 uppercase">
                      <th className="py-1.5 font-medium">Indicateur</th>
                      <th className="py-1.5 text-right font-medium">Bénéficiaires</th>
                      <th className="py-1.5 text-right font-medium">Non-bénéf.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    <tr>
                      <td className="py-1.5 text-gray-600">Producteurs</td>
                      <td className="py-1.5 text-right">{agrB?.nb_producteurs ?? '—'}</td>
                      <td className="py-1.5 text-right">{agrN?.nb_producteurs ?? '—'}</td>
                    </tr>
                    <tr>
                      <td className="py-1.5 text-gray-600">Revenu AGR total</td>
                      <td className="py-1.5 text-right">{fmtAr(agrB?.revenu_agr_total)}</td>
                      <td className="py-1.5 text-right">{fmtAr(agrN?.revenu_agr_total)}</td>
                    </tr>
                    <tr>
                      <td className="py-1.5 text-gray-600">Revenu moyen par producteur</td>
                      <td className="py-1.5 text-right font-semibold text-blue-600">
                        {fmtAr(agrB?.revenu_moyen)}
                      </td>
                      <td className="py-1.5 text-right">{fmtAr(agrN?.revenu_moyen)}</td>
                    </tr>
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Filtres */}
      <div className="bg-white rounded-lg shadow-md p-4 mb-4 flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-52">
          <Icon name="search" size="sm" className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher (code, nom, détails)…"
            className="w-full pl-8 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-yellow"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="text-sm border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-yellow"
        >
          <option value="">Tous les types</option>
          {typesDotation.map((t) => (
            <option key={t.id} value={t.code}>{t.nom}{!t.actif ? ' (inactif)' : ''}</option>
          ))}
        </select>
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-gray-500">Année de</span>
          <select
            value={anneeDe}
            onChange={(e) => setAnneeDe(e.target.value)}
            className="text-sm border border-gray-300 rounded-lg px-2 py-2 focus:outline-none focus:ring-2 focus:ring-primary-yellow"
          >
            <option value="">toutes</option>
            {anneesDispo.map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
          <span className="text-xs text-gray-500">à</span>
          <select
            value={anneeA}
            onChange={(e) => setAnneeA(e.target.value)}
            className="text-sm border border-gray-300 rounded-lg px-2 py-2 focus:outline-none focus:ring-2 focus:ring-primary-yellow"
          >
            <option value="">toutes</option>
            {anneesDispo.map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
        </div>
      </div>
      {/* Tableau */}
      <div className="bg-white rounded-lg shadow-md overflow-x-auto">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Producteur</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Type</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Année</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Quantité</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Détails</th>
              <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading ? (
              <tr>
                <td colSpan="6" className="px-4 py-10 text-center">
                  <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-primary-yellow" />
                </td>
              </tr>
            ) : dotations.length === 0 ? (
              <tr>
                <td colSpan="6" className="px-4 py-10 text-center text-gray-500">
                  Aucune dotation enregistrée.
                </td>
              </tr>
            ) : (
              dotations.map((d) => (
                <tr key={d.id} className="hover:bg-amber-50 transition-colors">
                  <td className="px-4 py-3 text-sm">
                    <span className="font-medium text-dark">{d.producteur_nom || d.producteur_code || '-'}</span>
                    {d.producteur_code && d.producteur_nom && (
                      <span className="text-gray-400 text-xs"> ({d.producteur_code})</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${typeColor(d.type_dotation)}`}>
                      {typeLabel(d.type_dotation, d.type_dotation_nom)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-600">{d.annee}</td>
                  <td className="px-4 py-3 text-sm font-medium text-dark">{d.quantite}</td>
                  <td className="px-4 py-3 text-sm text-gray-600 max-w-xs truncate">{d.details || '—'}</td>
                  <td className="px-4 py-3 text-right">
                    <button onClick={() => openEdit(d)} className="text-yellow-600 hover:text-yellow-900 font-medium text-sm mr-3">
                      Modifier
                    </button>
                    <button onClick={() => setConfirmDelete(d)} className="text-red-600 hover:text-red-900 font-medium text-sm">
                      Supprimer
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>


      {/* Modale formulaire */}
      {showForm && (
        <div className="fixed inset-0 z-50 bg-black bg-opacity-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg shadow-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-primary-yellow p-5 flex justify-between items-center">
              <h2 className="text-xl font-bold text-dark">
                {editing ? `Modifier la dotation (${editing.producteur_code})` : 'Nouvelle dotation'}
              </h2>
              <button onClick={() => setShowForm(false)} className="text-dark hover:text-gray-700 text-3xl leading-none">×</button>
            </div>
            <form onSubmit={handleSave} className="p-5 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Producteur *</label>
                <select
                  value={form.producteur}
                  onChange={(e) => setForm({ ...form, producteur: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-yellow"
                  required
                >
                  <option value="">Sélectionner un producteur</option>
                  {producteurs.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} — {p.nom} {p.prenom || ''} {p.village ? `(${p.village})` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Type de dotation *</label>
                  <select
                    value={form.type_dotation}
                    onChange={(e) => {
                      if (e.target.value === CREATE_TYPE_OPTION) {
                        setNewTypeName('');
                        setTypeManagerError('');
                        setShowTypeCreate(true);
                        return;
                      }
                      setForm({ ...form, type_dotation: e.target.value });
                    }}
                    className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-yellow"
                    required
                  >
                    {typesDotation
                      .filter((type) => type.actif || (editing && type.code === form.type_dotation))
                      .map((type) => (
                        <option key={type.id} value={type.code}>{type.nom}</option>
                    ))}
                    {editing && !typesDotation.some((type) => type.code === form.type_dotation) && (
                      <option value={form.type_dotation}>
                        {typeLabel(form.type_dotation, editing.type_dotation_nom)}
                      </option>
                    )}
                    <option value={CREATE_TYPE_OPTION}>＋ Créer un autre type de dotation</option>
                  </select>
                  {typesError && <p className="mt-1 text-xs text-red-600">{typesError}</p>}
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Année *</label>
                  <input
                    type="number"
                    min="2000"
                    max="2100"
                    value={form.annee}
                    onChange={(e) => setForm({ ...form, annee: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-yellow"
                    required
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Quantité *</label>
                <input
                  type="number"
                  min="0"
                  value={form.quantite}
                  onChange={(e) => setForm({ ...form, quantite: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-yellow"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Détails complémentaires</label>
                <textarea
                  value={form.details}
                  onChange={(e) => setForm({ ...form, details: e.target.value })}
                  rows="2"
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-yellow"
                  placeholder="Ex : remis au foyer, kit complet…"
                />
              </div>
              {formError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">{formError}</div>
              )}
              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="flex-1 bg-gray-200 text-gray-800 px-4 py-2 rounded-lg hover:bg-gray-300 font-semibold"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 bg-primary-yellow text-dark px-4 py-2 rounded-lg hover:bg-yellow-500 font-semibold disabled:opacity-50"
                >
                  {saving ? 'Enregistrement…' : 'Enregistrer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showTypeCreate && (
        <div className="fixed inset-0 z-[60] bg-black bg-opacity-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg shadow-2xl max-w-sm w-full p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-dark">Nouveau type de dotation</h3>
              <button
                type="button"
                onClick={() => setShowTypeCreate(false)}
                className="text-gray-500 hover:text-gray-800 text-2xl leading-none"
                aria-label="Fermer"
              >
                ×
              </button>
            </div>
            <form onSubmit={handleCreateType}>
              <label className="block text-sm font-medium text-gray-700 mb-1" htmlFor="new-dotation-type">
                Nom du type *
              </label>
              <input
                id="new-dotation-type"
                type="text"
                value={newTypeName}
                onChange={(e) => setNewTypeName(e.target.value)}
                maxLength={100}
                autoFocus
                required
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-yellow"
                placeholder="Ex. Matériel agricole"
              />
              {typeManagerError && (
                <p className="mt-2 text-sm text-red-600">{typeManagerError}</p>
              )}
              <div className="flex gap-3 mt-5">
                <button
                  type="button"
                  onClick={() => setShowTypeCreate(false)}
                  className="flex-1 bg-gray-200 text-gray-800 px-4 py-2 rounded-lg hover:bg-gray-300 font-semibold"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={typeSaving}
                  className="flex-1 bg-primary-yellow text-dark px-4 py-2 rounded-lg hover:bg-yellow-500 font-semibold disabled:opacity-50"
                >
                  {typeSaving ? 'Enregistrement…' : 'Créer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showTypeManager && (
        <div className="fixed inset-0 z-50 bg-black bg-opacity-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg shadow-2xl max-w-2xl w-full max-h-[85vh] overflow-y-auto">
            <div className="sticky top-0 bg-white border-b border-gray-200 px-5 py-4 flex justify-between items-center">
              <div>
                <h2 className="text-xl font-bold text-dark">Types de dotation</h2>
                <p className="text-sm text-gray-500">Les types utilisés peuvent être désactivés, mais pas supprimés.</p>
              </div>
              <button
                type="button"
                onClick={() => setShowTypeManager(false)}
                className="text-gray-500 hover:text-gray-800 text-3xl leading-none"
                aria-label="Fermer"
              >
                ×
              </button>
            </div>
            <div className="p-5">
              {typeManagerError && (
                <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
                  {typeManagerError}
                </div>
              )}
              {typesError && (
                <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
                  {typesError}
                </div>
              )}
              {typesDotation.length === 0 ? (
                <p className="py-6 text-center text-gray-500">Aucun type de dotation.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs text-gray-500 uppercase border-b">
                        <th className="py-2 pr-3">Nom</th>
                        <th className="py-2 px-3">Dotations liées</th>
                        <th className="py-2 px-3">Statut</th>
                        <th className="py-2 pl-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {typesDotation.map((type) => (
                        <tr key={type.id}>
                          <td className="py-3 pr-3">
                            {editingTypeId === type.id ? (
                              <input
                                type="text"
                                value={editingTypeName}
                                onChange={(e) => setEditingTypeName(e.target.value)}
                                maxLength={100}
                                className="w-full px-2 py-1 border border-gray-300 rounded"
                                aria-label={`Nom du type ${type.nom}`}
                              />
                            ) : (
                              <span className="font-medium text-dark">
                                {type.nom}{type.systeme ? ' (prédéfini)' : ''}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3">{type.nombre_dotations || 0}</td>
                          <td className="py-3 px-3">
                            <span className={type.actif ? 'text-green-700' : 'text-gray-500'}>
                              {type.actif ? 'Actif' : 'Inactif'}
                            </span>
                          </td>
                          <td className="py-3 pl-3 text-right whitespace-nowrap">
                            {editingTypeId === type.id ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleUpdateType(type)}
                                  disabled={typeSaving || !editingTypeName.trim()}
                                  className="text-green-700 hover:text-green-900 font-medium mr-3 disabled:opacity-50"
                                >
                                  Enregistrer
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingTypeId(null)}
                                  className="text-gray-600 hover:text-gray-900 font-medium"
                                >
                                  Annuler
                                </button>
                              </>
                            ) : (
                              <>
                                {!type.systeme && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingTypeId(type.id);
                                      setEditingTypeName(type.nom);
                                      setTypeManagerError('');
                                    }}
                                    className="text-yellow-700 hover:text-yellow-900 font-medium mr-3"
                                  >
                                    Modifier
                                  </button>
                                )}
                                {!type.systeme && (
                                  <button
                                    type="button"
                                    onClick={() => handleToggleType(type)}
                                    disabled={typeSaving}
                                    className="text-blue-700 hover:text-blue-900 font-medium mr-3 disabled:opacity-50"
                                  >
                                    {type.actif ? 'Désactiver' : 'Activer'}
                                  </button>
                                )}
                                {!type.systeme && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteType(type)}
                                    disabled={typeSaving || type.nombre_dotations > 0}
                                    title={type.nombre_dotations > 0 ? 'Ce type est utilisé par des dotations' : 'Supprimer le type'}
                                    className="text-red-600 hover:text-red-800 font-medium disabled:opacity-40 disabled:cursor-not-allowed"
                                  >
                                    Supprimer
                                  </button>
                                )}
                              </>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}


      {/* Confirmation suppression */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 bg-black bg-opacity-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg shadow-2xl max-w-sm w-full p-6">
            <h3 className="text-lg font-bold text-dark mb-2">Supprimer cette dotation ?</h3>
            <p className="text-sm text-gray-600 mb-4">
              {confirmDelete.producteur_nom || confirmDelete.producteur_code} — {typeLabel(confirmDelete.type_dotation)} ({confirmDelete.annee})
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setConfirmDelete(null)}
                className="flex-1 bg-gray-200 text-gray-800 px-4 py-2 rounded-lg hover:bg-gray-300 font-semibold"
              >
                Annuler
              </button>
              <button
                onClick={handleDelete}
                disabled={deleting}
                className="flex-1 bg-red-600 text-white px-4 py-2 rounded-lg hover:bg-red-700 font-semibold disabled:opacity-50"
              >
                {deleting ? 'Suppression…' : 'Supprimer'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modale Bénéficiaires */}
      {beneficiairesModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200">
              <div>
                <h3 className="text-lg font-bold text-dark">
                  Bénéficiaires — {beneficiairesModal.label}
                </h3>
                {(anneeDe || anneeA) ? (
                  <p className="text-xs text-gray-500">
                    Période {anneeDe || '…'} → {anneeA || '…'} — cumul multi-années
                  </p>
                ) : (
                  <p className="text-xs text-gray-500">Toutes les années — cumul multi-années</p>
                )}
              </div>
              <button
                onClick={() => setBeneficiairesModal(null)}
                className="text-gray-400 hover:text-gray-700"
              >
                <Icon name="XMarkIcon" size="md" />
              </button>
            </div>
            <div className="overflow-y-auto flex-1 px-5 py-3">
              {beneficiairesLoading ? (
                <div className="py-10 text-center">
                  <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-primary-yellow" />
                </div>
              ) : beneficiaires.length === 0 ? (
                <p className="py-10 text-center text-gray-500">
                  Aucun bénéficiaire pour cette rubrique.
                </p>
              ) : (
                <table className="min-w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-gray-500 uppercase">
                      <th className="py-2">Producteur</th>
                      <th className="py-2">Code</th>
                      {beneficiairesAnnees.map((y) => (
                        <th key={y} className="py-2 text-right">{y}</th>
                      ))}
                      <th className="py-2 text-right bg-gray-50">Total (cumul)</th>
                      <th className="py-2 text-right" title="Enfants scolarisés / enfants en âge scolaire (ménage)">Enfants scol.</th>
                      <th className="py-2 text-right" title="Revenu AGR total du producteur sur la période">Revenu AGR</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {beneficiaires.map((b) => (
                      <tr key={b.producteur} className="hover:bg-amber-50">
                        <td className="py-2 font-medium">
                          <Link
                            to={`/producteurs?fiche=${b.producteur}`}
                            className="text-blue-600 hover:underline"
                            title="Voir la fiche du producteur (ménage, dotations, AGR)"
                          >
                            {b.nom}
                          </Link>
                        </td>
                        <td className="py-2 text-gray-500">{b.code}</td>
                        {beneficiairesAnnees.map((y) => (
                          <td key={y} className="py-2 text-right text-gray-700">
                            {b.par_annee[y] ?? <span className="text-gray-300">0</span>}
                          </td>
                        ))}
                        <td className="py-2 text-right font-semibold text-blue-600 bg-gray-50">
                          {b.total.toLocaleString('fr-FR')}
                        </td>
                        <td className="py-2 text-right text-gray-700">
                          {b.enfants_total > 0 ? (
                            <span title={`Taux de scolarisation : ${b.taux_scolarisation ?? 0} %`}>
                              {b.enfants_scolarises}/{b.enfants_total}
                            </span>
                          ) : (
                            <span className="text-gray-300">—</span>
                          )}
                        </td>
                        <td className="py-2 text-right text-gray-700">
                          {b.revenu_agr
                            ? `${Math.round(b.revenu_agr).toLocaleString('fr-FR')} Ar`
                            : <span className="text-gray-300">—</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="text-xs text-gray-600 border-t-2 border-gray-200">
                      <td className="py-2 font-semibold" colSpan={2}>Total par année</td>
                      {beneficiairesAnnees.map((y) => {
                        const somme = beneficiaires.reduce((acc, b) => acc + (b.par_annee[y] || 0), 0);
                        return (
                          <td key={y} className="py-2 text-right font-semibold">{somme}</td>
                        );
                      })}
                      <td className="py-2 text-right font-semibold text-blue-600 bg-gray-50">
                        {beneficiaires.reduce((acc, b) => acc + b.total, 0).toLocaleString('fr-FR')}
                      </td>
                      <td className="py-2 text-right font-semibold">
                        {beneficiaires.reduce((a, b) => a + (b.enfants_scolarises || 0), 0)}
                        /{beneficiaires.reduce((a, b) => a + (b.enfants_total || 0), 0)}
                      </td>
                      <td className="py-2 text-right font-semibold">
                        {Math.round(beneficiaires.reduce((a, b) => a + (b.revenu_agr || 0), 0)).toLocaleString('fr-FR')} Ar
                      </td>
                    </tr>
                  </tfoot>
                </table>
              )}
            </div>
            <div className="px-5 py-3 border-t border-gray-200 text-xs text-gray-500">
              {beneficiaires.length} bénéficiaire{beneficiaires.length > 1 ? 's' : ''} —
              colonnes : quantité reçue chaque année (0 = aucune dotation cette année-là) ;
              <strong> Total (cumul)</strong> sur la période affichée.
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Dotations;

