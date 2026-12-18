import { useAuth } from '../contexts/AuthContext';
import { LogOut, Home, Users, Settings, FileText, Code, Film, TrendingUp, Image, Shield, Activity, Package, Clock, CreditCard, Monitor, AlertTriangle, Languages, Rocket, Terminal, ChevronDown, ChevronRight, Video, FolderOpen, HelpCircle, Printer, Tags, LayoutGrid, FlaskConical, Smartphone, BookOpen, LayoutTemplate, Bug, Ticket, ShoppingCart, CalendarDays, Boxes, FolderDown, Gamepad2, List } from 'lucide-react';
import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { ClientsView } from './ClientsView';
import { ClientDetailView } from './ClientDetailView';
import LogsView from './LogsView';
import ApiDocsView from './ApiDocsView';
import { AdminNotificationsList } from './AdminNotificationsList';
import { ScenariosView } from './ScenariosView';
import { ScenarioCatalogView } from './ScenarioCatalogView';
import { StatisticsView } from './StatisticsView';
import { SettingsView } from './SettingsView';
import { MediaView } from './MediaView';
import { AdminUsersView } from './AdminUsersView';
import { PatternsView } from './PatternsView';
import { ActivityHistoryView } from './ActivityHistoryView';
import { CardsListView } from './CardsListView';
import { TeamNamesView } from './TeamNamesView';
import { ReportLayoutsView } from './ReportLayoutsView';
import { DevicesView } from './DevicesView';
import { RecentErrorsView } from './RecentErrorsView';
import { BugReportsView } from './BugReportsView';
import { SimulationRunsView } from './SimulationRunsView';
import { GameTypesView } from './GameTypesView';
import { ReleasesView } from './ReleasesView';
import { TestersView } from './TestersView';
import AdminTranslationsView from './admin/AdminTranslationsView';
import { DefaultLayoutsView } from './admin/DefaultLayoutsView';
import { ScenarioOverviewView } from './admin/ScenarioOverviewView';
import { GoClientsView } from './go/GoClientsView';
import { GoStatisticsView } from './go/GoStatisticsView';
import { PlayersInstructionsView } from './go/PlayersInstructionsView';
import { dashboardApi, DashboardStats, DashboardActivity } from '../lib/api';
import { HelpProvider, DocsShell, studioOpenPdf } from '../help';
import { EventsSettingsView } from './admin/events/EventsSettingsView';
import { EventsRevenueView } from './admin/events/EventsRevenueView';
import { EventsListView } from './admin/events/EventsListView';
import { OrderRequestsView } from './admin/orders/OrderRequestsView';
import { OrderProductsView } from './admin/orders/OrderProductsView';
import { CopyrightNotice } from './CopyrightNotice';
import { AdminResourcesView } from './admin/resources/AdminResourcesView';

// `title` is the page heading when it differs from the (short) sidebar label.
type MenuItem = { id: string; label: string; icon: typeof Home; route?: string; title?: string };
type NavGroup = {
  id: string;
  label: string;
  icon: typeof Home;
  items: MenuItem[];
  storageKey: string;
  /** Expanded on first visit (before the admin ever toggles it). */
  defaultOpen?: boolean;
};

const homeItem: MenuItem = { id: 'home', label: 'Tableau de bord', icon: Home };
const clientsItem: MenuItem = { id: 'clients', label: 'Licenciés', icon: Users };
const helpItem: MenuItem = { id: 'help', label: 'Aide', icon: HelpCircle };

// Scenarios: the list, the catalogue and the translations.
const scenarioMenuItems: MenuItem[] = [
  { id: 'scenarios', label: 'Liste', title: 'Scénarios', icon: List },
  { id: 'catalog', label: 'Catalogue', icon: LayoutGrid },
  { id: 'translations', label: 'Traductions', icon: Languages },
];

