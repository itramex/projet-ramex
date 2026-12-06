import { useEffect, useRef, useState } from 'react';
import { formationService, producteurService } from '../../services/api';
import Card from '../common/Card';

const FILE_ACCEPT = '.pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx';

const ATTACHMENT_TYPES = [
  { value: 'certificat_resultat', label: 'Certificat-Résultat' },
  { value: 'rapport_audit', label: "Rapport d'audit" },
  { value: 'suivi_non_conformite', label: 'Suivi non-conformité et preuve' },
];

function getErrorMessage(error, fallback) {
  const data = error.response?.data;
  const detail = data?.detail
    || data?.fichier?.[0]
    || data?.producteur?.[0]
    || data?.type_piece?.[0]
    || data?.non_field_errors?.[0];
  return typeof detail === 'string' ? detail : fallback;
}

function getProducerLabel(producteur) {
  const name = producteur.nom_complet
    || [producteur.prenom, producteur.nom].filter(Boolean).join(' ')
    || producteur.nom
    || '';
  return [producteur.code, name].filter(Boolean).join(' — ');
}

function ProducteurSearchInput({ attachmentLabel, value, onChange, disabled }) {
  const [search, setSearch] = useState('');
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState('');

  useEffect(() => {
    let cancelled = false;
    const query = search.trim();

    if (value || query.length < 2) {
      setResults([]);
      setLoading(false);
      setSearchError('');
      return () => {
        cancelled = true;
      };
    }

    const timeout = setTimeout(async () => {
      setLoading(true);
      setSearchError('');
      try {
        const response = await producteurService.getAll({ search: query, page: 1 });
        const data = response.data;
        const producers = Array.isArray(data)
          ? data
          : Array.isArray(data?.results)
            ? data.results
            : [];
        if (!cancelled) setResults(producers.slice(0, 10));
      } catch (error) {
        console.error('Erreur lors de la recherche des producteurs:', error);
        if (!cancelled) {
          setResults([]);
          setSearchError(getErrorMessage(error, 'Impossible de rechercher les producteurs.'));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [search, value]);

  return (
    <div
      className="relative"
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <label className="mb-1 block text-sm font-medium text-gray-700">
        Producteur à associer
      </label>
      <input
        type="search"
        value={value ? getProducerLabel(value) : search}
        onChange={event => {
          onChange(null);
          setSearch(event.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        disabled={disabled}
        autoComplete="off"
        aria-label={`Rechercher un producteur pour ${attachmentLabel}`}
        placeholder="Code ou nom du producteur"
        className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
      />
      {value && (
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            onChange(null);
            setSearch('');
            setOpen(false);
          }}
          className="mt-1 text-xs text-blue-700 underline hover:text-blue-900 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Changer de producteur
        </button>
      )}
      {!value && open && search.trim().length >= 2 && (
        <div className="absolute z-20 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border border-gray-200 bg-white py-1 shadow-lg">
          {loading ? (
            <p className="px-3 py-2 text-sm text-gray-500">Recherche...</p>
          ) : searchError ? (
            <p role="alert" className="px-3 py-2 text-sm text-red-600">{searchError}</p>
          ) : results.length ? (
            results.map(producteur => (
              <button
                key={producteur.id}
                type="button"
                onClick={() => {
                  onChange(producteur);
                  setSearch('');
                  setOpen(false);
                }}
                className="block w-full px-3 py-2 text-left text-sm text-gray-800 hover:bg-gray-100"
              >
                {getProducerLabel(producteur)}
              </button>
            ))
          ) : (
            <p className="px-3 py-2 text-sm text-gray-500">Aucun producteur trouvé.</p>
          )}
        </div>
      )}
      {!value && open && search.trim().length < 2 && (
        <p className="mt-1 text-xs text-gray-500">Saisissez au moins 2 caractères.</p>
      )}
    </div>
  );
}

function formatDate(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('fr-FR');
}

function getFileName(path) {
  return typeof path === 'string' ? path.split(/[\\/]/).pop() : '';
}

function AttachmentTypeCard({ attachmentType }) {
  const fileInputRef = useRef(null);
  const [producteur, setProducteur] = useState(null);
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [historyVersion, setHistoryVersion] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [uploadSuccess, setUploadSuccess] = useState(false);

  useEffect(() => {
    let active = true;
    setHistory([]);
    setHistoryError('');

    if (!producteur) {
      setHistoryLoading(false);
      return () => {
        active = false;
      };
    }

    setHistoryLoading(true);
    formationService
      .getProducteurPiecesJointes(producteur.id, attachmentType.value)
      .then(records => {
        if (active) setHistory(Array.isArray(records) ? records : []);
      })
      .catch(error => {
        console.error('Erreur lors du chargement des pièces jointes du producteur:', error);
        if (active) {
          setHistory([]);
          setHistoryError(getErrorMessage(error, "Impossible de charger l'historique."));
        }
      })
      .finally(() => {
        if (active) setHistoryLoading(false);
      });

    return () => {
      active = false;
    };
  }, [producteur, attachmentType.value, historyVersion]);

  const handleFileChange = async event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!producteur) {
      setUploadError('Sélectionnez un producteur avant de choisir un fichier.');
      return;
    }

    setUploading(true);
    setUploadError('');
    setUploadSuccess(false);
    const formData = new FormData();
    formData.append('producteur', String(producteur.id));
    formData.append('type_piece', attachmentType.value);
    formData.append('fichier', file);

    try {
      await formationService.createProducteurPieceJointe(formData);
      setUploadSuccess(true);
      setHistoryVersion(version => version + 1);
    } catch (error) {
      console.error("Erreur lors de l'envoi de la pièce jointe:", error);
      setUploadError(getErrorMessage(error, "Impossible d'envoyer ce fichier."));
    } finally {
      setUploading(false);
    }
  };

  return (
    <Card padding="md">
      <div className="mb-4">
        <h2 className="text-lg font-semibold text-gray-900">{attachmentType.label}</h2>
        <p className="mt-1 text-sm text-gray-500">
          Chaque nouvel envoi est conservé dans l&apos;historique du producteur.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 md:items-end">
        <ProducteurSearchInput
          attachmentLabel={attachmentType.label}
          value={producteur}
          disabled={uploading}
          onChange={selected => {
            setProducteur(selected);
            setUploadError('');
            setUploadSuccess(false);
          }}
        />
        <div>
          <label
            htmlFor={`attachment-file-${attachmentType.value}`}
            className="mb-1 block text-sm font-medium text-gray-700"
          >
            Fichier
          </label>
          <input
            ref={fileInputRef}
            id={`attachment-file-${attachmentType.value}`}
            type="file"
            accept={FILE_ACCEPT}
            className="sr-only"
            aria-label={`Fichier ${attachmentType.label}`}
            disabled={!producteur || uploading}
            onChange={handleFileChange}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={!producteur || uploading}
            className="rounded-lg bg-chick-yellow px-4 py-2 text-sm font-semibold text-dark transition-colors hover:bg-yellow-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {uploading ? 'Envoi...' : 'Choisir un fichier'}
          </button>
        </div>
      </div>

      {uploadError && <p role="alert" className="mt-3 text-sm text-red-600">{uploadError}</p>}
      {uploadSuccess && (
        <p role="status" className="mt-3 text-sm text-green-700">
          Fichier ajouté à l&apos;historique.
        </p>
      )}

      <div className="mt-5 border-t border-gray-100 pt-4">
        <h3 className="text-sm font-semibold text-gray-800">
          Historique des fichiers
          {producteur ? ` — ${getProducerLabel(producteur)}` : ''}
        </h3>
        {!producteur ? (
          <p className="mt-2 text-sm text-gray-500">
            Recherchez puis sélectionnez un producteur pour afficher son historique.
          </p>
        ) : historyLoading ? (
          <p className="mt-2 text-sm text-gray-500">Chargement de l&apos;historique...</p>
        ) : historyError ? (
          <div className="mt-2">
            <p role="alert" className="text-sm text-red-600">{historyError}</p>
            <button
              type="button"
              onClick={() => setHistoryVersion(version => version + 1)}
              className="mt-2 text-sm text-blue-700 underline"
            >
              Réessayer
            </button>
          </div>
        ) : history.length ? (
          <ul className="mt-2 divide-y divide-gray-100">
            {history.map(record => (
              <li key={record.id} className="flex flex-col gap-1 py-2 sm:flex-row sm:items-center sm:justify-between">
                <a
                  href={record.fichier_url || record.fichier}
                  target="_blank"
                  rel="noreferrer"
                  className="break-all text-sm text-blue-700 underline hover:text-blue-900"
                >
                  {getFileName(record.fichier) || `Fichier #${record.id}`}
                </a>
                <span className="shrink-0 text-xs text-gray-500">{formatDate(record.date_ajout)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-gray-500">Aucun fichier enregistré pour ce producteur.</p>
        )}
      </div>
    </Card>
  );
}

function AttachmentsHistoryView() {
  return (
    <div className="space-y-6">
      {ATTACHMENT_TYPES.map(attachmentType => (
        <AttachmentTypeCard key={attachmentType.value} attachmentType={attachmentType} />
      ))}
    </div>
  );
}

export default AttachmentsHistoryView;
