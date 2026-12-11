import {
  API_URL,
  clearSession,
  getAccessToken,
  hasSessionHint,
  isPublicPath,
  refreshAccessToken,
} from '@/lib/auth';

export type ListResult<T> = { items: T[]; total: number };

async function send(path: string, token: string | null, signal?: AbortSignal): Promise<Response> {
  return fetch(`${API_URL}${path}`, {
    cache: 'no-store',
    signal,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
}

function totalFrom(response: Response, fallback: number): number {
  const header = response.headers.get('X-Total-Count');
  const total = header === null ? NaN : Number(header);
  return Number.isFinite(total) && total >= 0 ? total : fallback;
}

/**
 * GET a JSON array and also read the X-Total-Count header (api() only returns the body).
 * Same token and refresh behaviour as api(); falls back to the page length when the header is missing.
 */
export async function apiList<T>(path: string, signal?: AbortSignal): Promise<ListResult<T>> {
  let token = hasSessionHint() ? await getAccessToken() : null;
  let response = await send(path, token, signal);
  if (response.status === 401) {
    token = await refreshAccessToken();
    if (token) response = await send(path, token, signal);
    if (response.status === 401) {
      clearSession();
      if (typeof window !== 'undefined' && !isPublicPath(window.location.pathname)) {
        window.location.replace(
          '/login?next=' + encodeURIComponent(window.location.pathname + window.location.search),
        );
      }
    }
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(data && typeof data.detail === 'string' ? data.detail : 'Không thể tải dữ liệu');
  }
  const items = Array.isArray(data) ? (data as T[]) : [];
  return { items, total: totalFrom(response, items.length) };
}
