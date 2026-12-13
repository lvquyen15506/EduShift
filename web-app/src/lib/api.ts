import {
  API_URL,
  clearSession,
  getAccessToken,
  getInMemoryAccessToken,
  getStoredUser,
  hasSessionHint,
  isPublicPath,
  refreshAccessToken,
} from '@/lib/auth';
import { rememberAnswer } from '@/lib/answer-cache';

export { API_URL };

/** Error thrown by `api` for a non-2xx response; `status` is the HTTP status code. */
export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

/** Avatar and other media paths come back relative (/api/media/...); point them at the API host. */
export function mediaUrl(path: string | null | undefined): string | undefined {
  if (!path) return undefined;
  return /^https?:\/\//.test(path) ? path : `${API_URL}${path}`;
}

function isAuthPath(path: string): boolean {
  return path === '/api/auth' || path.startsWith('/api/auth/');
}

function shouldSkipRefreshRetry(path: string): boolean {
  return (
    path.startsWith('/api/auth/login') ||
    path.startsWith('/api/auth/refresh') ||
    (path.startsWith('/api/auth/logout') && !path.startsWith('/api/auth/logout-all')) ||
    path.startsWith('/api/auth/register') ||
    path.startsWith('/api/auth/password-reset')
  );
}

function redirectToLoginIfProtected(): void {
  if (typeof window === 'undefined') return;
  if (isPublicPath(window.location.pathname)) return;
  const currentPath = window.location.pathname + window.location.search;
  window.location.replace('/login?next=' + encodeURIComponent(currentPath));
}

function buildFetchInit(init: RequestInit, path: string, token: string | null): RequestInit {
  const credentials = init.credentials ?? (isAuthPath(path) ? 'include' : undefined);
  return {
    ...init,
    ...(credentials ? { credentials } : {}),
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers || {}),
    },
    cache: 'no-store',
  };
}

export function authHeaders(): HeadersInit {
  if (typeof window === 'undefined') return {};
  const token = getInMemoryAccessToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const skipRetry = shouldSkipRefreshRetry(path);
  const hadSession = !skipRetry && hasSessionHint();
  let token = hadSession ? await getAccessToken() : null;

  if (
    hadSession &&
    !token &&
    typeof window !== 'undefined' &&
    !getStoredUser() &&
    !isPublicPath(window.location.pathname)
  ) {
    redirectToLoginIfProtected();
    throw new Error('Phiên đăng nhập đã hết hạn');
  }

  let response = await fetch(`${API_URL}${path}`, buildFetchInit(init, path, token));

  if (response.status === 401 && !skipRetry) {
    const refreshed = await refreshAccessToken();
    if (refreshed) {
      token = refreshed;
      response = await fetch(`${API_URL}${path}`, buildFetchInit(init, path, token));
    }
    if (response.status === 401) {
      clearSession();
      redirectToLoginIfProtected();
    }
  }

  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError(
      typeof data.detail === 'string' ? data.detail : 'Không thể tải dữ liệu',
      response.status,
    );
  }
  if (!init.method || init.method.toUpperCase() === 'GET') rememberAnswer(path, data);
  return data as T;
}
