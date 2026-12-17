import { useState, useEffect, useMemo } from 'react';
import { ArrowLeft, Upload, User, GamepadIcon, Package, Plus, X, ShoppingCart, Key, Eye, EyeOff, FileText, Smartphone, Monitor, Calendar, ChevronDown, ChevronRight, ShieldCheck, Server, KeyRound, Lock, Power, BarChart3, RotateCcw, Building2, Ticket, Calculator, MapPin } from 'lucide-react';
import { MysteryScoringEditor } from './mystery/MysteryScoringEditor';
import { AdminCustomersSection } from './client/customers/AdminCustomersSection';
import { AdminEventsSection } from './admin/events/AdminEventsSection';
import { AddressesForm } from './addresses/AddressesForm';
import { clientApi } from '../lib/clientApi';
import { Client, UpdateClientData } from '../types/client';
import { ScenarioData, adminCardsApi } from '../lib/api';
import { authFetch } from '../lib/authFetch';
import { CardsRegistryEditor, CardsEditorApi } from './CardsRegistryEditor';
import { RecoveryCodesPanel } from './RecoveryCodesPanel';
import { ClientGameTypesPanel } from './ClientGameTypesPanel';
import { GameTypeIcon } from './icons/GameTypeIcons';
import { DurationCatalogCard, ScenarioDurationPicker, useDurationCatalog } from './go/durations';
import { ScenarioAccessPicker, TrustedDevicesCard, type AccessMode } from './go/accessControl';
import { AppPauseAdminCard } from './go/pauses';
import { ClientPrivateResourcesCard } from './admin/resources/ClientPrivateResourcesCard';
import { ScenarioLanguagePicker, type PlayerLanguages } from './go/playerLanguages';
import { AdminGrantQrCode } from './go/AdminGrantQrCode';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/backend/api';

// Display labels for game-type codes (e.g. `tracks` → "Track"). Falls back to
// the raw code, so unknown/legacy types still render.
const GAME_TYPE_LABELS: Record<string, string> = {
  mystery: 'Mystery',
  tagquest: 'Quest',
  tracks: 'Track',
  clash: 'Clash',
};
const gameTypeLabel = (code?: string | null) => (code && GAME_TYPE_LABELS[code]) || code || '';

interface ClientDevice {
  id: number;
  device_uniq: string;
  device_label: string | null;
  display_name: string | null;
  os: string | null;
  os_version: string | null;
  app_version: string | null;
  cards_file_version: number | null;
  is_default_mother?: number | null;
  update_channel?: string | null;
  billing_reprieve_until?: string | null;
  last_seen_at: string | null;
  created_at: string | null;
}

function formatRelative(iso: string | null): string {
  if (!iso) return '-';
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return iso;
  const diff = Date.now() - then;
  if (diff < 60_000) return "à l'instant";
  if (diff < 3_600_000) return `il y a ${Math.floor(diff / 60_000)} min`;
  if (diff < 86_400_000) return `il y a ${Math.floor(diff / 3_600_000)} h`;
  return `il y a ${Math.floor(diff / 86_400_000)} j`;
}

interface ClientDetailViewProps {
  clientId: string;
  onBack: () => void;
}

interface CollapsibleSectionProps {
  icon: React.ReactNode;
  title: string;
  headerRight?: React.ReactNode;
  defaultCollapsed?: boolean;
  children: React.ReactNode;
}

function CollapsibleSection({
  icon,
  title,
  headerRight,
  defaultCollapsed = false,
  children,
}: CollapsibleSectionProps) {
  const [collapsed, setCollapsed] = useState(defaultCollapsed);
  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden mt-6">
      <div className="p-8">
        <div className={`flex items-center justify-between ${collapsed ? '' : 'mb-6'}`}>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-expanded={!collapsed}
            className="flex items-center space-x-3 text-left group"
          >
            {collapsed ? (
              <ChevronRight className="w-5 h-5 text-slate-500 group-hover:text-slate-700 transition-colors" />
            ) : (
              <ChevronDown className="w-5 h-5 text-slate-500 group-hover:text-slate-700 transition-colors" />
            )}
            {icon}
            <h3 className="text-xl font-bold text-slate-900">{title}</h3>
          </button>
          {headerRight && <div className="flex items-center gap-3">{headerRight}</div>}
        </div>
        {!collapsed && children}
      </div>
    </div>
  );
}

