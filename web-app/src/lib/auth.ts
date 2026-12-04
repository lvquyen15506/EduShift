export const API_URL = process.env.NEXT_PUBLIC_API_URL || '';

const USER_STORAGE_KEY = 'user';
const ACCOUNT_UPDATED_EVENT = 'edushift-account-updated';
const TOKEN_REFRESH_LEEWAY_MS = 15_000;

export const PUBLIC_PATHS = [
  '/',
  '/login',
  '/register',
  '/forgot-password',
  '/pricing',
  '/support',
  '/terms',
  '/privacy',
];

export type Role = 'STUDENT' | 'EMPLOYER' | 'ADMIN';

export type StoredUser = {
  user_id?: string;
  role: Role;
  username?: string | null;
  email?: string | null;
  avatar_data?: string | null;
  profile?: Record<string, unknown> | null;
};

export type AuthSessionResponse = {
  access_token: string;
  token_type?: string;
  expires_in?: number;
  user_id?: string;
  id?: string;
  role?: string;
  username?: string | null;
  email?: string | null;
  avatar_data?: string | null;
  profile?: Record<string, unknown> | null;
};

let accessToken: string | null = null;
let accessTokenExpiresAt: number | null = null;
let refreshPromise: Promise<string | null> | null = null;

function isRole(value: unknown): value is Role {
  return value === 'STUDENT' || value === 'EMPLOYER' || value === 'ADMIN';
}

function sanitizeStoredUser(raw: Record<string, unknown>): StoredUser | null {
  if (!isRole(raw.role)) return null;
  const userId =
    typeof raw.user_id === 'string' ? raw.user_id : typeof raw.id === 'string' ? raw.id : undefined;
  return {
    ...(userId ? { user_id: userId } : {}),
    role: raw.role,
    ...(raw.username !== undefined ? { username: raw.username as string | null } : {}),
    ...(raw.email !== undefined ? { email: raw.email as string | null } : {}),
    ...(raw.avatar_data !== undefined ? { avatar_data: raw.avatar_data as string | null } : {}),
    ...(raw.profile !== undefined ? { profile: raw.profile as Record<string, unknown> | null } : {}),
  };
}

function notifyAccountUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(ACCOUNT_UPDATED_EVENT));
  }
}

function migrateLegacyStoredUser(): StoredUser | null {
  if (typeof window === 'undefined') return null;
  const rawValue = localStorage.getItem(USER_STORAGE_KEY);
  if (!rawValue) return null;
  try {
    const parsed = JSON.parse(rawValue) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') {
      localStorage.removeItem(USER_STORAGE_KEY);
      return null;
    }
    const sanitized = sanitizeStoredUser(parsed);
    if (!sanitized) {
      localStorage.removeItem(USER_STORAGE_KEY);
      return null;
    }
    if (
      'access_token' in parsed ||
      'refresh_token' in parsed ||
      'token_type' in parsed ||
      'expires_in' in parsed
    ) {
      localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(sanitized));
    }
    return sanitized;
  } catch {
    localStorage.removeItem(USER_STORAGE_KEY);
    return null;
  }
}

if (typeof window !== 'undefined') {
  migrateLegacyStoredUser();
}

function decodeJwtExpMs(token: string): number | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(base64)) as { exp?: unknown };
    return typeof payload.exp === 'number' ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

function storeAccessToken(token: string, expiresInSeconds?: number): void {
  accessToken = token;
  if (typeof expiresInSeconds === 'number' && Number.isFinite(expiresInSeconds) && expiresInSeconds > 0) {
    accessTokenExpiresAt = Date.now() + expiresInSeconds * 1000;
    return;
  }
  accessTokenExpiresAt = decodeJwtExpMs(token);
}

function hasValidInMemoryToken(): boolean {
  if (!accessToken) return false;
  if (accessTokenExpiresAt !== null && Date.now() >= accessTokenExpiresAt - TOKEN_REFRESH_LEEWAY_MS) {
    return false;
  }
  return true;
}

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.includes(pathname);
}

export function getInMemoryAccessToken(): string | null {
  return hasValidInMemoryToken() ? accessToken : null;
}

export function getStoredUser(): StoredUser | null {
  return migrateLegacyStoredUser();
}

export function hasSessionHint(): boolean {
  return Boolean(accessToken || getStoredUser());
}

export function updateStoredUser(data: Record<string, unknown>): StoredUser | null {
  if (typeof window === 'undefined') return null;
  const existing = getStoredUser() || {};
  const merged = sanitizeStoredUser({ ...existing, ...data });
  if (!merged) return null;
  localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(merged));
  notifyAccountUpdated();
  return merged;
}

export function setSession(loginResponse: AuthSessionResponse): void {
  if (typeof loginResponse.access_token === 'string' && loginResponse.access_token) {
    storeAccessToken(loginResponse.access_token, loginResponse.expires_in);
  }
  updateStoredUser(loginResponse as unknown as Record<string, unknown>);
}

export function clearSession(): void {
  accessToken = null;
  accessTokenExpiresAt = null;
  if (typeof window !== 'undefined') {
    localStorage.removeItem(USER_STORAGE_KEY);
    notifyAccountUpdated();
  }
}

export async function refreshAccessToken(): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    try {
      const response = await fetch(`${API_URL}/api/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
      });
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          clearSession();
        }
        return null;
      }
      const data = (await response.json().catch(() => ({}))) as Partial<AuthSessionResponse>;
      if (typeof data.access_token !== 'string' || !data.access_token) {
        clearSession();
        return null;
      }
      storeAccessToken(data.access_token, data.expires_in);
      return data.access_token;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export async function getAccessToken(): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  if (hasValidInMemoryToken()) return accessToken;
  return refreshAccessToken();
}

export async function logout(): Promise<void> {
  try {
    await fetch(`${API_URL}/api/auth/logout`, {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
    });
  } catch {
    // Clear local session even if the network request fails.
  } finally {
    clearSession();
  }
}
