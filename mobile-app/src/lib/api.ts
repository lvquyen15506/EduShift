// Release builds run on physical devices; local development can override this.
const fallbackUrl = 'https://api.edushift.site';
export const API_URL = (process.env.EXPO_PUBLIC_API_URL || fallbackUrl).replace(/\/$/, '');

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export type ApiOptions = {
  method?: string;
  body?: unknown;
  token?: string;
  signal?: AbortSignal;
  skipAuthRefresh?: boolean;
};

type AuthBridge = {
  getAccessToken: () => string | null;
  refreshSession: (failedToken?: string) => Promise<string | null>;
  handleAuthFailure: () => Promise<void>;
};

let authBridge: AuthBridge | null = null;

export function registerAuthBridge(bridge: AuthBridge | null): void {
  authBridge = bridge;
}

async function sendRequest(path: string, options: ApiOptions, bearerToken?: string): Promise<Response> {
  return fetch(API_URL + path, {
    method: options.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(bearerToken ? { Authorization: 'Bearer ' + bearerToken } : {}),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: options.signal,
  });
}

export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const canRefresh = Boolean(options.token && !options.skipAuthRefresh && authBridge);
  let activeToken = canRefresh ? authBridge?.getAccessToken() || options.token : options.token;
  let response = await sendRequest(path, options, activeToken);

  if (response.status === 401 && canRefresh && authBridge) {
    const refreshedToken = await authBridge.refreshSession(activeToken);
    if (refreshedToken) {
      activeToken = refreshedToken;
      response = await sendRequest(path, options, activeToken);
    }
    if (response.status === 401) {
      await authBridge.handleAuthFailure();
    }
  }

  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError(
      typeof data.detail === 'string' ? data.detail : 'Không thể kết nối EduShift. Vui lòng thử lại.',
      response.status,
    );
  }
  return data as T;
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Đã xảy ra lỗi. Vui lòng thử lại.';
}