export function ClientDetailView({ clientId, onBack }: ClientDetailViewProps) {
  // The client's challenge catalogs (minutes), one per app: GO starts at
  // 30/60/90, Spot at 15/30/45 (project_go_spot_durations).
  const goDurations = useDurationCatalog('go', clientId);
  const spotDurations = useDurationCatalog('spot', clientId);
  const [client, setClient] = useState<Client | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [boughtScenarios, setBoughtScenarios] = useState<ScenarioData[]>([]);
  const [loadingScenarios, setLoadingScenarios] = useState(true);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [devices, setDevices] = useState<ClientDevice[]>([]);
  const [loadingDevices, setLoadingDevices] = useState(true);
  const [detailsCollapsed, setDetailsCollapsed] = useState(true);
  // Per-app tabs (Playground / Go / Spot). Each tab stacks that app's cards:
  // provisioning+billing first, then its data sections. All three tabs always
  // render (the enable toggle lives inside each tab); default is Playground.
  const [activeAppTab, setActiveAppTab] = useState<'playground' | 'go' | 'spot'>('playground');

  // Tag Hunter GO grants (mode='go' rows in client_scenarios). Managed
  // separately from the RFID/Playground grants above.
  interface GoGrant {
    scenario_id: string;
    title: string;
    uniqid: string;
    /** Challenges offered for this scenario in this app (project_go_spot_durations). */
    durations?: number[];
    /** Language picker policy for this scenario in this app (project_go_spot_player_languages). */
    player_languages?: PlayerLanguages;
    /** The languages this client may be served the scenario in. */
    scenario_languages?: string[];
    /** Who may play (project_go_spot_access_codes). */
    access_mode?: AccessMode;
  }
  const [goGrants, setGoGrants] = useState<GoGrant[]>([]);
  const [showAddGoModal, setShowAddGoModal] = useState(false);
  const [goAvailableScenarios, setGoAvailableScenarios] = useState<ScenarioData[]>([]);
  const [goSelScenario, setGoSelScenario] = useState('');
  const [goBusy, setGoBusy] = useState(false);

  // Tag Hunter Spot grants (mode='spot' rows in client_scenarios). Same shape as
  // GO grants but no bound pattern - Spot shows answer images on-screen and
  // shuffles them (project_taghunter_spot).
  const [spotGrants, setSpotGrants] = useState<GoGrant[]>([]);
  const [showAddSpotModal, setShowAddSpotModal] = useState(false);
  const [spotAvailableScenarios, setSpotAvailableScenarios] = useState<ScenarioData[]>([]);
  const [spotSelScenario, setSpotSelScenario] = useState('');
  const [spotBusy, setSpotBusy] = useState(false);

  // Admin-side cards CRUD: same shared editor used by CardsListView's drill-in.
  const clientIdNum = Number(clientId);
  const cardsApi = useMemo<CardsEditorApi>(
    () => ({
      list: () => adminCardsApi.listCards(clientIdNum),
      create: async (card) => {
        await adminCardsApi.createCard(clientIdNum, card);
      },
      update: async (id, fields) => {
        await adminCardsApi.updateCard(clientIdNum, id, fields);
      },
      remove: async (id) => {
        await adminCardsApi.deleteCard(clientIdNum, id);
      },
      importCsv: (file) => adminCardsApi.importCsv(clientIdNum, file),
    }),
    [clientIdNum]
  );

  const [formData, setFormData] = useState({
    email: '',
    name: '',
    company: '',
    phone: '',
    notes: '',
    billing_up_to_date: true,
    language: 'fr',
    update_channel: 'stable',
    // Per-app provisioning + billing (project_client_app_section).
    // Playground master on/off.
    playground_enabled: true,
    // Per-client Playground device cap (project_playground_max_devices_admin).
    max_devices: 6,
    // Tag Hunter GO flags. go_subscription_active is the GO billing-ok bool;
    // go_billing_grace_days is its grace clock (valid_until retired).
    go_enabled: false,
    go_subscription_active: true,
    go_billing_grace_days: 30,
    // Spot (future app) flags.
    spot_enabled: false,
    spot_billing_ok: true,
    spot_billing_grace_days: 30,
    // Emergency device-disable + billing auto-lock (Playground). project_client_device_lock.
    devices_disabled: false,
    billing_grace_days: 30,
    billing_reprieve_days: 7,
    // Statistics flags (admin-only; saved with the Client Details form).
    stats_excluded_global: false,
    stats_disabled: false,
    // Tester: sees unvalidated scenario languages (admin-only).
    sees_draft_languages: false,
    // Left out of Licenciés > Exporter les e-mails (admin-only).
    email_export_excluded: false,
  });
  const [resettingStats, setResettingStats] = useState(false);

  useEffect(() => {
    loadClient();
    loadScenarios();
    loadDevices();
    loadGoGrants();
    loadSpotGrants();
  }, [clientId]);

  const loadDevices = async () => {
    setLoadingDevices(true);
    try {
      const response = await authFetch(
        `${API_BASE_URL}/telemetry_admin.php?action=list_devices&client_id=${clientId}`,
        { credentials: 'include' }
      );
      if (response.ok) {
        const result = await response.json();
        setDevices(result.data || []);
      }
    } catch (err) {
      console.error('Error loading devices:', err);
    } finally {
      setLoadingDevices(false);
    }
  };

  // Per-device app-update channel override. '' means inherit the client channel.
  const setDeviceChannel = async (deviceId: number, value: string) => {
    // Optimistic: reflect the choice immediately, reload on completion.
    setDevices((prev) =>
      prev.map((d) => (d.id === deviceId ? { ...d, update_channel: value || null } : d))
    );
    try {
      await authFetch(`${API_BASE_URL}/telemetry_admin.php?action=set_device_channel`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ device_id: deviceId, update_channel: value || 'inherit' }),
      });
    } catch (err) {
      console.error('Error setting device channel:', err);
    } finally {
      void loadDevices();
    }
  };

  const loadScenarios = async () => {
    setLoadingScenarios(true);
    try {
      const response = await authFetch(`${API_BASE_URL}/client_scenarios.php?action=list&client_id=${clientId}`, {
        credentials: 'include',
      });
      if (response.ok) {
        const result = await response.json();
        setBoughtScenarios(result.data || []);
      }
    } catch (err) {
      console.error('Error loading scenarios:', err);
    } finally {
      setLoadingScenarios(false);
    }
  };

  // ---- Tag Hunter GO grants ----------------------------------------------
  const loadGoGrants = async () => {
    try {
      const response = await authFetch(
        `${API_BASE_URL}/client_scenarios.php?action=list_go&client_id=${clientId}`,
        { credentials: 'include' },
      );
      if (response.ok) {
        const result = await response.json();
        setGoGrants(result.data || []);
      }
    } catch (err) {
      console.error('Error loading GO grants:', err);
    }
  };

  const parseAdaptableGo = (s: ScenarioData): boolean => {
    try {
      const raw = (s as unknown as { data?: unknown }).data;
      const d = typeof raw === 'string' ? JSON.parse(raw) : raw;
      const gm = d?.game_meta ?? d?.data?.game_meta ?? null;
      return gm?.adaptable_go === true;
    } catch {
      return false;
    }
  };

  const parseAdaptableSpot = (s: ScenarioData): boolean => {
    try {
      const raw = (s as unknown as { data?: unknown }).data;
      const d = typeof raw === 'string' ? JSON.parse(raw) : raw;
      const gm = d?.game_meta ?? d?.data?.game_meta ?? null;
      return gm?.adaptable_spot === true;
    } catch {
      return false;
    }
  };

  const openAddGoModal = async () => {
    setGoSelScenario('');
    setShowAddGoModal(true);
    try {
      // GO-capable product scenarios not already granted. The GO answer-key
      // pattern is the scenario's own default (set in the scenario editor), so
      // there's nothing to pick here.
      const scenRes = await authFetch(`${API_BASE_URL}/scenarios.php?action=list`, { credentials: 'include' });
      if (scenRes.ok) {
        const r = await scenRes.json();
        const grantedIds = goGrants.map((g) => String(g.scenario_id));
        const goScenarios = (r.scenarios || []).filter(
          (s: ScenarioData) =>
            s.scenario_type === 'product' &&
            s.game_type === 'mystery' &&
            parseAdaptableGo(s) &&
            !grantedIds.includes(String(s.id)),
        );
        setGoAvailableScenarios(goScenarios);
      }
    } catch (err) {
      console.error('Error loading GO add data:', err);
    }
  };

  // Per-app Save buttons (project_client_app_section). Each persists only its own
  // app's fields so editing one app never clobbers another app's pending edits.
  const [savingPlayground, setSavingPlayground] = useState(false);
  const [savingGo, setSavingGo] = useState(false);
  const [savingSpot, setSavingSpot] = useState(false);

  const saveAppFields = async (
    fields: Partial<UpdateClientData>,
    okMsg: string,
    setBusy: (b: boolean) => void,
  ) => {
    setBusy(true);
    setError('');
    const { data, error } = await clientApi.updateClient({ id: clientId, ...fields });
    if (error) {
      setError(error);
    } else if (data) {
      setClient(data);
      setSuccess(okMsg);
      setTimeout(() => setSuccess(''), 3000);
    }
    setBusy(false);
  };

  const savePlaygroundApp = () =>
    saveAppFields(
      {
        playground_enabled: formData.playground_enabled,
        max_devices: formData.max_devices,
        update_channel: formData.update_channel,
        billing_up_to_date: formData.billing_up_to_date,
        billing_grace_days: formData.billing_grace_days,
        billing_reprieve_days: formData.billing_reprieve_days,
        devices_disabled: formData.devices_disabled,
      },
      'Paramètres Playground enregistrés',
      setSavingPlayground,
    );

  const saveGoApp = () =>
    saveAppFields(
      {
        go_enabled: formData.go_enabled,
        go_subscription_active: formData.go_subscription_active,
        go_billing_grace_days: formData.go_billing_grace_days,
      },
      'Paramètres GO enregistrés',
      setSavingGo,
    );

  const saveSpotApp = () =>
    saveAppFields(
      {
        spot_enabled: formData.spot_enabled,
        spot_billing_ok: formData.spot_billing_ok,
        spot_billing_grace_days: formData.spot_billing_grace_days,
      },
      'Paramètres Spot enregistrés',
      setSavingSpot,
    );

  const handleAddGoGrant = async () => {
    if (!goSelScenario) return;
    setGoBusy(true);
    try {
      const response = await authFetch(`${API_BASE_URL}/client_scenarios.php?action=add`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          client_id: clientId,
          scenario_id: goSelScenario,
          mode: 'go',
        }),
      });
      const result = await response.json();
      if (response.ok) {
        setSuccess('Scénario GO accordé');
        setTimeout(() => setSuccess(''), 3000);
        setShowAddGoModal(false);
        await loadGoGrants();
      } else {
        setError(result.error || "Impossible d'accorder le scénario GO");
      }
    } catch (err) {
      setError(`Impossible d'accorder le scénario GO : ${err instanceof Error ? err.message : 'Erreur inconnue'}`);
    } finally {
      setGoBusy(false);
    }
  };

  const handleRemoveGoGrant = async (scenarioId: string) => {
    setGoBusy(true);
    try {
      const response = await authFetch(`${API_BASE_URL}/client_scenarios.php?action=remove`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ client_id: clientId, scenario_id: scenarioId, mode: 'go' }),
      });
      if (response.ok) {
        setSuccess('Accès GO retiré');
        setTimeout(() => setSuccess(''), 3000);
        await loadGoGrants();
      }
    } catch (err) {
      console.error('Failed to remove GO grant:', err);
    } finally {
      setGoBusy(false);
    }
  };

  // ---- Tag Hunter Spot grants (mode='spot') -------------------------------
  // Mirrors the GO grant flow. Spot reuses the same GO-capable content
  // (adaptable_go) but is a distinct grant + has no answer-key pattern
  // (project_taghunter_spot).
  const loadSpotGrants = async () => {
    try {
      const response = await authFetch(
        `${API_BASE_URL}/client_scenarios.php?action=list_spot&client_id=${clientId}`,
        { credentials: 'include' },
      );
      if (response.ok) {
        const result = await response.json();
        setSpotGrants(result.data || []);
      }
    } catch (err) {
      console.error('Error loading Spot grants:', err);
    }
  };

  const openAddSpotModal = async () => {
    setSpotSelScenario('');
    setShowAddSpotModal(true);
    try {
      // Spot-capable product scenarios not already granted. Eligibility is the
      // scenario's own "Adaptable à Spot" flag (adaptable_spot), set in the
      // Mystery scenario editor - distinct from the GO flag.
      const scenRes = await authFetch(`${API_BASE_URL}/scenarios.php?action=list`, { credentials: 'include' });
      if (scenRes.ok) {
        const r = await scenRes.json();
        const grantedIds = spotGrants.map((g) => String(g.scenario_id));
        const spotScenarios = (r.scenarios || []).filter(
          (s: ScenarioData) =>
            s.scenario_type === 'product' &&
            s.game_type === 'mystery' &&
            parseAdaptableSpot(s) &&
            !grantedIds.includes(String(s.id)),
        );
        setSpotAvailableScenarios(spotScenarios);
      }
    } catch (err) {
      console.error('Error loading Spot add data:', err);
    }
  };

  const handleAddSpotGrant = async () => {
    if (!spotSelScenario) return;
    setSpotBusy(true);
    try {
      const response = await authFetch(`${API_BASE_URL}/client_scenarios.php?action=add`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          client_id: clientId,
          scenario_id: spotSelScenario,
          mode: 'spot',
        }),
      });
      const result = await response.json();
      if (response.ok) {
        setSuccess('Scénario Spot accordé');
        setTimeout(() => setSuccess(''), 3000);
        setShowAddSpotModal(false);
        await loadSpotGrants();
      } else {
        setError(result.error || "Impossible d'accorder le scénario Spot");
      }
    } catch (err) {
      setError(`Impossible d'accorder le scénario Spot : ${err instanceof Error ? err.message : 'Erreur inconnue'}`);
    } finally {
      setSpotBusy(false);
    }
  };

  const handleRemoveSpotGrant = async (scenarioId: string) => {
    setSpotBusy(true);
    try {
      const response = await authFetch(`${API_BASE_URL}/client_scenarios.php?action=remove`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ client_id: clientId, scenario_id: scenarioId, mode: 'spot' }),
      });
      if (response.ok) {
        setSuccess('Accès Spot retiré');
        setTimeout(() => setSuccess(''), 3000);
        await loadSpotGrants();
      }
    } catch (err) {
      console.error('Failed to remove Spot grant:', err);
    } finally {
      setSpotBusy(false);
    }
  };

  const loadClient = async () => {
    setLoading(true);
    const { data, error } = await clientApi.getClient(clientId);
    if (error) {
      setError(error);
    } else if (data) {
      setClient(data);
      setFormData({
        email: data.email,
        name: data.name || '',
        company: data.company || '',
        phone: data.phone || '',
        notes: data.notes || '',
        billing_up_to_date: data.billing_up_to_date ?? true,
        language: data.language || 'fr',
        update_channel: data.update_channel || 'stable',
        // Coerce to real booleans: the API may return TINYINT as 1/0 or even the
        // strings "1"/"0" (depends on PDO settings). A naive `?? false` would keep
        // a string "0" - truthy in JS (box shows checked) but falsy in PHP (saves
        // 0), i.e. "enabling GO doesn't save". `== 1` / `!!Number(...)` is robust.
        // playground_enabled defaults to true: a client row predating the column
        // (or any nullish value) must not read as disabled and hide Playground.
        playground_enabled: data.playground_enabled === undefined ? true : Number(data.playground_enabled) === 1,
        // Device cap: floor at 1, default 4 when a legacy row has no stored value.
        max_devices: Number(data.max_devices) >= 1 ? Number(data.max_devices) : 6,
        go_enabled: Number(data.go_enabled) === 1,
        // go_subscription_active defaults to true (up to date) when absent, like Spot.
        go_subscription_active: data.go_subscription_active === undefined ? true : Number(data.go_subscription_active) === 1,
        go_billing_grace_days: Number(data.go_billing_grace_days ?? 30),
        spot_enabled: Number(data.spot_enabled) === 1,
        // spot_billing_ok defaults to true (current) when absent.
        spot_billing_ok: data.spot_billing_ok === undefined ? true : Number(data.spot_billing_ok) === 1,
        spot_billing_grace_days: Number(data.spot_billing_grace_days ?? 30),
        // Same TINYINT coercion caveat as the GO flags above.
        devices_disabled: Number(data.devices_disabled) === 1,
        billing_grace_days: Number(data.billing_grace_days ?? 30),
        billing_reprieve_days: Number(data.billing_reprieve_days ?? 7),
        stats_excluded_global: Number(data.stats_excluded_global) === 1,
        stats_disabled: Number(data.stats_disabled) === 1,
        sees_draft_languages: Number(data.sees_draft_languages) === 1,
        email_export_excluded: Number(data.email_export_excluded) === 1,
      });
    }
    setLoading(false);
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setError('Veuillez téléverser un fichier image');
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      setError("L'image doit faire moins de 2 Mo");
      return;
    }

    setUploading(true);
    setError('');

    try {
      const formData = new FormData();
      formData.append('avatar', file);
      formData.append('client_id', clientId);

      const response = await authFetch(`${API_BASE_URL}/clients.php?action=upload_avatar`, {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });

      const result = await response.json();

      if (!response.ok || result.error) {
        throw new Error(result.error || "Échec du téléversement de l'avatar");
      }

      if (result.data) {
        setClient(result.data);
        setSuccess('Avatar téléversé');
        setTimeout(() => setSuccess(''), 3000);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Échec du téléversement de l'avatar");
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');

    // Identity only - per-app provisioning/billing lives in the Client App
    // section, each with its own Save button (project_client_app_section).
    const { data, error } = await clientApi.updateClient({
      id: clientId,
      email: formData.email,
      name: formData.name,
      company: formData.company,
      phone: formData.phone,
      notes: formData.notes,
      language: formData.language,
      stats_excluded_global: formData.stats_excluded_global,
      stats_disabled: formData.stats_disabled,
      sees_draft_languages: formData.sees_draft_languages,
      email_export_excluded: formData.email_export_excluded,
    });

    if (error) {
      setError(error);
    } else if (data) {
      setClient(data);
      setSuccess('Licencié mis à jour');
      setTimeout(() => setSuccess(''), 3000);
    }

    setSaving(false);
  };

  const handleResetStats = async () => {
    const who = client?.name || client?.company || client?.email || `#${clientId}`;
    if (!window.confirm(`Supprimer TOUTES les statistiques de parties enregistrées de ${who} ? Cette action est irréversible.`)) return;
    setResettingStats(true);
    setError('');
    setSuccess('');
    const result = await clientApi.resetStats(clientId);
    if (result.error) {
      setError(result.error);
    } else {
      setSuccess(`Statistiques réinitialisées (${result.deleted_games ?? 0} ${(result.deleted_games ?? 0) > 1 ? 'parties supprimées' : 'partie supprimée'})`);
      setTimeout(() => setSuccess(''), 3000);
    }
    setResettingStats(false);
  };

  // ── Device-lock status readout (project_client_device_lock) ───────────────
  // Reflects the SAVED state (client.billing_overdue_since is only stamped on
  // save), with a hint when the form has an unsaved Overdue flip pending.
  // Generic per-app billing clock (project_client_app_section). overdueSince is
  // the SAVED stamp (only written on save), graceDays the per-app window; the
  // lock engages once now > overdueSince + graceDays. Mirrors the playground's
  // offline computation. Shared by all three app subsections + the header.
  const lockDateFrom = (overdueSince: string | null | undefined, graceDays: number): Date | null => {
    if (!overdueSince) return null;
    const d = new Date(overdueSince);
    if (isNaN(d.getTime())) return null;
    d.setDate(d.getDate() + (graceDays || 0));
    return d;
  };

  const appBillingBadge = (opts: {
    billingOk: boolean;
    overdueSince?: string | null;
    graceDays: number;
    devicesDisabled?: boolean; // Playground-only emergency switch
  }): { label: string; cls: string } => {
    if (opts.devicesDisabled) {
      return { label: 'Désactivé', cls: 'bg-red-100 text-red-700' };
    }
    if (!opts.billingOk) {
      const lockDate = lockDateFrom(opts.overdueSince, opts.graceDays);
      if (lockDate && new Date() > lockDate) {
        return { label: 'Verrouillé (facturation)', cls: 'bg-red-100 text-red-700' };
      }
      return { label: 'Impayé', cls: 'bg-amber-100 text-amber-700' };
    }
    return { label: 'Actif', cls: 'bg-emerald-100 text-emerald-700' };
  };

  // Playground wrapper (used by the device-access panel + the Devices section).
  const billingLockDate = (): Date | null =>
    lockDateFrom(client?.billing_overdue_since, formData.billing_grace_days);

  const lockStatusBadge = (): { label: string; cls: string } =>
    appBillingBadge({
      billingOk: formData.billing_up_to_date,
      overdueSince: client?.billing_overdue_since,
      graceDays: formData.billing_grace_days,
      devicesDisabled: formData.devices_disabled,
    });

  const lockStatusDetail = (): string => {
    if (formData.devices_disabled) {
      return 'Tous les appareils de ce licencié sont bloqués : impossible de lancer ou de rejoindre une partie. Les opérateurs peuvent animer un événement par code de secours.';
    }
    if (!formData.billing_up_to_date) {
      const since = client?.billing_overdue_since;
      if (!since) {
        return `Enregistrez pour démarrer le compte à rebours de ${formData.billing_grace_days} jours ; les appareils fonctionnent jusqu'à son terme.`;
      }
      const lockDate = billingLockDate();
      const sinceStr = new Date(since).toLocaleDateString('fr-FR');
      const lockStr = lockDate ? lockDate.toLocaleDateString('fr-FR') : '-';
      if (lockDate && new Date() > lockDate) {
        return `Impayé depuis le ${sinceStr}. Les parties sont verrouillées depuis le ${lockStr} (un code de secours débloque un appareil pendant ${formData.billing_reprieve_days} ${formData.billing_reprieve_days > 1 ? 'jours' : 'jour'}).`;
      }
      return `Impayé depuis le ${sinceStr}. Les parties seront verrouillées le ${lockStr}, sauf si la facturation repasse à « À jour ».`;
    }
    return 'Les appareils peuvent lancer et rejoindre des parties normalement.';
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();

    if (newPassword !== confirmPassword) {
      setError('Les mots de passe ne correspondent pas');
      return;
    }

    if (newPassword.length < 8) {
      setError('Le mot de passe doit contenir au moins 8 caractères');
      return;
    }

    setChangingPassword(true);
    setError('');
    setSuccess('');

    const { error } = await clientApi.changePassword(clientId, newPassword);

    if (error) {
      setError(error);
    } else {
      setSuccess('Mot de passe modifié');
      setNewPassword('');
      setConfirmPassword('');
      setShowNewPassword(false);
      setShowConfirmPassword(false);
      setTimeout(() => setSuccess(''), 3000);
    }

    setChangingPassword(false);
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center py-12">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-slate-900"></div>
      </div>
    );
  }

  if (!client) {
    return (
      <div className="text-center py-12">
        <p className="text-slate-600">Licencié introuvable</p>
        <button
          onClick={onBack}
          className="mt-4 text-slate-900 hover:underline"
        >
          Retour
        </button>
      </div>
    );
  }

  return (
    <div>
      <button
        onClick={onBack}
        className="flex items-center space-x-2 text-slate-600 hover:text-slate-900 mb-6 transition-colors"
      >
        <ArrowLeft className="w-5 h-5" />
        <span>Retour aux licenciés</span>
      </button>

      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="p-8">
          <div className="flex items-start space-x-8 mb-8">
            <div className="flex-shrink-0">
              <div className="relative">
                {client.avatar_url ? (
                  <img
                    src={client.avatar_url}
                    alt={client.name || 'Avatar du licencié'}
                    className="w-32 h-32 rounded-full object-cover border-4 border-slate-100"
                  />
                ) : (
                  <div className="w-32 h-32 rounded-full bg-slate-100 flex items-center justify-center border-4 border-slate-100">
                    <User className="w-16 h-16 text-slate-400" />
                  </div>
                )}
                <label
                  htmlFor="avatar-upload"
                  className="absolute bottom-0 right-0 p-2 bg-slate-900 text-white rounded-full hover:bg-slate-800 cursor-pointer transition-all shadow-lg"
                >
                  {uploading ? (
                    <div className="animate-spin rounded-full h-5 w-5 border-2 border-white border-t-transparent"></div>
                  ) : (
                    <Upload className="w-5 h-5" />
                  )}
                  <input
                    id="avatar-upload"
                    type="file"
                    accept="image/*"
                    onChange={handleAvatarUpload}
                    className="hidden"
                    disabled={uploading}
                  />
                </label>
              </div>
              <p className="text-xs text-slate-500 text-center mt-2">
                2 Mo max.
              </p>
            </div>

            <div className="flex-1">
              <h2 className="text-2xl font-bold text-slate-900 mb-1">
                {client.name || 'Licencié sans nom'}
              </h2>
              <p className="text-slate-600 mb-4">{client.email}</p>
              <div className="flex flex-wrap gap-3">
                {/* Per-app billing mini-badges (project_client_app_section);
                    hidden for apps the client doesn't have enabled. */}
                {[
                  {
                    key: 'playground',
                    label: 'Playground',
                    enabled: formData.playground_enabled,
                    badge: appBillingBadge({
                      billingOk: formData.billing_up_to_date,
                      overdueSince: client.billing_overdue_since,
                      graceDays: formData.billing_grace_days,
                      devicesDisabled: formData.devices_disabled,
                    }),
                  },
                  {
                    key: 'go',
                    label: 'GO',
                    enabled: formData.go_enabled,
                    badge: appBillingBadge({
                      billingOk: formData.go_subscription_active,
                      overdueSince: client.go_billing_overdue_since,
                      graceDays: formData.go_billing_grace_days,
                    }),
                  },
                  {
                    key: 'spot',
                    label: 'Spot',
                    enabled: formData.spot_enabled,
                    badge: appBillingBadge({
                      billingOk: formData.spot_billing_ok,
                      overdueSince: client.spot_billing_overdue_since,
                      graceDays: formData.spot_billing_grace_days,
                    }),
                  },
                ]
                  .filter((a) => a.enabled)
                  .map((a) => (
                    <span
                      key={a.key}
                      className={`inline-flex items-center px-3 py-1 rounded-full text-sm font-medium ${a.badge.cls}`}
                    >
                      {a.label} : {a.badge.label}
                    </span>
                  ))}
              </div>
            </div>
          </div>

          {(error || success) && (
            <div className={`mb-6 p-3 rounded-lg text-sm ${
              error
                ? 'bg-red-50 border border-red-200 text-red-600'
                : 'bg-green-50 border border-green-200 text-green-600'
            }`}>
              {error || success}
            </div>
          )}

          <div className={`flex items-center justify-between border-t border-slate-200 pt-6 ${detailsCollapsed ? '' : 'mb-6'}`}>
            <button
              type="button"
              onClick={() => setDetailsCollapsed((c) => !c)}
              aria-expanded={!detailsCollapsed}
              className="flex items-center space-x-3 text-left group"
            >
              {detailsCollapsed ? (
                <ChevronRight className="w-5 h-5 text-slate-500 group-hover:text-slate-700 transition-colors" />
              ) : (
                <ChevronDown className="w-5 h-5 text-slate-500 group-hover:text-slate-700 transition-colors" />
              )}
              <User className="w-6 h-6 text-slate-700" />
              <h3 className="text-xl font-bold text-slate-900">Informations du licencié</h3>
            </button>
          </div>

          {!detailsCollapsed && (
          <>
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  E-mail *
                </label>
                <input
                  type="email"
                  required
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  placeholder="licensee@example.com"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  Nom
                </label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  placeholder="Jean Dupont"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  Société
                </label>
                <input
                  type="text"
                  value={formData.company}
                  onChange={(e) => setFormData({ ...formData, company: e.target.value })}
                  className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  placeholder="Société SAS"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  Téléphone
                </label>
                <input
                  type="tel"
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  placeholder="+33 6 12 34 56 78"
                />
              </div>

            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">
                Langue
              </label>
              <select
                value={formData.language}
                onChange={(e) => setFormData({ ...formData, language: e.target.value })}
                className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              >
                <option value="fr">Français</option>
                <option value="en">English</option>
                <option value="es">Español</option>
              </select>
              <p className="mt-1 text-xs text-slate-500">
                Langue de l'interface Studio du licencié, langue par défaut de l'accueil Playground et des nouveaux scénarios qu'il crée.
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">
                Notes
              </label>
              <textarea
                value={formData.notes}
                onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                rows={4}
                className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                placeholder="Informations complémentaires sur le licencié…"
              />
            </div>

            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={formData.email_export_excluded}
                onChange={(e) => setFormData({ ...formData, email_export_excluded: e.target.checked })}
                className="mt-1 w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
              />
              <span>
                <span className="block text-sm font-medium text-slate-700">Exclure de l'export des e-mails</span>
                <span className="block text-xs text-slate-500">
                  Ce licencié n'apparaît pas dans Licenciés › Exporter les e-mails (sauf si vous y cochez « Inclure les licenciés exclus de l'export »).
                </span>
              </span>
            </label>

            <div className="pt-4 border-t border-slate-200 space-y-3">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-5 h-5 text-slate-700" />
                <h4 className="text-lg font-bold text-slate-900">Statistiques</h4>
              </div>
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formData.stats_excluded_global || formData.stats_disabled}
                  disabled={formData.stats_disabled}
                  onChange={(e) => setFormData({ ...formData, stats_excluded_global: e.target.checked })}
                  className="mt-1 w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900 disabled:opacity-50"
                />
                <span>
                  <span className="block text-sm font-medium text-slate-700">Pas de statistiques globales pour ce compte</span>
                  <span className="block text-xs text-slate-500">
                    Les parties restent enregistrées et visibles par le licencié, mais sont exclues des statistiques globales.
                  </span>
                </span>
              </label>
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formData.stats_disabled}
                  onChange={(e) => setFormData({ ...formData, stats_disabled: e.target.checked })}
                  className="mt-1 w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                />
                <span>
                  <span className="block text-sm font-medium text-slate-700">Aucune statistique</span>
                  <span className="block text-xs text-slate-500">
                    Les nouvelles parties de ce licencié ne sont pas enregistrées. Les statistiques existantes sont conservées jusqu'à leur réinitialisation.
                  </span>
                </span>
              </label>
              <button
                type="button"
                onClick={handleResetStats}
                disabled={resettingStats}
                className="inline-flex items-center gap-2 px-4 py-2 border border-red-300 text-red-700 rounded-lg hover:bg-red-50 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <RotateCcw className="w-4 h-4" />
                {resettingStats ? 'Réinitialisation…' : 'Réinitialiser les statistiques'}
              </button>
            </div>

            <div className="pt-4 border-t border-slate-200 space-y-3">
              <h4 className="text-lg font-bold text-slate-900">Traductions</h4>
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formData.sees_draft_languages}
                  onChange={(e) => setFormData({ ...formData, sees_draft_languages: e.target.checked })}
                  className="mt-1 w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                />
                <span>
                  <span className="block text-sm font-medium text-slate-700">Voit les langues en brouillon (testeur)</span>
                  <span className="block text-xs text-slate-500">
                    Le Studio et les Playground de ce licencié reçoivent aussi les langues de scénario encore en brouillon dans
                    Admin › Traductions, pour tester une traduction sur le matériel réel avant de la valider.
                  </span>
                </span>
              </label>
            </div>

            <div className="flex justify-end space-x-3 pt-4 border-t border-slate-200">
              <button
                type="button"
                onClick={onBack}
                className="px-6 py-2 border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 transition-all"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-6 py-2 bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {saving ? 'Enregistrement…' : 'Enregistrer'}
              </button>
            </div>
          </form>

          {/* Change password - lives inside Client Details (separate form so it
              submits independently of the identity fields above). */}
          <form onSubmit={handlePasswordChange} className="space-y-4 max-w-md mt-6 pt-6 border-t border-slate-200">
            <div className="flex items-center gap-2">
              <Key className="w-5 h-5 text-slate-700" />
              <h4 className="text-lg font-bold text-slate-900">Changer le mot de passe</h4>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">
                Nouveau mot de passe
              </label>
              <div className="relative">
                <input
                  type={showNewPassword ? "text" : "password"}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-4 py-2 pr-12 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  placeholder="Saisir le nouveau mot de passe"
                  minLength={8}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword(!showNewPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors"
                >
                  {showNewPassword ? (
                    <EyeOff className="w-5 h-5" />
                  ) : (
                    <Eye className="w-5 h-5" />
                  )}
                </button>
              </div>
              <p className="text-xs text-slate-500 mt-1">8 caractères minimum</p>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">
                Confirmer le nouveau mot de passe
              </label>
              <div className="relative">
                <input
                  type={showConfirmPassword ? "text" : "password"}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full px-4 py-2 pr-12 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  placeholder="Confirmer le nouveau mot de passe"
                  minLength={8}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors"
                >
                  {showConfirmPassword ? (
                    <EyeOff className="w-5 h-5" />
                  ) : (
                    <Eye className="w-5 h-5" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={changingPassword || !newPassword || !confirmPassword}
              className="px-6 py-2 bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {changingPassword ? 'Modification…' : 'Changer le mot de passe'}
            </button>
          </form>
          </>
          )}
        </div>
      </div>

      {/* D-063: files made for this licensee alone (whatever its products). */}
      <ClientPrivateResourcesCard clientId={Number(clientId)} />

      {/* ── Per-app tabs (Playground / Go / Spot). All three always render; the
          enable toggle lives inside each tab. Disabled apps show an "Off" pill. ── */}
      <div className="mt-6 flex gap-2 border-b border-slate-200">
        {([
          { key: 'playground', label: 'Playground', enabled: formData.playground_enabled },
          { key: 'go', label: 'Go', enabled: formData.go_enabled },
          { key: 'spot', label: 'Spot', enabled: formData.spot_enabled },
        ] as const).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveAppTab(tab.key)}
            className={`flex items-center gap-2 px-5 py-3 -mb-px border-b-2 font-medium text-sm transition-colors ${
              activeAppTab === tab.key
                ? 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            {tab.label}
            {!tab.enabled && (
              <span className="px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-400 text-[10px] font-semibold uppercase tracking-wide">
                Désactivé
              </span>
            )}
          </button>
        ))}
      </div>

      {/* ═══════════════ Playground tab ═══════════════ */}
      {activeAppTab === 'playground' && (
        <>
          {/* Provisioning & billing (project_client_app_section) */}
          {(() => {
            const badge = appBillingBadge({
              billingOk: formData.billing_up_to_date,
              overdueSince: client?.billing_overdue_since,
              graceDays: formData.billing_grace_days,
              devicesDisabled: formData.devices_disabled,
            });
            return (
              <CollapsibleSection
                icon={<Smartphone className="w-6 h-6 text-slate-700" />}
                title="Activation et facturation"
                headerRight={
                  <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${badge.cls}`}>
                    {badge.label}
                  </span>
                }
              >
                <div className="space-y-4">

                {/* App enabled (master on/off) */}
                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.playground_enabled}
                    onChange={(e) => setFormData({ ...formData, playground_enabled: e.target.checked })}
                    className="w-4 h-4 rounded text-slate-900 focus:ring-slate-900"
                  />
                  <span className="text-slate-700">
                    Application activée <span className="text-slate-400">(le licencié possède Playground ; la désactiver refuse la connexion et le lancement)</span>
                  </span>
                </label>

                {/* Max devices (per-client device cap) */}
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">Nombre max. d'appareils</label>
                  <input
                    type="number"
                    min={1}
                    value={formData.max_devices}
                    onChange={(e) => setFormData({ ...formData, max_devices: Math.max(1, Number(e.target.value) || 1) })}
                    className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                  <p className="mt-1 text-xs text-slate-500">
                    Nombre maximum d'appareils connectés en même temps. Une fois atteint, connecter un nouvel
                    appareil oblige à en déconnecter un autre. Baisser cette valeur ne déconnecte pas les appareils
                    déjà connectés ; elle ne limite que la prochaine connexion.
                  </p>
                </div>

                {/* Billing status */}
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">Statut de facturation</label>
                  <div className="flex gap-4">
                    <label className="flex items-center space-x-3 cursor-pointer">
                      <input
                        type="radio"
                        name="pg_billing"
                        checked={formData.billing_up_to_date === true}
                        onChange={() => setFormData({ ...formData, billing_up_to_date: true })}
                        className="w-4 h-4 text-slate-900 focus:ring-slate-900"
                      />
                      <span className="text-slate-700">À jour</span>
                    </label>
                    <label className="flex items-center space-x-3 cursor-pointer">
                      <input
                        type="radio"
                        name="pg_billing"
                        checked={formData.billing_up_to_date === false}
                        onChange={() => setFormData({ ...formData, billing_up_to_date: false })}
                        className="w-4 h-4 text-slate-900 focus:ring-slate-900"
                      />
                      <span className="text-slate-700">Impayé</span>
                    </label>
                  </div>
                </div>

                {/* Billing grace */}
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">Délai de grâce (jours)</label>
                  <input
                    type="number"
                    min={0}
                    value={formData.billing_grace_days}
                    onChange={(e) => setFormData({ ...formData, billing_grace_days: Math.max(0, Number(e.target.value) || 0) })}
                    className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                  <p className="mt-1 text-xs text-slate-500">
                    Nombre de jours après le passage en « Impayé » avant que les appareils de ce licencié ne puissent plus lancer ou rejoindre de parties.
                  </p>
                </div>

                {/* App update channel (Playground-only) */}
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">Canal de mise à jour de l'application</label>
                  <select
                    value={formData.update_channel}
                    onChange={(e) => setFormData({ ...formData, update_channel: e.target.value })}
                    className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  >
                    <option value="stable">Stable</option>
                    <option value="test">Test (testeur)</option>
                  </select>
                  <p className="mt-1 text-xs text-slate-500">
                    Canal de versions depuis lequel les appareils Playground de ce licencié téléchargent les mises à jour. Choisissez
                    Test pour faire de ce compte un testeur. Chaque appareil peut le remplacer dans la section Appareils.
                  </p>
                </div>

                {/* Recovery reprieve (Playground-only) */}
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">Sursis par code de secours (jours)</label>
                  <input
                    type="number"
                    min={0}
                    value={formData.billing_reprieve_days}
                    onChange={(e) => setFormData({ ...formData, billing_reprieve_days: Math.max(0, Number(e.target.value) || 0) })}
                    className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                  <p className="mt-1 text-xs text-slate-500">
                    Durée pendant laquelle un code de secours débloque le lancement sur un appareil avant reverrouillage.
                  </p>
                </div>

                {/* Device access (Playground-only emergency switch + live status) */}
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm font-semibold text-slate-900">Accès des appareils</span>
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${badge.cls}`}>
                      {badge.label}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">{lockStatusDetail()}</p>
                  <label className="flex items-center space-x-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.devices_disabled}
                      onChange={(e) => setFormData({ ...formData, devices_disabled: e.target.checked })}
                      className="w-4 h-4 text-red-600 focus:ring-red-600 rounded"
                    />
                    <span className="text-sm text-slate-700">
                      Désactiver tous les appareils maintenant (urgence) - bloque le lancement et la connexion aux parties jusqu'à ce que la case soit décochée ou qu'un code de secours soit utilisé.
                    </span>
                  </label>
                </div>

                <div className="flex justify-end">
                  <button
                    onClick={savePlaygroundApp}
                    disabled={savingPlayground}
                    className="px-5 py-2 bg-slate-900 text-white rounded-lg text-sm font-medium hover:bg-slate-800 disabled:opacity-50"
                  >
                    {savingPlayground ? 'Enregistrement…' : 'Enregistrer Playground'}
                  </button>
                </div>
                </div>
              </CollapsibleSection>
            );
          })()}

      {/* The licensee's own customers (project_licensee_customers). Admins can
          edit and merge on the licensee's behalf. */}
      <CollapsibleSection
        icon={<Building2 className="w-6 h-6 text-slate-700" />}
        title="Clients"
        defaultCollapsed
      >
        <AdminCustomersSection clientId={Number(clientId)} />
      </CollapsibleSection>

      {/* Main + shipping addresses + website/social links, same form as the licensee's Mon compte. */}
      <CollapsibleSection
        icon={<MapPin className="w-6 h-6 text-slate-700" />}
        title="Adresses et liens"
        defaultCollapsed
      >
        <AddressesForm clientId={Number(clientId)} />
      </CollapsibleSection>

      {/* Events / online ticketing: switch, commission, slug, legal + Stripe state. */}
      <CollapsibleSection
        icon={<Ticket className="w-6 h-6 text-slate-700" />}
        title="Événements"
        defaultCollapsed
      >
        <AdminEventsSection clientId={Number(clientId)} />
      </CollapsibleSection>

      <CollapsibleSection
        icon={<Smartphone className="w-6 h-6 text-slate-700" />}
        title="Appareils"
        defaultCollapsed
        headerRight={
          <span className="text-sm text-slate-600">
            {devices.length} {devices.length > 1 ? 'appareils' : 'appareil'}
          </span>
        }
      >
          {loadingDevices ? (
            <div className="flex justify-center py-8">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-slate-900"></div>
            </div>
          ) : devices.length === 0 ? (
            <div className="text-center py-12 bg-slate-50 rounded-lg">
              <Smartphone className="w-12 h-12 text-slate-400 mx-auto mb-3" />
              <p className="text-slate-600">Aucun appareil enregistré</p>
              <p className="text-sm text-slate-500 mt-1">
                Les installations Playground apparaissent ici dès qu'elles se connectent au compte de ce licencié
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {devices.map((device) => (
                <div
                  key={device.id}
                  className="border border-slate-200 rounded-lg p-6 hover:border-slate-300 transition-colors"
                >
                  <div className="flex items-center space-x-3 mb-4">
                    <div className="w-12 h-12 bg-slate-100 rounded-lg flex items-center justify-center flex-shrink-0">
                      <Smartphone className="w-6 h-6 text-slate-700" />
                    </div>
                    <div className="min-w-0">
                      <h4 className="font-semibold text-slate-900 truncate">
                        {device.display_name || device.device_label || 'Appareil'}
                      </h4>
                      <p
                        className="text-xs text-slate-500 font-mono truncate"
                        title={device.device_uniq}
                      >
                        {device.device_uniq}
                      </p>
                      {device.is_default_mother ? (
                        <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 border border-indigo-200">
                          <Server className="w-3 h-3" /> Poste mère
                        </span>
                      ) : null}
                      {(() => {
                        // Device-lock badge (project_client_device_lock). A live
                        // reprieve wins; otherwise reflect the client-level lock.
                        const reprieveActive =
                          device.billing_reprieve_until &&
                          new Date(device.billing_reprieve_until) > new Date();
                        if (reprieveActive) {
                          return (
                            <span className="mt-1 ml-1 inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700 border border-amber-200">
                              <KeyRound className="w-3 h-3" /> Sursis jusqu'au{' '}
                              {new Date(device.billing_reprieve_until as string).toLocaleDateString('fr-FR')}
                            </span>
                          );
                        }
                        const clientLocked =
                          formData.devices_disabled ||
                          (lockStatusBadge().label === 'Verrouillé (facturation)');
                        if (clientLocked) {
                          return (
                            <span className="mt-1 ml-1 inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-700 border border-red-200">
                              <Lock className="w-3 h-3" /> Verrouillé
                            </span>
                          );
                        }
                        return null;
                      })()}
                    </div>
                  </div>

                  <div className="space-y-3 pt-4 border-t border-slate-100">
                    <div className="flex items-center space-x-2 text-sm">
                      <Package className="w-4 h-4 text-slate-400 flex-shrink-0" />
                      <span className="text-slate-600">
                        <span className="font-medium text-slate-700">Playground :</span>{' '}
                        {device.app_version || '-'}
                      </span>
                    </div>
                    <div className="flex items-center space-x-2 text-sm">
                      <Monitor className="w-4 h-4 text-slate-400 flex-shrink-0" />
                      <span className="text-slate-600">
                        <span className="font-medium text-slate-700">OS :</span>{' '}
                        {device.os
                          ? `${device.os}${device.os_version ? ' ' + device.os_version : ''}`
                          : '-'}
                      </span>
                    </div>
                    <div className="flex items-center space-x-2 text-sm">
                      <Calendar className="w-4 h-4 text-slate-400 flex-shrink-0" />
                      <span className="text-slate-600">
                        <span className="font-medium text-slate-700">Vu pour la dernière fois :</span>{' '}
                        {formatRelative(device.last_seen_at)}
                      </span>
                    </div>
                    <div className="flex items-center space-x-2 text-sm">
                      <Package className="w-4 h-4 text-slate-400 flex-shrink-0" />
                      <label className="text-slate-600 flex items-center gap-2 w-full">
                        <span className="font-medium text-slate-700 whitespace-nowrap">Canal de mise à jour :</span>
                        <select
                          value={device.update_channel || ''}
                          onChange={(e) => void setDeviceChannel(device.id, e.target.value)}
                          className="flex-1 min-w-0 px-2 py-1 border border-slate-300 rounded text-xs focus:outline-none focus:ring-2 focus:ring-slate-900"
                        >
                          <option value="">Hérité ({formData.update_channel})</option>
                          <option value="stable">Stable</option>
                          <option value="test">Test</option>
                        </select>
                      </label>
                    </div>
                    {device.update_channel === 'test' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700 border border-amber-200">
                        Appareil testeur
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
      </CollapsibleSection>

      <CollapsibleSection
        icon={<ShieldCheck className="w-6 h-6 text-slate-700" />}
        title="Codes de secours"
        defaultCollapsed
      >
        <RecoveryCodesPanel clientId={clientIdNum} />
      </CollapsibleSection>

      <div className="mt-6">
        <CardsRegistryEditor
          api={cardsApi}
          title="Puces"
          description="Enregistrer, modifier, supprimer ou importer en masse les puces de ce licencié."
          collapsible
          defaultCollapsed
        />
      </div>

      <CollapsibleSection
        icon={<GamepadIcon className="w-6 h-6 text-slate-700" />}
        title="Types de jeu"
        defaultCollapsed
      >
        <ClientGameTypesPanel clientId={clientIdNum} />
      </CollapsibleSection>

      {/* Mystery scoring defaults (by age + per scenario) - the same editor the
          licensee sees at /my/mystery-scoring. Overrides scenario values in the
          playground. */}
      <CollapsibleSection
        icon={<Calculator className="w-6 h-6 text-slate-700" />}
        title="Barème Mystery"
        defaultCollapsed
      >
        <MysteryScoringEditor clientId={clientIdNum} />
      </CollapsibleSection>

      <CollapsibleSection
        icon={<ShoppingCart className="w-6 h-6 text-slate-700" />}
        title="Scénarios produits"
        defaultCollapsed
        headerRight={
          <>
            <span className="text-sm text-slate-600">
              {boughtScenarios.filter(s => s.scenario_type === 'product').length} au total
            </span>
          </>
        }
      >
          {loadingScenarios ? (
            <div className="flex justify-center py-8">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-slate-900"></div>
            </div>
          ) : boughtScenarios.filter(s => s.scenario_type === 'product').length === 0 ? (
            <div className="text-center py-12 bg-slate-50 rounded-lg">
              <ShoppingCart className="w-12 h-12 text-slate-400 mx-auto mb-3" />
              <p className="text-slate-600">Aucun scénario produit attribué</p>
              <p className="text-sm text-slate-500 mt-1">
                Les scénarios produits publiés apparaissent ici automatiquement
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="space-y-2">
                {boughtScenarios.filter(s => s.scenario_type === 'product').map((scenario) => (
                  <div
                    key={scenario.id}
                    className="border border-amber-200 bg-amber-50/30 rounded-lg px-4 py-3 hover:border-amber-300 transition-colors flex items-center gap-3"
                  >
                    {scenario.game_type && (
                      <GameTypeIcon type={scenario.game_type} className="w-5 h-5 text-slate-400 flex-shrink-0" />
                    )}
                    <h4 className="font-semibold text-slate-900 truncate">
                      {scenario.title}
                    </h4>
                    <span className="text-xs px-2 py-0.5 bg-amber-100 text-amber-800 rounded-full font-medium flex-shrink-0">
                      Produit
                    </span>
                    {scenario.status && (
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium capitalize flex-shrink-0 ${
                        scenario.status === 'published'
                          ? 'bg-green-100 text-green-700'
                          : scenario.status === 'archived'
                          ? 'bg-slate-200 text-slate-600'
                          : 'bg-orange-100 text-orange-700'
                      }`}>
                        {scenario.status === 'published' ? 'Publié' : scenario.status === 'archived' ? 'Archivé' : scenario.status === 'draft' ? 'Brouillon' : scenario.status}
                      </span>
                    )}
                    {scenario.uniqid && (
                      <span className="text-xs text-slate-500 font-mono truncate hidden sm:inline" title={scenario.uniqid}>
                        {scenario.uniqid}
                      </span>
                    )}
                    <div className="flex-1" />
                  </div>
                ))}
              </div>

              <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg">
                <p className="text-sm text-amber-800">
                  Tout scénario produit publié dans la langue de ce licencié lui est automatiquement disponible.
                  Les scénarios Tag Hunter GO / Spot sont accordés à la main dans leurs propres sections.
                </p>
              </div>
            </div>
          )}
      </CollapsibleSection>

      <CollapsibleSection
        icon={<FileText className="w-6 h-6 text-slate-700" />}
        title="Scénarios personnalisés"
        defaultCollapsed
        headerRight={
          <span className="text-sm text-slate-600">
            {boughtScenarios.filter(s => s.scenario_type === 'custom').length} au total
          </span>
        }
      >
          {loadingScenarios ? (
            <div className="flex justify-center py-8">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-slate-900"></div>
            </div>
          ) : boughtScenarios.filter(s => s.scenario_type === 'custom').length === 0 ? (
            <div className="text-center py-12 bg-slate-50 rounded-lg">
              <FileText className="w-12 h-12 text-slate-400 mx-auto mb-3" />
              <p className="text-slate-600">Aucun scénario personnalisé</p>
              <p className="text-sm text-slate-500 mt-1">
                Les scénarios personnalisés créés par ce licencié apparaîtront ici
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {boughtScenarios.filter(s => s.scenario_type === 'custom').map((scenario) => (
                <div
                  key={scenario.id}
                  className="border border-blue-200 bg-blue-50/30 rounded-lg p-6 hover:border-blue-300 transition-colors"
                >
                  <div className="flex items-start gap-2 mb-1">
                    <h4 className="text-lg font-semibold text-slate-900">
                      {scenario.title}
                    </h4>
                    <span className="text-xs px-2 py-1 bg-blue-100 text-blue-800 rounded-full font-medium">
                      Personnalisé
                    </span>
                    {scenario.status && (
                      <span className={`text-xs px-2 py-1 rounded-full font-medium capitalize ${
                        scenario.status === 'published'
                          ? 'bg-green-100 text-green-700'
                          : scenario.status === 'archived'
                          ? 'bg-slate-200 text-slate-600'
                          : 'bg-orange-100 text-orange-700'
                      }`}>
                        {scenario.status === 'published' ? 'Publié' : scenario.status === 'archived' ? 'Archivé' : scenario.status === 'draft' ? 'Brouillon' : scenario.status}
                      </span>
                    )}
                  </div>
                  {scenario.description && (
                    <p className="text-slate-600 text-sm leading-relaxed mb-4">
                      {scenario.description}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-4 pt-4 border-t border-blue-100">
                    {scenario.game_type && (
                      <div className="flex items-center space-x-2 text-sm">
                        <GamepadIcon className="w-4 h-4 text-slate-400" />
                        <span className="text-slate-600">
                          <span className="font-medium text-slate-700">Type de jeu :</span>{' '}
                          {gameTypeLabel(scenario.game_type)}
                        </span>
                      </div>
                    )}
                    {scenario.uniqid && (
                      <div className="flex items-center space-x-2 text-sm">
                        <FileText className="w-4 h-4 text-slate-400" />
                        <span className="text-slate-600">
                          <span className="font-medium text-slate-700">ID :</span>{' '}
                          {scenario.uniqid}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
      </CollapsibleSection>

        </>
      )}

      {/* ═══════════════ Go tab ═══════════════ */}
      {activeAppTab === 'go' && (
        <>
          {/* Provisioning & billing (project_client_app_section) */}
          {(() => {
            const badge = appBillingBadge({
              billingOk: formData.go_subscription_active,
              overdueSince: client?.go_billing_overdue_since,
              graceDays: formData.go_billing_grace_days,
            });
            return (
              <CollapsibleSection
                icon={<Power className="w-6 h-6 text-emerald-600" />}
                title="Activation et facturation"
                headerRight={
                  formData.go_enabled ? (
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${badge.cls}`}>
                      {badge.label}
                    </span>
                  ) : undefined
                }
              >
                <div className="space-y-4">
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.go_enabled}
                      onChange={(e) => setFormData({ ...formData, go_enabled: e.target.checked })}
                      className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
                    />
                    <span className="text-slate-700">
                      Application activée <span className="text-slate-400">(le licencié possède le produit GO ; la désactiver refuse GO)</span>
                    </span>
                  </label>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">Statut de facturation</label>
                    <div className="flex gap-4">
                      <label className="flex items-center space-x-3 cursor-pointer">
                        <input
                          type="radio"
                          name="go_billing"
                          checked={formData.go_subscription_active === true}
                          onChange={() => setFormData({ ...formData, go_subscription_active: true })}
                          className="w-4 h-4 text-emerald-600 focus:ring-emerald-500"
                        />
                        <span className="text-slate-700">À jour</span>
                      </label>
                      <label className="flex items-center space-x-3 cursor-pointer">
                        <input
                          type="radio"
                          name="go_billing"
                          checked={formData.go_subscription_active === false}
                          onChange={() => setFormData({ ...formData, go_subscription_active: false })}
                          className="w-4 h-4 text-emerald-600 focus:ring-emerald-500"
                        />
                        <span className="text-slate-700">Impayé</span>
                      </label>
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">Délai de grâce (jours)</label>
                    <input
                      type="number"
                      min={0}
                      value={formData.go_billing_grace_days}
                      onChange={(e) => setFormData({ ...formData, go_billing_grace_days: Math.max(0, Number(e.target.value) || 0) })}
                      className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                    <p className="mt-1 text-xs text-slate-500">
                      Nombre de jours après le passage en « Impayé » avant le verrouillage de GO. Pas de sursis par code de secours (Playground uniquement).
                    </p>
                  </div>

                  <div className="flex justify-end">
                    <button
                      onClick={saveGoApp}
                      disabled={savingGo}
                      className="px-5 py-2 bg-emerald-600 text-white rounded-lg text-sm font-medium hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {savingGo ? 'Enregistrement…' : 'Enregistrer GO'}
                    </button>
                  </div>

                  {/* D-048: closure periods (no new game, not billed). Saves on its own, not with the button above. */}
                  <AppPauseAdminCard clientId={clientId} app="go" embedded />
                </div>
              </CollapsibleSection>
            );
          })()}

      <CollapsibleSection
        icon={<FileText className="w-6 h-6 text-emerald-600" />}
        title="Scénarios GO"
        defaultCollapsed
        headerRight={
          <>
            {formData.go_enabled ? (
              <button
                onClick={openAddGoModal}
                className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-all"
              >
                <Plus className="w-4 h-4" />
                Accorder un scénario GO
              </button>
            ) : (
              <span className="text-xs text-amber-600">Activez GO dans « Activation et facturation » pour accorder des scénarios</span>
            )}
            <span className="text-sm text-slate-600">{goGrants.length} au total</span>
          </>
        }
      >
        {/* GO capability + billing flags now live in the Client App section
            (project_client_app_section). This section keeps only the grants. */}
        <p className="mb-5 text-sm text-slate-500">
          Gérez l'activation et la facturation de GO dans la carte <span className="font-medium text-slate-700">Activation et facturation</span> ci-dessus.
        </p>

        <DurationCatalogCard
          catalog={goDurations.catalog}
          onSave={goDurations.save}
          loading={goDurations.loading}
        />
        <TrustedDevicesCard clientId={clientId} app="go" />

        {goGrants.length === 0 ? (
          <div className="text-center py-12 bg-slate-50 rounded-lg">
            <FileText className="w-12 h-12 text-slate-400 mx-auto mb-3" />
            <p className="text-slate-600">Aucun scénario GO accordé</p>
            <p className="text-sm text-slate-500 mt-1">
              Accordez un scénario Mystery compatible GO et associez son modèle de plaque.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {goGrants.map((g) => (
              <div
                key={g.scenario_id}
                className="flex items-center justify-between border border-emerald-200 bg-emerald-50/30 rounded-lg p-4"
              >
                <div className="min-w-0 flex-1 pr-4">
                  <h4 className="font-semibold text-slate-900">{g.title}</h4>
                  <p className="text-sm text-slate-500">Utilise le modèle GO par défaut du scénario.</p>
                  {/* Same control the client has on its QR page — support can set
                      the challenges up on the client's behalf. */}
                  <div className="mt-3">
                    <ScenarioDurationPicker
                      clientId={clientId}
                      scenarioId={g.scenario_id}
                      app="go"
                      catalog={goDurations.catalog}
                      initial={g.durations ?? []}
                    />
                  </div>
                  <div className="mt-3">
                    <ScenarioLanguagePicker
                      clientId={clientId}
                      scenarioId={g.scenario_id}
                      app="go"
                      scenarioLanguages={g.scenario_languages ?? []}
                      initial={g.player_languages}
                    />
                  </div>
                  <div className="mt-3">
                    <ScenarioAccessPicker
                      clientId={clientId}
                      playerClientId={clientId}
                      scenarioId={g.scenario_id}
                      scenarioTitle={g.title}
                      app="go"
                      initial={g.access_mode}
                    />
                  </div>
                </div>
                {/* The licensee's player QR for this scenario (same as its own QR page). */}
                <div className="flex shrink-0 flex-col items-center gap-2">
                  <AdminGrantQrCode
                    clientId={clientId}
                    clientName={client?.name ?? ''}
                    scenarioId={g.scenario_id}
                    scenarioTitle={g.title}
                    app="go"
                  />
                  <button
                    onClick={() => handleRemoveGoGrant(g.scenario_id)}
                    disabled={goBusy}
                    className="px-3 py-1.5 text-sm text-red-600 hover:bg-red-50 rounded-lg disabled:opacity-50"
                  >
                    Retirer
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CollapsibleSection>

        </>
      )}

      {/* ═══════════════ Spot tab ═══════════════ */}
      {activeAppTab === 'spot' && (
        <>
          {/* Provisioning & billing (project_client_app_section) */}
          {(() => {
            const badge = appBillingBadge({
              billingOk: formData.spot_billing_ok,
              overdueSince: client?.spot_billing_overdue_since,
              graceDays: formData.spot_billing_grace_days,
            });
            return (
              <CollapsibleSection
                icon={<Package className="w-6 h-6 text-indigo-600" />}
                title="Activation et facturation"
                headerRight={
                  <div className="flex items-center gap-2">
                    <span className="text-xs px-2 py-0.5 bg-slate-100 text-slate-500 rounded-full font-medium">
                      Bientôt disponible
                    </span>
                    {formData.spot_enabled && (
                      <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${badge.cls}`}>
                        {badge.label}
                      </span>
                    )}
                  </div>
                }
              >
                <div className="space-y-4">
                  <p className="text-xs text-slate-500">
                    Spot n'a pas encore d'application - ces réglages sont enregistrés pour plus tard mais ne bloquent rien tant que Spot n'est pas sorti.
                  </p>

                  <label className="flex items-center gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.spot_enabled}
                      onChange={(e) => setFormData({ ...formData, spot_enabled: e.target.checked })}
                      className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="text-slate-700">
                      Application activée <span className="text-slate-400">(le licencié possède le produit Spot)</span>
                    </span>
                  </label>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">Statut de facturation</label>
                    <div className="flex gap-4">
                      <label className="flex items-center space-x-3 cursor-pointer">
                        <input
                          type="radio"
                          name="spot_billing"
                          checked={formData.spot_billing_ok === true}
                          onChange={() => setFormData({ ...formData, spot_billing_ok: true })}
                          className="w-4 h-4 text-indigo-600 focus:ring-indigo-500"
                        />
                        <span className="text-slate-700">À jour</span>
                      </label>
                      <label className="flex items-center space-x-3 cursor-pointer">
                        <input
                          type="radio"
                          name="spot_billing"
                          checked={formData.spot_billing_ok === false}
                          onChange={() => setFormData({ ...formData, spot_billing_ok: false })}
                          className="w-4 h-4 text-indigo-600 focus:ring-indigo-500"
                        />
                        <span className="text-slate-700">Impayé</span>
                      </label>
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">Délai de grâce (jours)</label>
                    <input
                      type="number"
                      min={0}
                      value={formData.spot_billing_grace_days}
                      onChange={(e) => setFormData({ ...formData, spot_billing_grace_days: Math.max(0, Number(e.target.value) || 0) })}
                      className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    <p className="mt-1 text-xs text-slate-500">
                      Nombre de jours après le passage en « Impayé » avant le verrouillage de Spot. Pas de sursis par code de secours (Playground uniquement).
                    </p>
                  </div>

                  <div className="flex justify-end">
                    <button
                      onClick={saveSpotApp}
                      disabled={savingSpot}
                      className="px-5 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 disabled:opacity-50"
                    >
                      {savingSpot ? 'Enregistrement…' : 'Enregistrer Spot'}
                    </button>
                  </div>

                  {/* D-048: closure periods (no new game, not billed). Saves on its own, not with the button above. */}
                  <AppPauseAdminCard clientId={clientId} app="spot" embedded />
                </div>
              </CollapsibleSection>
            );
          })()}

      <CollapsibleSection
        icon={<FileText className="w-6 h-6 text-sky-600" />}
        title="Scénarios Spot"
        defaultCollapsed
        headerRight={
          <>
            {formData.spot_enabled ? (
              <button
                onClick={openAddSpotModal}
                className="flex items-center gap-2 px-4 py-2 bg-sky-600 text-white rounded-lg hover:bg-sky-700 transition-all"
              >
                <Plus className="w-4 h-4" />
                Accorder un scénario Spot
              </button>
            ) : (
              <span className="text-xs text-amber-600">Activez Spot dans « Activation et facturation » pour accorder des scénarios</span>
            )}
            <span className="text-sm text-slate-600">{spotGrants.length} au total</span>
          </>
        }
      >
        {/* Spot capability + billing flags live in the Client App section
            (project_client_app_section). This section keeps only the grants. */}
        <p className="mb-5 text-sm text-slate-500">
          Gérez l'activation et la facturation de Spot dans la carte <span className="font-medium text-slate-700">Activation et facturation</span> ci-dessus.
        </p>

        <DurationCatalogCard
          catalog={spotDurations.catalog}
          onSave={spotDurations.save}
          loading={spotDurations.loading}
        />
        <TrustedDevicesCard clientId={clientId} app="spot" />

        {spotGrants.length === 0 ? (
          <div className="text-center py-12 bg-slate-50 rounded-lg">
            <FileText className="w-12 h-12 text-slate-400 mx-auto mb-3" />
            <p className="text-slate-600">Aucun scénario Spot accordé</p>
            <p className="text-sm text-slate-500 mt-1">
              Accordez un scénario Mystery compatible GO ; Spot affiche ses images de réponse à l'écran.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {spotGrants.map((g) => (
              <div
                key={g.scenario_id}
                className="flex items-center justify-between border border-sky-200 bg-sky-50/30 rounded-lg p-4"
              >
                <div className="min-w-0 flex-1 pr-4">
                  <h4 className="font-semibold text-slate-900">{g.title}</h4>
                  <p className="text-sm text-slate-500">Images de réponse à l'écran, mélangées à chaque partie.</p>
                  <div className="mt-3">
                    <ScenarioDurationPicker
                      clientId={clientId}
                      scenarioId={g.scenario_id}
                      app="spot"
                      catalog={spotDurations.catalog}
                      initial={g.durations ?? []}
                    />
                  </div>
                  <div className="mt-3">
                    <ScenarioLanguagePicker
                      clientId={clientId}
                      scenarioId={g.scenario_id}
                      app="spot"
                      scenarioLanguages={g.scenario_languages ?? []}
                      initial={g.player_languages}
                    />
                  </div>
                  <div className="mt-3">
                    <ScenarioAccessPicker
                      clientId={clientId}
                      playerClientId={clientId}
                      scenarioId={g.scenario_id}
                      scenarioTitle={g.title}
                      app="spot"
                      initial={g.access_mode}
                    />
                  </div>
                </div>
                {/* The licensee's player QR for this scenario (same as its own QR page). */}
                <div className="flex shrink-0 flex-col items-center gap-2">
                  <AdminGrantQrCode
                    clientId={clientId}
                    clientName={client?.name ?? ''}
                    scenarioId={g.scenario_id}
                    scenarioTitle={g.title}
                    app="spot"
                  />
                  <button
                    onClick={() => handleRemoveSpotGrant(g.scenario_id)}
                    disabled={spotBusy}
                    className="px-3 py-1.5 text-sm text-red-600 hover:bg-red-50 rounded-lg disabled:opacity-50"
                  >
                    Retirer
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CollapsibleSection>
        </>
      )}

      {showAddGoModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-md w-full overflow-hidden">
            <div className="p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xl font-bold text-slate-900">Accorder un scénario GO</h3>
                <button onClick={() => setShowAddGoModal(false)} className="text-slate-400 hover:text-slate-600">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Scénario (Mystery compatible GO)</label>
                <select
                  value={goSelScenario}
                  onChange={(e) => setGoSelScenario(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="">Choisir un scénario…</option>
                  {goAvailableScenarios.map((s) => (
                    <option key={s.id} value={s.id}>{s.title || s.uniqid}</option>
                  ))}
                </select>
                {goAvailableScenarios.length === 0 && (
                  <p className="mt-1 text-xs text-amber-600">Aucun scénario compatible GO à accorder.</p>
                )}
                <p className="mt-2 text-xs text-slate-500">
                  Le modèle de réponses GO est celui défini par défaut dans le scénario (réglé dans l'éditeur de scénario).
                </p>
              </div>
              <div className="flex gap-3 justify-end pt-2">
                <button
                  onClick={() => setShowAddGoModal(false)}
                  disabled={goBusy}
                  className="px-5 py-2.5 border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 text-sm disabled:opacity-50"
                >
                  Annuler
                </button>
                <button
                  onClick={handleAddGoGrant}
                  disabled={goBusy || !goSelScenario}
                  className="px-5 py-2.5 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 text-sm font-medium disabled:opacity-50"
                >
                  {goBusy ? 'Attribution…' : 'Accorder'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showAddSpotModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-md w-full overflow-hidden">
            <div className="p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xl font-bold text-slate-900">Accorder un scénario Spot</h3>
                <button onClick={() => setShowAddSpotModal(false)} className="text-slate-400 hover:text-slate-600">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Scénario (Mystery compatible GO)</label>
                <select
                  value={spotSelScenario}
                  onChange={(e) => setSpotSelScenario(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  <option value="">Choisir un scénario…</option>
                  {spotAvailableScenarios.map((s) => (
                    <option key={s.id} value={s.id}>{s.title || s.uniqid}</option>
                  ))}
                </select>
                {spotAvailableScenarios.length === 0 && (
                  <p className="mt-1 text-xs text-amber-600">Aucun scénario compatible GO à accorder.</p>
                )}
                <p className="mt-2 text-xs text-slate-500">
                  Spot affiche les images de réponse du scénario à l'écran et les mélange - aucun modèle nécessaire.
                </p>
              </div>
              <div className="flex gap-3 justify-end pt-2">
                <button
                  onClick={() => setShowAddSpotModal(false)}
                  disabled={spotBusy}
                  className="px-5 py-2.5 border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 text-sm disabled:opacity-50"
                >
                  Annuler
                </button>
                <button
                  onClick={handleAddSpotGrant}
                  disabled={spotBusy || !spotSelScenario}
                  className="px-5 py-2.5 bg-sky-600 text-white rounded-lg hover:bg-sky-700 text-sm font-medium disabled:opacity-50"
                >
                  {spotBusy ? 'Attribution…' : 'Accorder'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
