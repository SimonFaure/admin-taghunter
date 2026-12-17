import type { AuthUser } from './AuthContext';

// Per-app surface visibility for the studio CLIENT portal
// (project_client_app_section). Each Client App the admin enables unlocks a set
// of portal surfaces; a surface shows when at least one enabling app is on.
//
//   Playground -> Edit scenarios (all types), Patterns, Cards, Devices,
//                 App download, Tutorial videos, Statistics, Settings.
//   GO / Spot  -> Scenarios (GO only), QR codes, GO leaderboards.
//
// Home / Account / Help are universal chrome (never app-gated).
export interface AppAccess {
  playground: boolean;
  go: boolean;
  spot: boolean;
  // Events / online ticketing (Payments, and Events from phase 2). Opt-in, default OFF.
  events: boolean;
  // Commandes: may order (admin switch, default ON) / has past requests to look at.
  orders: boolean;
  ordersHistory: boolean;
  // The scenarios page renders in GO-only mode (only GO scenarios + trimmed
  // controls) when the client has GO/Spot but NOT Playground. This replaces the
  // old standalone `go_client_only` flag.
  scenariosGoOnly: boolean;
  // D-063: the licensee can see at least one resource (set by ClientLayout
  // from resources.php, not from the auth payload).
  resources?: boolean;
}

export function getAppAccess(user: AuthUser | null | undefined): AppAccess {
  // Default Playground to ON when the flag is absent (older token, admin, or a
  // transitional payload) so a normal client is never accidentally stripped.
  // GO/Spot default OFF - they're opt-in products.
  const playground = user?.playground_enabled !== false;
  const go = !!user?.go_enabled;
  const spot = !!user?.spot_enabled;
  const events = !!user?.events_enabled;
  const orders = user?.orders_enabled !== false;
  const ordersHistory = !!user?.orders_history;
  return { playground, go, spot, events, orders, ordersHistory, scenariosGoOnly: !playground && (go || spot) };
}