// Everything the Playground app uses besides the scenarios themselves.
const playgroundMenuItems: MenuItem[] = [
  { id: 'patterns', label: 'Modèles', icon: Package },
  { id: 'cards', label: 'Puces', icon: CreditCard },
  { id: 'team-names', label: "Noms d'équipes", icon: Tags },
  { id: 'report-layouts', label: 'Rapports PDF', icon: Printer },
  { id: 'default-layouts', label: 'Mises en page', title: 'Mises en page par défaut', icon: LayoutTemplate },
  { id: 'devices', label: 'Appareils', icon: Monitor },
  { id: 'statistics', label: 'Statistiques', icon: TrendingUp },
];

// Media assets, grouped under the collapsible "Media" section.
const mediaMenuItems: MenuItem[] = [
  { id: 'media', label: 'Bibliothèque', icon: Image },
  { id: 'game-types', label: 'Vidéos', icon: Video },
  // D-063: files for the licensees (replaces the licensee Dropbox).
  { id: 'resources', label: 'Ressources licenciés', icon: FolderDown },
  { id: 'creation-guides', label: 'Guides de création', icon: BookOpen, route: '/studio/guides' },
];

// Tag Hunter GO (hardware-free phone PWA), grouped under the collapsible "GO" section.
const goMenuItems: MenuItem[] = [
  { id: 'go-scenarios', label: 'Scénarios', icon: Film },
  { id: 'go-clients', label: 'Licenciés', icon: Users },
  { id: 'go-instructions', label: 'Instructions joueurs', icon: BookOpen },
  { id: 'go-statistics', label: 'Statistiques', icon: TrendingUp },
];

// Tag Hunter Spot (on-screen-image variant of GO), its own collapsible "Spot"
// section. Reuses the GO admin views, parameterized by app (project_taghunter_spot).
const spotMenuItems: MenuItem[] = [
  { id: 'spot-scenarios', label: 'Scénarios', icon: Film },
  { id: 'spot-clients', label: 'Licenciés', icon: Users },
  // Same page as go-instructions, preselecting Spot: one editor, reachable from
  // whichever app group the admin is already in.
  { id: 'spot-instructions', label: 'Instructions joueurs', icon: BookOpen },
  { id: 'spot-statistics', label: 'Statistiques', icon: TrendingUp },
];

// Events / online ticketing (Claude plan "ok-i-need-a-moonlit-goose"). Per-licensee
// switch + commission live on the licensee page; this group holds platform pages.
const eventsMenuItems: MenuItem[] = [
  { id: 'events-list', label: 'Événements', icon: CalendarDays },
  { id: 'events-revenue', label: "Chiffre d'affaires", icon: TrendingUp },
  { id: 'events-settings', label: 'Paramètres', icon: Settings },
];

// Commandes: licensee equipment sale + rental requests, and the product catalogue.
// Menu names match what licensees see.
// Memory: project_studio_commandes_equipment_orders.
const ordersMenuItems: MenuItem[] = [
  { id: 'orders-sale', label: 'Matériel supplémentaire & back up', icon: Package },
  { id: 'orders-rent', label: 'Location de matériel', icon: CalendarDays },
  { id: 'orders-products', label: 'Produits', icon: Boxes },
];

// Developer / operations tools, grouped under the collapsible "Dev" section.
const devMenuItems: MenuItem[] = [
  { id: 'logs', label: 'Journaux API', icon: FileText },
  { id: 'api-docs', label: 'Docs', icon: Code },
  { id: 'activity-history', label: "Historique d'activité", icon: Clock },
  { id: 'recent-errors', label: 'Erreurs récentes', icon: AlertTriangle },
  { id: 'bug-reports', label: 'Signalements de bugs', icon: Bug },
  { id: 'releases', label: 'Versions', icon: Rocket },
  { id: 'testers', label: 'Testeurs', icon: FlaskConical },
  { id: 'simulation-runs', label: 'Simulations', icon: FlaskConical },
  { id: 'admin-users', label: 'Administrateurs', icon: Shield },
  { id: 'settings', label: 'Paramètres', icon: Settings },
];

