import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { authService } from '../../services/api';
import { tokenStorage } from '../../services/tokenStorage';

function Login() {
  const [credentials, setCredentials] = useState({ username: '', password: '' });
  const [agences, setAgences] = useState([]);
  const [selectedAgenceId, setSelectedAgenceId] = useState('');
  const [agencesLoading, setAgencesLoading] = useState(true);
  const [agencesError, setAgencesError] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    let isMounted = true;

    const loadAgences = async () => {
      try {
        const response = await authService.getAgences();
        if (!Array.isArray(response.data)) {
          throw new Error('La réponse des agences est invalide.');
        }
        if (isMounted) {
          setAgences(response.data);
        }
      } catch (loadError) {
        console.error('Erreur lors du chargement des agences:', loadError);
        if (isMounted) {
          setAgencesError('Impossible de charger les agences. Vérifiez la connexion puis actualisez la page.');
        }
      } finally {
        if (isMounted) {
          setAgencesLoading(false);
        }
      }
    };

    loadAgences();
    return () => {
      isMounted = false;
    };
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!selectedAgenceId) {
      setError('Veuillez sélectionner votre agence.');
      return;
    }
    setLoading(true);

    try {
      const response = await authService.login(
        credentials.username,
        credentials.password,
        selectedAgenceId
      );

      // Note: authService.login already handles token storage via tokenStorage.saveTokens()
      // and starts the session manager
      
      // Store user data using tokenStorage
      const userData = {
        username: credentials.username,
        ...(response.data.user && {
          role: response.data.user.role || 'animateur',
          id: response.data.user.id,
          ...response.data.user
        })
      };
      
      tokenStorage.saveUserData(userData);
      
      // Maintain backward compatibility with components that still use old localStorage keys
      localStorage.setItem('username', credentials.username);
      if (response.data.user) {
        localStorage.setItem('user_role', response.data.user.role || 'animateur');
        localStorage.setItem('user_id', response.data.user.id);
      }

      // ✅ Redirection vers le dashboard
      navigate('/dashboard');
    } catch (loginError) {
      const apiError = loginError.response?.data?.agence_id
        || loginError.response?.data?.detail
        || loginError.response?.data?.non_field_errors?.[0];
      setError(
        typeof apiError === 'string'
          ? apiError
          : 'Identifiants incorrects ou agence non autorisée. Veuillez réessayer.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (e) => {
    setCredentials({
      ...credentials,
      [e.target.name]: e.target.value,
    });
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-dark via-gray-800 to-dark">
      <div className="bg-white rounded-2xl shadow-2xl p-8 w-full max-w-md">
        {/* Logo */}
        <div className="text-center mb-8">
          <div className="flex justify-center mb-8">
            <img
              src="/logo_re.jpg"
              alt="Logo Ramanandraibe Exportation"
              className="h-24 w-24 object-contain"
            />
          </div>
          <h1 className="text-3xl font-bold text-dark mb-2">
            Outils de gestion <span className="text-chick-yellow">RE</span>
          </h1>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-6">
          {error && (
            <div role="alert" className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg flex items-center gap-2">
              <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
                <path
                  fillRule="evenodd"
                  d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
                  clipRule="evenodd"
                />
              </svg>
              {error}
            </div>
          )}

          <div>
            <label htmlFor="agence" className="block text-gray-700 font-medium mb-2">
              Quelle agence ?
            </label>
            <select
              id="agence"
              name="agence"
              value={selectedAgenceId}
              onChange={(e) => {
                setSelectedAgenceId(e.target.value);
                setError('');
              }}
              disabled={agencesLoading || !!agencesError || agences.length === 0}
              required
              className="w-full px-4 py-3 border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-chick-yellow disabled:bg-gray-100"
            >
              <option value="" disabled>
                {agencesLoading
                  ? 'Chargement des agences...'
                  : agences.length === 0
                    ? 'Aucune agence disponible'
                    : 'Sélectionnez votre agence'}
              </option>
              {agences.map((agence) => (
                <option key={agence.id} value={agence.id}>
                  {agence.nom}{agence.district_nom ? ` — ${agence.district_nom}` : ''}
                </option>
              ))}
            </select>
            {agencesError && (
              <p role="alert" className="mt-2 text-sm text-red-700">{agencesError}</p>
            )}
            {!agencesLoading && !agencesError && agences.length === 0 && (
              <p role="alert" className="mt-2 text-sm text-red-700">
                Aucune agence active n’est disponible. Contactez un administrateur.
              </p>
            )}
          </div>

          <div>
            <label htmlFor="username" className="block text-gray-700 font-medium mb-2">Nom d'utilisateur</label>
            <input
              id="username"
              type="text"
              name="username"
              value={credentials.username}
              onChange={handleChange}
              className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-chick-yellow"
              placeholder="Entrez votre nom d'utilisateur"
              required
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-gray-700 font-medium mb-2">Mot de passe</label>
            <div className="relative">
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                name="password"
                value={credentials.password}
                onChange={handleChange}
                className="w-full px-4 py-3 pr-12 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-chick-yellow"
                placeholder="Entrez votre mot de passe"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700 focus:outline-none"
                aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
              >
                {showPassword ? (
                  // Icône œil barré (masquer)
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21"
                    />
                  </svg>
                ) : (
                  // Icône œil (afficher)
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                    />
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                    />
                  </svg>
                )}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={
              loading
              || agencesLoading
              || !!agencesError
              || agences.length === 0
              || !selectedAgenceId
            }
            className="w-full bg-chick-yellow text-dark font-bold py-3 rounded-lg hover:bg-yellow-500 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
          >
            {loading ? (
              <>
                <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24">
                  <circle
                    className="opacity-25"
                    cx="12"
                    cy="12"
                    r="10"
                    stroke="currentColor"
                    strokeWidth="4"
                    fill="none"
                  />
                  <path
                    className="opacity-75"
                    fill="currentColor"
                    d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                  />
                </svg>
                Connexion...
              </>
            ) : (
              <>
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M11 16l-4-4m0 0l4-4m-4 4h14m-5 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h7a3 3 0 013 3v1"
                  />
                </svg>
                Se connecter
              </>
            )}
          </button>
        </form>

        {/* Footer */}
        <div className="mt-6 text-center text-sm text-gray-600">
          <p>Ramanandraibe Exportation</p>
        </div>
      </div>
    </div>
  );
}

export default Login;
