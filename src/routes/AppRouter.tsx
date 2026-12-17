import { Navigate, Route, Routes } from 'react-router-dom';
import { Dashboard } from '../components/Dashboard';
import { ClientLayout } from '../layouts/ClientLayout';
import { MyHomeView } from '../components/client/MyHomeView';
import { MyScenariosView } from '../components/client/MyScenariosView';
import { MyCatalogView } from '../components/client/MyCatalogView';
import { CatalogScenarioPreviewView } from '../components/client/CatalogScenarioPreviewView';
import { MyPhonesView, MyQrCodesView } from '../components/client/MyQrCodesView';
import { FirstAppRedirect, RankingsView } from '../components/client/RankingsView';
import { MobileRankingsView } from '../components/client/MobileRankingsView';
import { ScenarioDetailView } from '../components/client/ScenarioDetailView';
import { ScenarioRecapPage } from '../components/client/ScenarioRecapPage';
import { MyPatternsView } from '../components/client/MyPatternsView';
import { MyCardsView } from '../components/client/MyCardsView';
import { MyTeamNamesView } from '../components/client/MyTeamNamesView';
import { MyReportLayoutsView } from '../components/client/MyReportLayoutsView';
import { MyMysteryScoringView } from '../components/client/MyMysteryScoringView';
import { MyDevicesView } from '../components/client/MyDevicesView';
import { MyAccountView } from '../components/client/MyAccountView';
import { AccountSecurityView } from '../components/client/AccountSecurityView';
import { HomeRedirect, LoginPage } from '../auth/LoginPage';
import { PublicRankingView } from '../components/public/PublicRankingView';
import { StudioLayout } from '../layouts/StudioLayout';
import { RequireAuth, RequireRole } from './guards';
import { StudioScenarioRoute } from './studio/StudioScenarioRoute';
import { StudioPatternRoute } from './studio/StudioPatternRoute';
import { StudioLayoutRoute } from './studio/StudioLayoutRoute';
import { GameTypesView } from '../components/GameTypesView';
import { ClientStatisticsView } from '../components/client/ClientStatisticsView';
import { MyCustomersView, MyCustomerDetailView } from '../components/client/MyCustomersView';
import { MyPaymentsView } from '../components/client/payments/MyPaymentsView';
import { MyEventsView } from '../components/client/events/MyEventsView';
import { EventEditorView } from '../components/client/events/EventEditorView';
import { LicenseeCheckinRoute, StaffCheckinRoute } from '../components/checkin/CheckinApp';
import { GuidesPage, StudioGuidesRoute } from '../creation-guides/GuidesPage';
import { MyHelpView } from '../components/client/MyHelpView';
import { MyReleasesView } from '../components/client/MyReleasesView';
import { PlaygroundLiveRankingsView } from '../components/client/PlaygroundLiveRankingsView';
import { TutorialVideoDownloadsView } from '../components/client/TutorialVideoDownloadsView';
import { MyResourcesView } from '../components/client/MyResourcesView';
import { OrdersCatalogView } from '../components/client/orders/OrdersCatalogView';
import { MyOrderRequestsView, MyOrderRequestDetailView } from '../components/client/orders/MyOrderRequestsView';

// Admin list views (/admin/scenarios etc.) aren't split out yet - Dashboard's
// existing tab state still owns those. Leaving them as placeholder routes for
// bookmarkability until Phase 3b.
function Placeholder({ path }: { path: string }) {
  return (
    <div className="min-h-[60vh] flex items-center justify-center">
      <h1 className="text-2xl font-semibold text-slate-200">PLACEHOLDER: {path}</h1>
    </div>
  );
}