const scenariosGroup: NavGroup = {
  id: 'scenarios', label: 'Scénarios', icon: Film, items: scenarioMenuItems,
  storageKey: 'studioScenariosNavOpen', defaultOpen: true,
};
const playgroundGroup: NavGroup = {
  id: 'playground', label: 'Playground', icon: Gamepad2, items: playgroundMenuItems,
  storageKey: 'studioPlaygroundNavOpen',
};

// Collapsible nav sections.
const navGroups: NavGroup[] = [
  scenariosGroup,
  playgroundGroup,
  { id: 'go', label: 'GO', icon: Smartphone, items: goMenuItems, storageKey: 'studioGoNavOpen' },
  { id: 'spot', label: 'Spot', icon: Smartphone, items: spotMenuItems, storageKey: 'studioSpotNavOpen' },
  { id: 'events', label: 'Événements', icon: Ticket, items: eventsMenuItems, storageKey: 'studioEventsNavOpen' },
  { id: 'orders', label: 'Commandes', icon: ShoppingCart, items: ordersMenuItems, storageKey: 'studioOrdersNavOpen' },
  { id: 'media', label: 'Médias', icon: FolderOpen, items: mediaMenuItems, storageKey: 'studioMediaNavOpen' },
  { id: 'dev', label: 'Dev', icon: Terminal, items: devMenuItems, storageKey: 'studioDevNavOpen' },
];

// Sidebar order, top to bottom: plain entries and collapsible groups.
const navLayout: (MenuItem | NavGroup)[] = [
  homeItem,
  clientsItem,
  ...navGroups.slice(0, 2), // Scénarios, Playground
  helpItem,
  ...navGroups.slice(2),
];

const allMenuItems: MenuItem[] = [homeItem, clientsItem, helpItem, ...navGroups.flatMap((g) => g.items)];

// Tabs reached from inside another page rather than from the sidebar.
const hiddenTabTitles: Record<string, string> = {
  'scenario-overview': "Vue d'ensemble des scénarios",
};

// Tabs opened from inside another one keep that entry highlighted in the sidebar.
const parentTab: Record<string, string> = {
  'scenario-overview': 'scenarios',
};
const isItemActive = (item: MenuItem, activeTab: string) =>
  item.id === activeTab || parentTab[activeTab] === item.id;
const isGroupActive = (group: NavGroup, activeTab: string) =>
  group.items.some((item) => isItemActive(item, activeTab));

