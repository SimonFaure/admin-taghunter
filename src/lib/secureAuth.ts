interface ApiResponse<T> {
  data?: T;
  error?: string;
  success?: boolean;
  message?: string;
}

interface TokenData {
  token: string;
  expires_at: string;
  user_id: string;
  user_type: 'admin' | 'client';
  client_id?: string;
  email: string;
  name?: string;
  license_type?: 'access' | 'premium';
  billing_up_to_date?: boolean;
  language?: string;
  created_at?: string;
  avatar_url?: string;
}

interface ValidationData {
  valid: boolean;
  user_id?: string;
  user_type?: 'admin' | 'client';
  client_id?: string;
  email?: string;
  name?: string;
  expires_at?: string;
  error?: string;
  license_type?: 'access' | 'premium';
  billing_up_to_date?: boolean;
  language?: string;
  created_at?: string;
  avatar_url?: string;
}

const API_BASE_URL = '/backend/api';
const TOKEN_STORAGE_KEY = 'auth_token';
const TOKEN_EXPIRY_KEY = 'auth_token_expiry';

// The server sends MySQL-style "YYYY-MM-DD HH:MM:SS". Older Safari can't parse
// the space form (Invalid Date), so use the ISO "T" form: same local-time
// meaning Chrome already gave it. Unparseable → null.
function parseExpiry(value: string | null): Date | null {
  if (!value) return null;
  const date = new Date(/^\d{4}-\d{2}-\d{2} \d/.test(value) ? value.replace(' ', 'T') : value);
  return Number.isNaN(date.getTime()) ? null : date;
}

async function secureFetch<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<ApiResponse<T>> {
  try {
    const token = secureAuth.getStoredToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string>),
    };

    if (token) {
      headers['X-Auth-Token'] = token;
    }

    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...options,
      credentials: 'include',
      headers,
    });

    const result = await response.json();

    if (!response.ok) {
      return { error: result.error || 'Request failed', success: false };
    }

    return result;
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : 'Network error',
      success: false,
    };
  }
}

export const secureAuth = {
  async login(email: string, password: string): Promise<ApiResponse<TokenData> & { code_required?: boolean }> {
    const result = (await secureFetch<TokenData>('/secure_auth.php?action=login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    })) as ApiResponse<TokenData> & { code_required?: boolean };

    if (result.success && result.code_required === false && result.data && result.data.token) {
      this.storeToken(result.data.token, result.data.expires_at);
    }

    return result;
  },

  async requestCode(email: string, type: 'otp' | 'magic_link' = 'otp', password?: string): Promise<ApiResponse<{ expires_in: number }>> {
    return secureFetch<{ expires_in: number }>('/secure_auth.php?action=request-code', {
      method: 'POST',
      body: JSON.stringify({ email, type, password }),
    });
  },

  async verifyCode(email: string, code: string, rememberMe: boolean = false): Promise<ApiResponse<TokenData>> {
    const result = await secureFetch<TokenData>('/secure_auth.php?action=verify-code', {
      method: 'POST',
      body: JSON.stringify({ email, code, remember_me: rememberMe }),
    });

    if (result.success && result.data) {
      this.storeToken(result.data.token, result.data.expires_at);
    }

    return result;
  },

  async validateToken(token?: string): Promise<ApiResponse<ValidationData>> {
    const tokenToValidate = token || this.getStoredToken();

    if (!tokenToValidate) {
      return {
        error: 'No token provided',
        success: false,
      };
    }

    return secureFetch<ValidationData>('/secure_auth.php?action=validate', {
      method: 'POST',
      body: JSON.stringify({ token: tokenToValidate }),
    });
  },

  // Client self-service: persist my own UI language (fr/en/es). Token-authed
  // via the X-Auth-Token header that secureFetch already attaches.
  async updateLanguage(language: string): Promise<ApiResponse<{ language: string }>> {
    return secureFetch<{ language: string }>('/secure_auth.php?action=update-language', {
      method: 'POST',
      body: JSON.stringify({ language }),
    });
  },

  async logout(): Promise<ApiResponse<void>> {
    const token = this.getStoredToken();

    if (token) {
      await secureFetch<void>('/secure_auth.php?action=logout', {
        method: 'POST',
        body: JSON.stringify({ token }),
      });
    }

    this.clearToken();
    return { success: true };
  },

  async refreshToken(): Promise<ApiResponse<{ token: string; expires_at: string }>> {
    const token = this.getStoredToken();

    if (!token) {
      return {
        error: 'No token to refresh',
        success: false,
      };
    }

    const result = await secureFetch<{ token: string; expires_at: string }>(
      '/secure_auth.php?action=refresh',
      {
        method: 'POST',
        body: JSON.stringify({ token }),
      }
    );

    if (result.success && result.data) {
      this.storeToken(result.data.token, result.data.expires_at);
    }

    return result;
  },

  storeToken(token: string, expiresAt: string): void {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
    localStorage.setItem(TOKEN_EXPIRY_KEY, expiresAt);
  },

  getStoredToken(): string | null {
    const token = localStorage.getItem(TOKEN_STORAGE_KEY);
    const expiry = localStorage.getItem(TOKEN_EXPIRY_KEY);

    if (!token || !expiry) {
      return null;
    }

    const expiryDate = parseExpiry(expiry);
    if (expiryDate && expiryDate <= new Date()) {
      this.clearToken();
      return null;
    }

    return token;
  },

  clearToken(): void {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    localStorage.removeItem(TOKEN_EXPIRY_KEY);
  },

  isTokenValid(): boolean {
    return this.getStoredToken() !== null;
  },

  getTokenExpiry(): Date | null {
    return parseExpiry(localStorage.getItem(TOKEN_EXPIRY_KEY));
  },
};
