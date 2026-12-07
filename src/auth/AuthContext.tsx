import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { secureAuth } from '../lib/secureAuth';
import { applyClientLanguage } from '../i18n';

const USER_STORAGE_KEY = 'auth_user';

function persistUser(user: AuthUser | null): void {
  if (user) {
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
  } else {
    localStorage.removeItem(USER_STORAGE_KEY);
  }
}

export type UserType = 'admin' | 'client';

export interface AuthUser {
  user_id: string;
  user_type: UserType;
  email: string;
  name?: string;
  token: string;
  client_id?: string;
  license_type?: 'access' | 'premium';
  billing_up_to_date?: boolean;
  // Per-app provisioning (project_client_app_section). Drive which portal
  // surfaces are visible via getAppAccess() (src/auth/appAccess.ts). Replaces
  // the old go_client_only flag. playground_enabled absent => treated as ON.
  playground_enabled?: boolean;
  go_enabled?: boolean;
  spot_enabled?: boolean;
  // Events / online ticketing (admin switch, backend EventsSettings::clientEnabled).
  events_enabled?: boolean;
  // Commandes (backend OrdersAccess): may order / has past requests. Absent => ON / off.
  orders_enabled?: boolean;
  orders_history?: boolean;
  language?: string;
  created_at?: string;
  avatar_url?: string;
  company_logo_url?: string | null;
  company_logo_uses_avatar?: boolean;
  // When true the playground prints the client's resolved brand logo on mission
  // reports instead of the bundled TagHunter logo. Edited in MyAccountView.
  report_use_brand_logo?: boolean;
}