export function Dashboard() {
  const { user, signOut } = useAuth();
  const { i18n } = useTranslation();
  // Allow callers to land on a specific tab via `navigate('/admin', { state: { tab } })`.
  const location = useLocation();
  const navigate = useNavigate();
  // ?tab=<id> also works (direct links / tests), route state wins.
  const initialTab = (location.state as { tab?: string } | null)?.tab
    ?? new URLSearchParams(location.search).get('tab')
    ?? 'home';
  const [activeTab, setActiveTab] = useState(initialTab);
  // A scenario to open straight away in the Scenarios (details panel) or
  // Translations tab - set by the editor's header shortcuts via route state,
  // or by the details panel's "Translations" button. Scoped to one tab so it
  // never leaks into another; a sidebar click clears it.
  const [focus, setFocus] = useState<{ tab: string; uniqid: string } | null>(() => {
    const uniqid = (location.state as { scenarioUniqid?: string } | null)?.scenarioUniqid;
    return uniqid ? { tab: initialTab, uniqid } : null;
  });
  const focusFor = (tab: string) => (focus?.tab === tab ? focus.uniqid : undefined);
  const openScenarioTranslations = (uniqid: string) => {
    setFocus({ tab: 'translations', uniqid });
    setActiveTab('translations');
  };
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const state: Record<string, boolean> = {};
    for (const group of navGroups) {
      const saved = localStorage.getItem(group.storageKey);
      // Default: expanded when landing directly on one of the group's tabs.
      state[group.id] = saved !== null ? saved === '1' : (group.defaultOpen || isGroupActive(group, initialTab));
    }
    return state;
  });

  const toggleGroup = (group: NavGroup) => {
    setOpenGroups((prev) => {
      const next = !prev[group.id];
      localStorage.setItem(group.storageKey, next ? '1' : '0');
      return { ...prev, [group.id]: next };
    });
  };
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [activities, setActivities] = useState<DashboardActivity[]>([]);
  const [loading, setLoading] = useState(true);

  const handleNotificationNavigate = (tab: string) => {
    setActiveTab(tab);
  };

  useEffect(() => {
    const fetchDashboardData = async () => {
      setLoading(true);
      try {
        const [statsResponse, activitiesResponse] = await Promise.all([
          dashboardApi.getStats(),
          dashboardApi.getRecentActivity(4),
        ]);

        if (statsResponse.data) {
          setStats(statsResponse.data);
        }

        if (activitiesResponse.data) {
          setActivities(activitiesResponse.data.activities);
        }
      } catch (error) {
        console.error('Failed to fetch dashboard data:', error);
      } finally {
        setLoading(false);
      }
    };

    if (activeTab === 'home') {
      fetchDashboardData();
    }
  }, [activeTab]);

  // Keep a collapsible group expanded whenever the active tab lives inside it,
  // so navigating there from elsewhere (quick actions, notifications) reveals it.
  useEffect(() => {
    const group = navGroups.find((g) => isGroupActive(g, activeTab));
    if (!group) return;
    setOpenGroups((prev) => (prev[group.id] ? prev : { ...prev, [group.id]: true }));
  }, [activeTab]);

  const formatTimeAgo = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 60) return `il y a ${diffMins} min`;
    if (diffHours < 24) return `il y a ${diffHours} h`;
    return `il y a ${diffDays} j`;
  };

  const renderMenuButton = (item: MenuItem) => {
    const Icon = item.icon;
    return (
      <button
        key={item.id}
        onClick={() => {
          if (item.route) {
            navigate(item.route);
            return;
          }
          setFocus(null);
          setActiveTab(item.id);
        }}
        className={`w-full flex items-center space-x-3 px-4 py-3 rounded-lg text-left transition-all ${
          isItemActive(item, activeTab)
            ? 'bg-slate-800 text-white'
            : 'text-slate-400 hover:bg-slate-800/50 hover:text-white'
        }`}
      >
        <Icon className="w-5 h-5" />
        <span className="font-medium">{item.label}</span>
      </button>
    );
  };

  const renderCollapsibleGroup = (group: NavGroup) => {
    const GroupIcon = group.icon;
    const open = openGroups[group.id];
    const groupActive = isGroupActive(group, activeTab);
    return (
      <div key={group.id} className="pt-2">
        <button
          onClick={() => toggleGroup(group)}
          aria-expanded={open}
          className={`w-full flex items-center justify-between px-4 py-3 rounded-lg text-left transition-all ${
            groupActive && !open
              ? 'bg-slate-800 text-white'
              : 'text-slate-400 hover:bg-slate-800/50 hover:text-white'
          }`}
        >
          <span className="flex items-center space-x-3">
            <GroupIcon className="w-5 h-5" />
            <span className="font-medium">{group.label}</span>
          </span>
          {open ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
        </button>

        {open && (
          <div className="mt-2 ml-3 pl-3 border-l border-slate-800 space-y-2">
            {group.items.map(renderMenuButton)}
          </div>
        )}
      </div>
    );
  };

  return (
    <HelpProvider audience="admin" lang={i18n.language} navigateToDocs={() => setActiveTab('help')} openPdfFile={studioOpenPdf}>
    <div className="min-h-screen bg-slate-50">
      <aside className="fixed left-0 top-0 h-full w-64 bg-slate-900 text-white flex flex-col z-40 print:hidden">
        <div className="p-6 border-b border-slate-800 flex-shrink-0">
          <div className="flex flex-col space-y-4">
            <div className="flex items-center justify-between">
              <img
                src="/logo_th_blanc.png"
                alt="Tag Hunter"
                className="h-12 w-auto object-contain max-w-full"
              />
              <AdminNotificationsList onNavigate={handleNotificationNavigate} />
            </div>
            <h1 className="text-lg font-bold">Tableau de bord admin</h1>
          </div>
        </div>

        <nav className="p-4 space-y-2 flex-1 overflow-y-auto">
          {navLayout.map((entry) =>
            'items' in entry ? renderCollapsibleGroup(entry) : renderMenuButton(entry),
          )}
        </nav>

        <div className="p-4 border-t border-slate-800 flex-shrink-0">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 bg-slate-800 rounded-full flex items-center justify-center">
                <span className="text-sm font-semibold">
                  {user?.email?.charAt(0).toUpperCase()}
                </span>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate">{user?.email}</p>
                <p className="text-xs text-slate-400">Administrateur</p>
              </div>
            </div>
          </div>
          <button
            onClick={signOut}
            className="w-full flex items-center justify-center space-x-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 rounded-lg transition-all"
          >
            <LogOut className="w-4 h-4" />
            <span className="text-sm font-medium">Déconnexion</span>
          </button>
          <CopyrightNotice className="mt-3 text-center text-slate-500" />
        </div>
      </aside>

      <main className="ml-64 p-8 print:ml-0 print:p-0">
        <div className="max-w-7xl mx-auto">
          <div className="mb-8">
            <h2 className="text-3xl font-bold text-slate-900 mb-2">
              {(() => {
                const item = allMenuItems.find((i) => i.id === activeTab);
                return item ? item.title ?? item.label : hiddenTabTitles[activeTab];
              })()}
            </h2>
            <p className="text-slate-600">
              {activeTab === 'home' ? "Bon retour ! Voici l'activité du jour." : ''}
            </p>
          </div>

          {activeTab === 'clients' && (
            selectedClientId ? (
              <ClientDetailView
                clientId={selectedClientId}
                onBack={() => setSelectedClientId(null)}
              />
            ) : (
              <ClientsView onViewClient={(id) => setSelectedClientId(id)} />
            )
          )}

          {activeTab === 'scenarios' && (
            <ScenariosView
              onOpenOverview={() => setActiveTab('scenario-overview')}
              initialScenarioUniqid={focusFor('scenarios')}
              onOpenTranslations={openScenarioTranslations}
            />
          )}

          {activeTab === 'scenario-overview' && <ScenarioOverviewView onBack={() => setActiveTab('scenarios')} />}

          {activeTab === 'catalog' && <ScenarioCatalogView />}

          {activeTab === 'patterns' && <PatternsView />}

          {activeTab === 'cards' && <CardsListView />}

          {activeTab === 'team-names' && <TeamNamesView />}

          {activeTab === 'report-layouts' && <ReportLayoutsView />}

          {activeTab === 'media' && <MediaView />}

          {activeTab === 'devices' && <DevicesView />}

          {activeTab === 'releases' && <ReleasesView />}

          {activeTab === 'testers' && <TestersView />}

          {activeTab === 'recent-errors' && <RecentErrorsView />}
          {activeTab === 'bug-reports' && <BugReportsView />}
          {activeTab === 'simulation-runs' && <SimulationRunsView />}

          {activeTab === 'statistics' && <StatisticsView />}

          {activeTab === 'activity-history' && <ActivityHistoryView />}

          {activeTab === 'admin-users' && <AdminUsersView />}

          {activeTab === 'logs' && <LogsView />}

          {activeTab === 'api-docs' && <ApiDocsView onNavigate={setActiveTab} />}

          {activeTab === 'help' && (
            <div className="h-[calc(100vh-220px)] overflow-hidden rounded-xl border border-slate-200 bg-white">
              <DocsShell />
            </div>
          )}

          {activeTab === 'settings' && <SettingsView />}

          {activeTab === 'events-list' && <EventsListView />}
          {activeTab === 'events-settings' && <EventsSettingsView />}
          {activeTab === 'events-revenue' && <EventsRevenueView />}

          {activeTab === 'orders-sale' && <OrderRequestsView key="sale" kind="sale" />}
          {activeTab === 'orders-rent' && <OrderRequestsView key="rent" kind="rent" />}
          {activeTab === 'orders-products' && <OrderProductsView />}

          {activeTab === 'game-types' && <GameTypesView />}

          {activeTab === 'resources' && <AdminResourcesView />}

          {activeTab === 'translations' && <AdminTranslationsView initialScenarioUniqid={focusFor('translations')} />}

          {activeTab === 'default-layouts' && <DefaultLayoutsView />}

          {activeTab === 'go-scenarios' && <ScenariosView initialFilter="go" />}

          {activeTab === 'go-clients' && (
            selectedClientId ? (
              <ClientDetailView
                clientId={selectedClientId}
                onBack={() => setSelectedClientId(null)}
              />
            ) : (
              <GoClientsView onViewClient={(id) => setSelectedClientId(id)} />
            )
          )}

          {activeTab === 'go-instructions' && <PlayersInstructionsView initialApp="go" />}

          {activeTab === 'go-statistics' && <GoStatisticsView />}

          {/* Tag Hunter Spot admin group - reuses the GO views, app='spot'.
              Scoped to scenarios flagged "Adaptable à Spot" (game_meta.adaptable_spot),
              which is a separate axis from adaptable_go - a scenario can be both. */}
          {activeTab === 'spot-scenarios' && <ScenariosView initialFilter="spot" />}

          {activeTab === 'spot-clients' && (
            selectedClientId ? (
              <ClientDetailView
                clientId={selectedClientId}
                onBack={() => setSelectedClientId(null)}
              />
            ) : (
              <GoClientsView app="spot" onViewClient={(id) => setSelectedClientId(id)} />
            )
          )}

          {activeTab === 'spot-instructions' && <PlayersInstructionsView initialApp="spot" />}

          {activeTab === 'spot-statistics' && <GoStatisticsView app="spot" />}

          {activeTab === 'home' && (
          <>
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-slate-900"></div>
            </div>
          ) : (
            <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
            <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200">
              <div className="flex items-center justify-between mb-4">
                <div className="p-3 bg-blue-100 rounded-lg">
                  <Users className="w-6 h-6 text-blue-600" />
                </div>
                <span className="text-xs font-semibold text-blue-600 bg-blue-100 px-2 py-1 rounded-full">
                  Actifs
                </span>
              </div>
              <h3 className="text-2xl font-bold text-slate-900 mb-1">{stats?.clients || 0}</h3>
              <p className="text-sm text-slate-600">Licenciés au total</p>
            </div>

            <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200">
              <div className="flex items-center justify-between mb-4">
                <div className="p-3 bg-emerald-100 rounded-lg">
                  <Film className="w-6 h-6 text-emerald-600" />
                </div>
                <span className="text-xs font-semibold text-emerald-600 bg-emerald-100 px-2 py-1 rounded-full">
                  En ligne
                </span>
              </div>
              <h3 className="text-2xl font-bold text-slate-900 mb-1">{stats?.scenarios || 0}</h3>
              <p className="text-sm text-slate-600">Scénarios</p>
            </div>

            <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200">
              <div className="flex items-center justify-between mb-4">
                <div className="p-3 bg-amber-100 rounded-lg">
                  <Image className="w-6 h-6 text-amber-600" />
                </div>
                <span className="text-xs font-semibold text-amber-600 bg-amber-100 px-2 py-1 rounded-full">
                  Stockage
                </span>
              </div>
              <h3 className="text-2xl font-bold text-slate-900 mb-1">{stats?.storage.formatted || '0B'}</h3>
              <p className="text-sm text-slate-600">Fichiers médias</p>
            </div>

            <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200">
              <div className="flex items-center justify-between mb-4">
                <div className="p-3 bg-rose-100 rounded-lg">
                  <Activity className="w-6 h-6 text-rose-600" />
                </div>
                {stats?.api_requests.percent_change !== undefined && (
                  <span className={`text-xs font-semibold ${
                    stats.api_requests.percent_change >= 0 ? 'text-green-600 bg-green-100' : 'text-red-600 bg-red-100'
                  } px-2 py-1 rounded-full`}>
                    {stats.api_requests.percent_change >= 0 ? '+' : ''}{stats.api_requests.percent_change}%
                  </span>
                )}
              </div>
              <h3 className="text-2xl font-bold text-slate-900 mb-1">{stats?.api_requests.total.toLocaleString('fr-FR') || 0}</h3>
              <p className="text-sm text-slate-600">Requêtes API</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-bold text-slate-900">Activité récente</h3>
                <button
                  onClick={() => setActiveTab('activity-history')}
                  className="text-sm text-blue-600 hover:text-blue-700 font-medium flex items-center space-x-1 transition-colors"
                >
                  <span>Voir l'historique</span>
                  <Clock className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-4">
                {activities.length === 0 ? (
                  <p className="text-sm text-slate-500 text-center py-4">Aucune activité récente</p>
                ) : (
                  activities.map((item, i) => {
                    const IconComponent = item.icon === 'Users' ? Users :
                                        item.icon === 'Film' ? Film :
                                        item.icon === 'Image' ? Image :
                                        Activity;
                    return (
                      <div key={i} className="flex items-center space-x-4 pb-4 border-b border-slate-100 last:border-0">
                        <div className="w-10 h-10 bg-slate-100 rounded-full flex items-center justify-center">
                          <IconComponent className="w-5 h-5 text-slate-600" />
                        </div>
                        <div className="flex-1">
                          <p className="text-sm font-medium text-slate-900">
                            {item.title}
                          </p>
                          <p className="text-xs text-slate-500">{item.detail}</p>
                        </div>
                        <span className="text-xs text-slate-500">{formatTimeAgo(item.time)}</span>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200">
              <h3 className="text-lg font-bold text-slate-900 mb-4">Actions rapides</h3>
              <div className="grid grid-cols-2 gap-4">
                <button
                  onClick={() => setActiveTab('clients')}
                  className="p-4 bg-slate-50 hover:bg-slate-100 rounded-lg transition-all text-left"
                >
                  <Users className="w-6 h-6 text-slate-900 mb-2" />
                  <p className="text-sm font-medium text-slate-900">Gérer les licenciés</p>
                  <p className="text-xs text-slate-500">Voir tous les licenciés</p>
                </button>
                <button
                  onClick={() => setActiveTab('scenarios')}
                  className="p-4 bg-slate-50 hover:bg-slate-100 rounded-lg transition-all text-left"
                >
                  <Film className="w-6 h-6 text-slate-900 mb-2" />
                  <p className="text-sm font-medium text-slate-900">Ajouter un scénario</p>
                  <p className="text-xs text-slate-500">Créer un nouveau scénario</p>
                </button>
                <button
                  onClick={() => setActiveTab('media')}
                  className="p-4 bg-slate-50 hover:bg-slate-100 rounded-lg transition-all text-left"
                >
                  <Image className="w-6 h-6 text-slate-900 mb-2" />
                  <p className="text-sm font-medium text-slate-900">Téléverser des médias</p>
                  <p className="text-xs text-slate-500">Ajouter des fichiers médias</p>
                </button>
                <button
                  onClick={() => setActiveTab('statistics')}
                  className="p-4 bg-slate-50 hover:bg-slate-100 rounded-lg transition-all text-left"
                >
                  <TrendingUp className="w-6 h-6 text-slate-900 mb-2" />
                  <p className="text-sm font-medium text-slate-900">Voir les statistiques</p>
                  <p className="text-xs text-slate-500">Tableau de bord analytique</p>
                </button>
              </div>
            </div>
          </div>
          </>
          )}
          </>
          )}
        </div>
      </main>
    </div>
    </HelpProvider>
  );
}
