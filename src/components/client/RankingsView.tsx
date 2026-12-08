import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { getAppAccess } from '../../auth/appAccess';
import { GoSessionsView } from './GoSessionsView';

// Leaderboards of ONE app. D-052: GO and SPOT each have their own menu entry
// (/my/go/rankings, /my/spot/rankings) instead of one page with a GO/Spot tab
// switcher. GoSessionsView renders its own per-app title.
// (project_client_app_section / project_taghunter_spot)
export function RankingsView({ app }: { app: 'go' | 'spot' }) {
  const { user } = useAuth();
  const access = getAppAccess(user);

  // A portrait phone can't fit this page next to the sidebar: hand over to the
  // phone-first board. Read once at mount, so a desktop window that is merely
  // resized narrow keeps the page it is on.
  const [isPhone] = useState(() => window.matchMedia('(max-width: 767px)').matches);
  if (isPhone) return <Navigate to={`/m/rankings?app=${app}`} replace />;

  // The other app's board when this one is off (old link, or apps changed).
  if (!access[app]) return <Navigate to={access.go ? '/my/go/rankings' : access.spot ? '/my/spot/rankings' : '/my/home'} replace />;

  return <GoSessionsView key={app} app={app} />;
}

/** Old one-page routes (/my/rankings, /my/qr-codes): the first enabled app's page. */
export function FirstAppRedirect({ page }: { page: 'rankings' | 'qr-codes' }) {
  const { user } = useAuth();
  const access = getAppAccess(user);
  const app = access.go ? 'go' : access.spot ? 'spot' : null;
  return <Navigate to={app ? `/my/${app}/${page}` : '/my/home'} replace />;
}