export function AppRouter() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/" element={<HomeRedirect />} />

      {/* Public player ranking board - deliberately OUTSIDE RequireAuth. Players
          have no account; they reach it by QR from the operator's leaderboard.
          Backed by go.php?action=public_board, which does its own scoping. */}
      <Route path="/r/:app/:clientId/:scenarioId" element={<PublicRankingView />} />

      {/* Event-day check-in for volunteers (Events phase 4) - OUTSIDE RequireAuth:
          they have no Studio account. The link token + a 4-digit PIN open a
          staff session; events_checkin.php scopes everything to that event. */}
      <Route path="/checkin/:token" element={<StaffCheckinRoute />} />

      <Route element={<RequireAuth />}>
        {/* Printable scenario recap. Chrome-free and role-free on purpose: it is
            a document to print, and admins need to open it for the scenarios
            they author just as much as licensees do (retour #40). Access is
            enforced server-side by scenario_files.php?action=recap. */}
        <Route path="/recap/:uniqid" element={<ScenarioRecapPage />} />

        <Route element={<RequireRole role="admin" />}>
          <Route path="/admin/scenarios" element={<Placeholder path="/admin/scenarios" />} />
          <Route path="/admin/patterns" element={<Placeholder path="/admin/patterns" />} />
          <Route path="/admin/*" element={<Dashboard />} />
        </Route>

        <Route element={<RequireRole role="client" />}>
          {/* Phone-first leaderboard. Outside ClientLayout on purpose: its fixed
              sidebar leaves a portrait phone no room for a board. */}
          <Route path="/m/rankings" element={<MobileRankingsView />} />
          {/* The licensee's own event-day check-in screen (phone-first, no sidebar). */}
          <Route path="/m/checkin/:eventId" element={<LicenseeCheckinRoute />} />
          <Route path="/my" element={<ClientLayout />}>
            <Route index element={<Navigate to="home" replace />} />
            <Route path="home" element={<MyHomeView />} />
            <Route path="scenarios" element={<MyScenariosView />} />
            <Route path="scenarios/:uniqid" element={<ScenarioDetailView />} />
            <Route path="catalog" element={<MyCatalogView />} />
            {/* GO/Spot-only: a scenario not bought yet (no downloads, kits to order). */}
            <Route path="catalog/:uniqid" element={<CatalogScenarioPreviewView />} />
            {/* D-052: one menu entry per app (GO, SPOT), each with its QR codes and
                leaderboards; the licensee's own phones have their own page. */}
            <Route path="go/qr-codes" element={<MyQrCodesView key="go" app="go" />} />
            <Route path="spot/qr-codes" element={<MyQrCodesView key="spot" app="spot" />} />
            <Route path="go/rankings" element={<RankingsView key="go" app="go" />} />
            <Route path="spot/rankings" element={<RankingsView key="spot" app="spot" />} />
            <Route path="phones" element={<MyPhonesView />} />
            {/* Old routes kept as redirects for bookmarks. */}
            <Route path="qr-codes" element={<FirstAppRedirect page="qr-codes" />} />
            <Route path="rankings" element={<FirstAppRedirect page="rankings" />} />
            <Route path="go-sessions" element={<Navigate to="../go/rankings" replace />} />
            <Route path="spot-sessions" element={<Navigate to="../spot/rankings" replace />} />
            {/* Pre-rename bookmark (Spot used to be called Drop). */}
            <Route path="drop-sessions" element={<Navigate to="../spot/rankings" replace />} />
            <Route path="go-statistics" element={<Navigate to="../statistics" replace />} />
            <Route path="patterns" element={<MyPatternsView />} />
            <Route path="cards" element={<MyCardsView />} />
            <Route path="team-names" element={<MyTeamNamesView />} />
            <Route path="report-layouts" element={<MyReportLayoutsView />} />
            <Route path="mystery-scoring" element={<MyMysteryScoringView />} />
            <Route path="devices" element={<MyDevicesView />} />
            <Route path="releases" element={<MyReleasesView />} />
            {/* Live Playground rankings published from Playground ("Diffuser sur Studio"). */}
            <Route path="playground-rankings" element={<PlaygroundLiveRankingsView />} />
            <Route path="game-types" element={<GameTypesView />} />
            <Route path="tutorial-downloads" element={<TutorialVideoDownloadsView />} />
            <Route path="resources" element={<MyResourcesView />} />
            <Route path="statistics" element={<ClientStatisticsView />} />
            <Route path="customers" element={<MyCustomersView />} />
            <Route path="customers/:id" element={<MyCustomerDetailView />} />
            <Route path="events" element={<MyEventsView />} />
            <Route path="events/:id/:tab?" element={<EventEditorView />} />
            <Route path="payments" element={<MyPaymentsView />} />
            {/* Commandes (project_studio_commandes_equipment_orders). key= remounts per page. */}
            <Route path="orders" element={<Navigate to="equipment" replace />} />
            <Route path="orders/equipment" element={<OrdersCatalogView key="sale" kind="sale" />} />
            <Route path="orders/rental" element={<OrdersCatalogView key="rent" kind="rent" />} />
            <Route path="orders/requests" element={<MyOrderRequestsView />} />
            <Route path="orders/requests/:id" element={<MyOrderRequestDetailView />} />
            {/* Settings page hidden from clients; old bookmarks land on home. */}
            <Route path="settings" element={<Navigate to="../home" replace />} />
            <Route path="guides/:type?/:ref?" element={<GuidesPage base="/my/guides" />} />
            <Route path="help" element={<MyHelpView />} />
            <Route path="account" element={<MyAccountView />} />
            <Route path="account/security" element={<AccountSecurityView />} />
            <Route path="*" element={<Navigate to="home" replace />} />
          </Route>
        </Route>

        <Route element={<StudioLayout />}>
          <Route path="/studio/scenarios/:uniqid" element={<StudioScenarioRoute />} />
          <Route path="/studio/patterns/:uniqid" element={<StudioPatternRoute />} />
          <Route path="/studio/layouts/:uniqid" element={<StudioLayoutRoute />} />
          {/* Creation guides, both roles: opened by the editor and the admin menu. */}
          <Route path="/studio/guides/:type?/:ref?" element={<StudioGuidesRoute />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