interface AuthContextType {
  user: AuthUser | null;
  userType: UserType | null;
  token: string | null;
  loading: boolean;
  isAuthenticated: boolean;
  login: (
    email: string,
    code: string,
    rememberMe?: boolean,
    directData?: any
  ) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  refreshToken: () => Promise<void>;
  updateUserAvatar: (avatarUrl: string) => void;
  updateCompanyLogo: (logoUrl: string | null) => void;
  updateLogoPreference: (useAvatar: boolean) => void;
  updateReportLogoPreference: (useBrandLogo: boolean) => void;
  updateLanguage: (language: string) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function buildUserFromPayload(payload: any, fallbackToken: string): AuthUser {
  const userId = payload.user_id || payload.client_id;
  const userType: UserType = payload.user_type || (payload.client_id ? 'client' : 'admin');
  return {
    user_id: userId,
    user_type: userType,
    email: payload.email || '',
    name: payload.name,
    token: payload.token || fallbackToken,
    client_id: payload.client_id || (userType === 'client' ? userId : undefined),
    license_type: payload.license_type,
    billing_up_to_date: payload.billing_up_to_date,
    // Default playground ON when the server didn't send the flag, so an older
    // payload never strips a normal client's portal. getAppAccess() relies on
    // `!== false`, so we preserve an explicit false but coerce true otherwise.
    playground_enabled: payload.playground_enabled === undefined ? true : !!payload.playground_enabled,
    go_enabled: !!payload.go_enabled,
    spot_enabled: !!payload.spot_enabled,
    events_enabled: !!payload.events_enabled,
    orders_enabled: payload.orders_enabled === undefined ? true : !!payload.orders_enabled,
    orders_history: !!payload.orders_history,
    language: payload.language,
    created_at: payload.created_at,
    avatar_url: payload.avatar_url,
    company_logo_url: payload.company_logo_url ?? null,
    company_logo_uses_avatar:
      payload.company_logo_uses_avatar === undefined ? true : !!payload.company_logo_uses_avatar,
    report_use_brand_logo: !!payload.report_use_brand_logo,
  };
}

// Licensees run the UI in their account language. The admin side is French
// only: its pages are written in French, and forcing `fr` keeps the shared
// (i18n) views consistent even if a licensee logged in on this browser before
// with another language.
function applyUserLanguage(built: AuthUser): void {
  if (built.user_type === 'admin') applyClientLanguage('fr');
  else if (built.user_type === 'client' && built.language) applyClientLanguage(built.language);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    checkAuth();
  }, []);

  const checkAuth = async () => {
    const token = secureAuth.getStoredToken();
    if (!token) {
      setLoading(false);
      return;
    }
    try {
      // secure_auth.php?action=validate returns a flat payload ({valid, user_id, ...})
      // rather than the {data: {...}} envelope used by verify-code. Treat as flat.
      const result = (await secureAuth.validateToken(token)) as any;
      if (result?.valid && result.user_id) {
        const built = buildUserFromPayload(result, token);
        applyUserLanguage(built);
        persistUser(built);
        setUser(built);
      } else {
        secureAuth.clearToken();
        persistUser(null);
        setUser(null);
      }
    } catch {
      secureAuth.clearToken();
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  const login: AuthContextType['login'] = async (email, code, rememberMe = false, directData) => {
    try {
      let payload: any;
      if (directData) {
        payload = directData;
      } else {
        const result = await secureAuth.verifyCode(email, code, rememberMe);
        if (result.error) return { success: false, error: result.error };
        if (!result.data) return { success: false, error: 'Invalid response from server' };
        payload = result.data;
      }
      const built = buildUserFromPayload(payload, secureAuth.getStoredToken() || '');
      applyUserLanguage(built);
      persistUser(built);
      setUser(built);
      return { success: true };
    } catch (err) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Login failed',
      };
    }
  };

  const logout = async () => {
    await secureAuth.logout();
    persistUser(null);
    setUser(null);
  };

  const refreshToken = async () => {
    try {
      const result = await secureAuth.refreshToken();
      if (result.success && result.data && user) {
        setUser({ ...user, token: result.data.token });
      } else {
        await logout();
      }
    } catch {
      await logout();
    }
  };

  const updateUserAvatar = (avatarUrl: string) => {
    if (user) setUser({ ...user, avatar_url: avatarUrl });
  };

  const updateCompanyLogo = (logoUrl: string | null) => {
    if (user) setUser({ ...user, company_logo_url: logoUrl });
  };

  const updateLogoPreference = (useAvatar: boolean) => {
    if (user) setUser({ ...user, company_logo_uses_avatar: useAvatar });
  };

  const updateReportLogoPreference = (useBrandLogo: boolean) => {
    if (user) {
      const next = { ...user, report_use_brand_logo: useBrandLogo };
      persistUser(next);
      setUser(next);
    }
  };

  // Client self-service language change: update cached user + apply live. The
  // caller (MyAccountView) is responsible for persisting server-side first.
  const updateLanguage = (language: string) => {
    applyClientLanguage(language);
    if (user) {
      const next = { ...user, language };
      persistUser(next);
      setUser(next);
    }
  };

  // Bumped to re-run the refresh scheduler after a capped wait (see below).
  const [refreshCheck, setRefreshCheck] = useState(0);

  useEffect(() => {
    if (!user) return;
    const expiry = secureAuth.getTokenExpiry();
    if (!expiry) return;
    const refreshThreshold = 5 * 60 * 1000;
    const timeUntilRefresh = expiry.getTime() - Date.now() - refreshThreshold;
    if (timeUntilRefresh <= 0) {
      refreshToken();
      return;
    }
    // setTimeout overflows past 2^31-1 ms (~24.8 days) and then fires at once.
    // A 30-day remember-me token was therefore refreshed - and its old token
    // revoked - right at login, so the first page's API calls all got 401
    // ("Échec du chargement des scénarios" until a reload). Wait at most a day,
    // then re-check.
    const maxWait = 24 * 60 * 60 * 1000;
    const timeout = setTimeout(
      () => (timeUntilRefresh > maxWait ? setRefreshCheck((n) => n + 1) : refreshToken()),
      Math.min(timeUntilRefresh, maxWait),
    );
    return () => clearTimeout(timeout);
  }, [user, refreshCheck]);

  return (
    <AuthContext.Provider
      value={{
        user,
        userType: user?.user_type ?? null,
        token: user?.token ?? null,
        loading,
        isAuthenticated: !!user,
        login,
        logout,
        refreshToken,
        updateUserAvatar,
        updateCompanyLogo,
        updateLogoPreference,
        updateReportLogoPreference,
        updateLanguage,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (ctx === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
