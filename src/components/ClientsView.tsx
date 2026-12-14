import { useState, useEffect } from 'react';
import { Plus, Search, Edit2, Trash2, X, Eye, EyeOff, User } from 'lucide-react';
import { clientApi } from '../lib/clientApi';
import { Client, CreateClientData } from '../types/client';
import { LANGUAGES, isLang } from '../i18n/languages';

interface ClientsViewProps {
  onViewClient?: (clientId: string) => void;
}

const NO_APPS = { playground_enabled: false, go_enabled: false, spot_enabled: false };

// D-052: what the licensee bought. Playground = "Tag Hunter classique".
const APP_CHOICES: { key: keyof typeof NO_APPS; label: string; hint: string }[] = [
  { key: 'playground_enabled', label: 'Tag Hunter classique', hint: 'Playground, balises, cartes, création de scénarios' },
  { key: 'go_enabled', label: 'Tag Hunter GO', hint: 'Jeu sur téléphone, QR codes' },
  { key: 'spot_enabled', label: 'Tag Hunter SPOT', hint: 'Jeu sur téléphone, QR codes' },
];

export function ClientsView({ onViewClient }: ClientsViewProps = {}) {
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [formData, setFormData] = useState<CreateClientData>({
    email: '',
    password: '',
    name: '',
    company: '',
    phone: '',
    notes: '',
  });
  const [error, setError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  // D-052: the apps of a new licensee, chosen at creation (nothing preselected).
  // Quick edit leaves them alone: they live on the licensee's detail page.
  const [apps, setApps] = useState(NO_APPS);
  const anyApp = apps.playground_enabled || apps.go_enabled || apps.spot_enabled;

  useEffect(() => {
    loadClients();
  }, []);

  const loadClients = async () => {
    setLoading(true);
    const { data, error } = await clientApi.getClients();
    if (error) {
      setError(error);
    } else if (data) {
      setClients(data);
    }
    setLoading(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (editingClient) {
      const { data, error } = await clientApi.updateClient({
        id: editingClient.id,
        ...formData,
      });
      if (error) {
        setError(error);
        return;
      }
      if (data) {
        setClients(clients.map(c => c.id === data.id ? data : c));
      }
    } else {
      if (!anyApp) {
        setError('Choisissez au moins une application.');
        return;
      }
      const { data, error } = await clientApi.createClient({ ...formData, ...apps });
      if (error) {
        setError(error);
        return;
      }
      if (data) {
        setClients([data, ...clients]);
      }
    }

    handleCloseModal();
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Voulez-vous vraiment supprimer ce licencié ?')) return;

    const { error } = await clientApi.deleteClient(id);
    if (error) {
      setError(error);
    } else {
      setClients(clients.filter(c => c.id !== id));
    }
  };

  const handleEdit = (client: Client) => {
    setEditingClient(client);
    setFormData({
      email: client.email,
      password: '',
      name: client.name || '',
      company: client.company || '',
      phone: client.phone || '',
      notes: client.notes || '',
    });
    setShowModal(true);
  };

  const handleCloseModal = () => {
    setShowModal(false);
    setShowPassword(false);
    setEditingClient(null);
    setFormData({
      email: '',
      password: '',
      name: '',
      company: '',
      phone: '',
      notes: '',
    });
    setApps(NO_APPS);
    setError('');
  };

  // Per-app (Go / Spot) status badge for the list. Mirrors ClientDetailView's
  // appBillingBadge: app off ⇒ "Not enabled"; on ⇒ Active / Overdue / Locked
  // from the billing-ok flag + overdue_since/grace lock clock.
  const lockDateFrom = (overdueSince: string | null | undefined, graceDays?: number): Date | null => {
    if (!overdueSince) return null;
    const d = new Date(overdueSince);
    if (isNaN(d.getTime())) return null;
    d.setDate(d.getDate() + (graceDays || 0));
    return d;
  };

  const appStatusBadge = (opts: {
    enabled?: boolean;
    billingOk?: boolean;
    overdueSince?: string | null;
    graceDays?: number;
    devicesDisabled?: boolean;
  }): { label: string; cls: string } => {
    if (!opts.enabled) {
      return { label: 'Non activé', cls: 'bg-slate-100 text-slate-500' };
    }
    if (opts.devicesDisabled) {
      return { label: 'Verrouillé', cls: 'bg-red-100 text-red-800' };
    }
    if (!opts.billingOk) {
      const lockDate = lockDateFrom(opts.overdueSince, opts.graceDays);
      if (lockDate && new Date() > lockDate) {
        return { label: 'Verrouillé', cls: 'bg-red-100 text-red-800' };
      }
      return { label: 'Impayé', cls: 'bg-amber-100 text-amber-800' };
    }
    return { label: 'Actif', cls: 'bg-green-100 text-green-800' };
  };

  const filteredClients = clients.filter(client =>
    client.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
    client.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    client.company?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div>
      <div className="flex justify-between items-center mb-6">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400 w-5 h-5" />
          <input
            type="text"
            placeholder="Rechercher un licencié…"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
          />
        </div>
        <button
          onClick={() => setShowModal(true)}
          className="flex items-center space-x-2 px-4 py-2 bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-all"
        >
          <Plus className="w-5 h-5" />
          <span>Nouveau licencié</span>
        </button>
      </div>

      {loading ? (
        <div className="flex justify-center items-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-slate-900"></div>
        </div>
      ) : (
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
          <table className="w-full">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-semibold text-slate-600 uppercase tracking-wider">
                  Licencié
                </th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-slate-600 uppercase tracking-wider">
                  Société
                </th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-slate-600 uppercase tracking-wider">
                  Langue
                </th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-slate-600 uppercase tracking-wider">
                  Playground
                </th>
                <th
                  className="px-6 py-3 text-left text-xs font-semibold text-slate-600 uppercase tracking-wider"
                  title="Version de Playground la plus récente parmi les appareils du licencié"
                >
                  Version max.
                </th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-slate-600 uppercase tracking-wider">
                  Go
                </th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-slate-600 uppercase tracking-wider">
                  Spot
                </th>
                <th className="px-6 py-3 text-right text-xs font-semibold text-slate-600 uppercase tracking-wider">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredClients.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-12 text-center text-slate-500">
                    Aucun licencié
                  </td>
                </tr>
              ) : (
                filteredClients.map((client) => (
                  <tr key={client.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-6 py-4">
                      <div className="flex items-center space-x-3">
                        {client.avatar_url ? (
                          <img
                            src={client.avatar_url}
                            alt={client.name || 'Avatar du licencié'}
                            className="w-10 h-10 rounded-full object-cover border-2 border-slate-100"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center border-2 border-slate-100">
                            <User className="w-5 h-5 text-slate-400" />
                          </div>
                        )}
                        <div>
                          <div className="font-medium text-slate-900">{client.name || '-'}</div>
                          <div className="text-sm text-slate-500">{client.email}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-900">
                      {client.company || '-'}
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-900">
                      {(() => {
                        const code = client.language || 'fr';
                        return isLang(code) ? LANGUAGES[code].nativeName : code.toUpperCase();
                      })()}
                    </td>
                    {(() => {
                      // playground_enabled absent ⇒ ON (column defaults to 1).
                      const playground = appStatusBadge({
                        enabled: client.playground_enabled !== false,
                        billingOk: client.billing_up_to_date,
                        overdueSince: client.billing_overdue_since,
                        graceDays: client.billing_grace_days,
                        devicesDisabled: client.devices_disabled,
                      });
                      const go = appStatusBadge({
                        enabled: client.go_enabled,
                        billingOk: client.go_subscription_active,
                        overdueSince: client.go_billing_overdue_since,
                        graceDays: client.go_billing_grace_days,
                      });
                      const spot = appStatusBadge({
                        enabled: client.spot_enabled,
                        billingOk: client.spot_billing_ok,
                        overdueSince: client.spot_billing_overdue_since,
                        graceDays: client.spot_billing_grace_days,
                      });
                      return (
                        <>
                          <td className="px-6 py-4">
                            <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium ${playground.cls}`}>
                              {playground.label}
                            </span>
                          </td>
                          <td className="px-6 py-4 text-sm font-mono text-slate-900 whitespace-nowrap">
                            {client.highest_device_version || <span className="text-slate-400">-</span>}
                          </td>
                          <td className="px-6 py-4">
                            <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium ${go.cls}`}>
                              {go.label}
                            </span>
                          </td>
                          <td className="px-6 py-4">
                            <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium ${spot.cls}`}>
                              {spot.label}
                            </span>
                          </td>
                        </>
                      );
                    })()}
                    <td className="px-6 py-4 text-right">
                      <div className="flex justify-end space-x-2">
                        {onViewClient && (
                          <button
                            onClick={() => onViewClient(client.id)}
                            className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-all"
                            title="Voir le détail"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          onClick={() => handleEdit(client)}
                          className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-all"
                          title="Modification rapide"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDelete(client.id)}
                          className="p-2 text-red-600 hover:text-red-700 hover:bg-red-50 rounded-lg transition-all"
                          title="Supprimer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md m-4 max-h-[calc(100vh-2rem)] overflow-y-auto">
            <div className="flex items-center justify-between p-6 border-b border-slate-200">
              <h3 className="text-lg font-bold text-slate-900">
                {editingClient ? 'Modifier le licencié' : 'Nouveau licencié'}
              </h3>
              <button
                onClick={handleCloseModal}
                className="text-slate-400 hover:text-slate-600 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {error && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-600">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  E-mail *
                </label>
                <input
                  type="email"
                  required
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  placeholder="licensee@example.com"
                />
              </div>

              {!editingClient && (
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Mot de passe {!editingClient && '*'}
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? "text" : "password"}
                      required={!editingClient}
                      value={formData.password}
                      onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                      className="w-full px-3 py-2 pr-11 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                      placeholder="Saisir le mot de passe"
                      minLength={8}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors"
                      aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                    >
                      {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                    </button>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">8 caractères minimum</p>
                </div>
              )}

              {!editingClient && (
                <fieldset>
                  <legend className="block text-sm font-medium text-slate-700 mb-1">Applications *</legend>
                  <div className="space-y-1.5">
                    {APP_CHOICES.map((app) => (
                      <label
                        key={app.key}
                        className={`flex items-start gap-3 rounded-lg border px-3 py-2 cursor-pointer transition-colors ${
                          apps[app.key] ? 'border-slate-900 bg-slate-50' : 'border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={apps[app.key]}
                          onChange={(e) => setApps({ ...apps, [app.key]: e.target.checked })}
                          className="mt-0.5 h-4 w-4 rounded border-slate-300"
                        />
                        <span>
                          <span className="block text-sm font-medium text-slate-900">{app.label}</span>
                          <span className="block text-xs text-slate-500">{app.hint}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Le Studio du licencié n'affiche que ce qui correspond à ses applications. Modifiable ensuite sur sa fiche.
                  </p>
                </fieldset>
              )}

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Nom
                </label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  placeholder="Jean Dupont"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Société
                </label>
                <input
                  type="text"
                  value={formData.company}
                  onChange={(e) => setFormData({ ...formData, company: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  placeholder="Société SAS"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Téléphone
                </label>
                <input
                  type="tel"
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  placeholder="+33 6 12 34 56 78"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Notes
                </label>
                <textarea
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  rows={3}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  placeholder="Informations complémentaires…"
                />
              </div>

              <div className="flex space-x-3 pt-4">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="flex-1 px-4 py-2 border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 transition-all"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={!editingClient && !anyApp}
                  title={!editingClient && !anyApp ? 'Choisissez au moins une application' : undefined}
                  className="flex-1 px-4 py-2 bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {editingClient ? 'Enregistrer' : 'Créer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
