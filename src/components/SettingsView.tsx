import { useEffect, useState } from 'react';
import { Database, CheckCircle, AlertCircle, Loader2, Crown } from 'lucide-react';
import { authFetch } from '../lib/authFetch';
import { HelpButton } from '../help';
import { CustomerTypesSettings } from './CustomerTypesSettings';
import { SupportSettingsCard } from './SupportSettingsCard';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/backend/api';

type DbInfo = {
  host: string;
  port: number;
  database: string;
  charset: string;
  server_version: string;
};

export function SettingsView() {
  const [isMigrating, setIsMigrating] = useState(false);
  const [migrationStatus, setMigrationStatus] = useState<{
    success: boolean;
    message: string;
    details?: string[];
  } | null>(null);
  const [dbInfo, setDbInfo] = useState<DbInfo | null>(null);
  const [dbInfoError, setDbInfoError] = useState<string | null>(null);
  const [isSettingPremium, setIsSettingPremium] = useState(false);
  const [premiumStatus, setPremiumStatus] = useState<{ success: boolean; message: string } | null>(null);

  useEffect(() => {
    authFetch(`${API_BASE_URL}/db_info.php`)
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok || !body.success) {
          throw new Error(body.error || `HTTP ${res.status}`);
        }
        setDbInfo(body.data);
      })
      .catch((err: Error) => setDbInfoError(err.message));
  }, []);

  const runMigrations = async () => {
    setIsMigrating(true);
    setMigrationStatus(null);

    try {
      const response = await authFetch(`${API_BASE_URL}/migrate.php`, {
        method: 'POST',
        credentials: 'include',
      });

      const data = await response.json();

      if (data.success) {
        setMigrationStatus({
          success: true,
          message: data.message || 'Migrations de la base de données terminées avec succès !',
          details: data.details || [],
        });
      } else {
        setMigrationStatus({
          success: false,
          message: data.error || 'Échec de la migration. Consultez les journaux du serveur.',
          details: data.details || [],
        });
      }
    } catch (error) {
      setMigrationStatus({
        success: false,
        message: 'Connexion au serveur impossible. Veuillez réessayer.',
      });
    } finally {
      setIsMigrating(false);
    }
  };

  // Single licence type: flip every client to premium in one go
  // (project_premium_client_grant_blind_spot).
  const setAllClientsPremium = async () => {
    if (!window.confirm('Passer la licence de TOUS les licenciés en Premium ?')) return;
    setIsSettingPremium(true);
    setPremiumStatus(null);
    try {
      const response = await authFetch(`${API_BASE_URL}/clients.php?action=set_all_premium`, {
        method: 'POST',
        credentials: 'include',
      });
      const data = await response.json();
      if (response.ok && data.success) {
        setPremiumStatus({
          success: true,
          message: `${data.updated} licencié(s) passé(s) en Premium (${data.total} licenciés au total).`,
        });
      } else {
        setPremiumStatus({ success: false, message: data.error || `HTTP ${response.status}` });
      }
    } catch {
      setPremiumStatus({ success: false, message: 'Connexion au serveur impossible. Veuillez réessayer.' });
    } finally {
      setIsSettingPremium(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <HelpButton chapter="settings" className="text-slate-400 hover:text-slate-700" />
      </div>
      <SupportSettingsCard />
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
        <div className="flex items-center space-x-3 mb-6">
          <div className="p-3 bg-blue-100 rounded-lg">
            <Database className="w-6 h-6 text-blue-600" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-slate-900">Migrations de la base de données</h3>
            <p className="text-sm text-slate-600">
              Exécuter les migrations pour mettre à jour le schéma de la base
            </p>
          </div>
        </div>

        <div className="bg-slate-50 rounded-lg p-4 mb-4">
          <h4 className="text-sm font-semibold text-slate-900 mb-2">
            Migrations disponibles :
          </h4>
          <ul className="text-sm text-slate-700 space-y-1 ml-4 list-disc">
            <li>Tables principales (admin_users, clients, scenarios)</li>
            <li>Rôles et permissions</li>
            <li>Suivi des parties lancées</li>
            <li>Scénarios des licenciés (produits achetés)</li>
            <li>Journalisation API</li>
            <li>Champs de données de jeu (game_data, game_type)</li>
            <li>Suivi des versions de l'application</li>
            <li>Gestion des puces et des appareils</li>
          </ul>
        </div>

        {migrationStatus && (
          <div
            className={`mb-4 p-4 rounded-lg flex items-start space-x-3 ${
              migrationStatus.success
                ? 'bg-green-50 border border-green-200'
                : 'bg-red-50 border border-red-200'
            }`}
          >
            {migrationStatus.success ? (
              <CheckCircle className="w-5 h-5 text-green-600 mt-0.5 flex-shrink-0" />
            ) : (
              <AlertCircle className="w-5 h-5 text-red-600 mt-0.5 flex-shrink-0" />
            )}
            <div className="flex-1">
              <p
                className={`text-sm font-medium ${
                  migrationStatus.success ? 'text-green-900' : 'text-red-900'
                }`}
              >
                {migrationStatus.message}
              </p>
              {migrationStatus.details && migrationStatus.details.length > 0 && (
                <div className="mt-3 space-y-1">
                  {migrationStatus.details.map((detail, index) => (
                    <p
                      key={index}
                      className={`text-xs font-mono ${
                        migrationStatus.success ? 'text-green-700' : 'text-red-700'
                      }`}
                    >
                      {detail}
                    </p>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        <button
          onClick={runMigrations}
          disabled={isMigrating}
          className={`flex items-center justify-center space-x-2 px-6 py-3 rounded-lg font-medium transition-all ${
            isMigrating
              ? 'bg-slate-300 cursor-not-allowed'
              : 'bg-blue-600 hover:bg-blue-700 text-white'
          }`}
        >
          {isMigrating ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>Migrations en cours…</span>
            </>
          ) : (
            <>
              <Database className="w-5 h-5" />
              <span>Lancer les migrations</span>
            </>
          )}
        </button>

        <p className="text-xs text-slate-500 mt-3">
          Remarque : toutes les migrations en attente seront appliquées sans risque. Les données existantes ne seront pas modifiées.
        </p>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
        <div className="flex items-center space-x-3 mb-6">
          <div className="p-3 bg-amber-100 rounded-lg">
            <Crown className="w-6 h-6 text-amber-600" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-slate-900">Licences</h3>
            <p className="text-sm text-slate-600">
              Il n'existe qu'un seul type de licence : passer tous les licenciés en Premium
            </p>
          </div>
        </div>

        {premiumStatus && (
          <div
            className={`mb-4 p-4 rounded-lg flex items-start space-x-3 ${
              premiumStatus.success
                ? 'bg-green-50 border border-green-200'
                : 'bg-red-50 border border-red-200'
            }`}
          >
            {premiumStatus.success ? (
              <CheckCircle className="w-5 h-5 text-green-600 mt-0.5 flex-shrink-0" />
            ) : (
              <AlertCircle className="w-5 h-5 text-red-600 mt-0.5 flex-shrink-0" />
            )}
            <p className={`text-sm font-medium ${premiumStatus.success ? 'text-green-900' : 'text-red-900'}`}>
              {premiumStatus.message}
            </p>
          </div>
        )}

        <button
          onClick={setAllClientsPremium}
          disabled={isSettingPremium}
          className={`flex items-center justify-center space-x-2 px-6 py-3 rounded-lg font-medium transition-all ${
            isSettingPremium
              ? 'bg-slate-300 cursor-not-allowed'
              : 'bg-amber-600 hover:bg-amber-700 text-white'
          }`}
        >
          {isSettingPremium ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>Mise à jour des licenciés…</span>
            </>
          ) : (
            <>
              <Crown className="w-5 h-5" />
              <span>Passer tous les licenciés en Premium</span>
            </>
          )}
        </button>
      </div>

      <CustomerTypesSettings />

      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
        <h3 className="text-lg font-bold text-slate-900 mb-4">Informations système</h3>
        <div className="space-y-3">
          <div className="flex justify-between items-center py-2 border-b border-slate-100">
            <span className="text-sm text-slate-600">URL de base de l'API</span>
            <span className="text-sm font-medium text-slate-900 font-mono">
              {API_BASE_URL}
            </span>
          </div>
          <div className="flex justify-between items-center py-2 border-b border-slate-100">
            <span className="text-sm text-slate-600">Hôte de la base de données</span>
            <span className="text-sm font-medium text-slate-900 font-mono">
              {dbInfoError
                ? <span className="text-red-600">erreur</span>
                : dbInfo
                  ? `${dbInfo.host}:${dbInfo.port}`
                  : 'chargement…'}
            </span>
          </div>
          <div className="flex justify-between items-center py-2 border-b border-slate-100">
            <span className="text-sm text-slate-600">Nom de la base de données</span>
            <span className="text-sm font-medium text-slate-900 font-mono">
              {dbInfoError
                ? <span className="text-red-600">{dbInfoError}</span>
                : dbInfo?.database ?? 'chargement…'}
            </span>
          </div>
          <div className="flex justify-between items-center py-2">
            <span className="text-sm text-slate-600">Serveur MySQL</span>
            <span className="text-sm font-medium text-slate-900 font-mono">
              {dbInfo?.server_version ?? (dbInfoError ? '-' : 'chargement…')}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
