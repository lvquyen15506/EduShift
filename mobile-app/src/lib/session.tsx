import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { api, ApiError, registerAuthBridge } from './api';
import { registerPushToken, removePushToken } from './push';
import { clearStoredRefreshToken, getStoredRefreshToken, setStoredRefreshToken } from './token-storage';

export const EMPLOYER_ACCOUNT_MESSAGE =
  'Ứng dụng này dành cho sinh viên. Tài khoản doanh nghiệp và quản trị dùng trên web edushift.site.';

type Session = { access_token: string; role: 'STUDENT'; user_id: string; username?: string };
type LoginResponse = {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  role: string;
  user_id: string;
  username?: string;
};
type RefreshResponse = {
  access_token: string;
  token_type?: string;
  expires_in?: number;
  refresh_token?: string;
};
type MeResponse = { id: string; role: string; username?: string | null };

type AuthContextValue = {
  session: Session | null;
  loading: boolean;
  signIn: (identifier: string, password: string) => Promise<void>;
  signUp: (fullName: string, username: string, email: string, password: string) => Promise<void>;
  verifySignUp: (email: string, code: string, username: string) => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: (password: string) => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const latestTokenRef = useRef<string | null>(null);
  const refreshPromiseRef = useRef<Promise<string | null> | null>(null);
  const registeredUserIdRef = useRef<string | null>(null);

  const applySession = useCallback((next: Session | null) => {
    latestTokenRef.current = next?.access_token ?? null;
    setSession(next);
  }, []);

  const clearLocalSession = useCallback(async () => {
    await clearStoredRefreshToken();
    applySession(null);
  }, [applySession]);

  const refreshSession = useCallback(async (failedToken?: string): Promise<string | null> => {
    if (latestTokenRef.current && failedToken && latestTokenRef.current !== failedToken) {
      return latestTokenRef.current;
    }
    if (refreshPromiseRef.current) return refreshPromiseRef.current;

    const promise = (async () => {
      try {
        const refreshToken = await getStoredRefreshToken();
        if (!refreshToken) return null;
        const data = await api<RefreshResponse>('/api/auth/refresh', {
          method: 'POST',
          body: { refresh_token: refreshToken },
          skipAuthRefresh: true,
        });
        if (!data.access_token) return null;
        if (data.refresh_token) {
          await setStoredRefreshToken(data.refresh_token);
        }
        latestTokenRef.current = data.access_token;
        setSession((current) => (current ? { ...current, access_token: data.access_token } : current));
        return data.access_token;
      } catch (error) {
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
          await clearStoredRefreshToken().catch(() => {});
        }
        return null;
      } finally {
        refreshPromiseRef.current = null;
      }
    })();

    refreshPromiseRef.current = promise;
    return promise;
  }, []);

  const handleAuthFailure = useCallback(async () => {
    const token = latestTokenRef.current;
    if (token) await removePushToken(token).catch(() => {});
    await clearLocalSession();
  }, [clearLocalSession]);

  useEffect(() => {
    registerAuthBridge({
      getAccessToken: () => latestTokenRef.current,
      refreshSession,
      handleAuthFailure,
    });
    return () => registerAuthBridge(null);
  }, [refreshSession, handleAuthFailure]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const refreshToken = await getStoredRefreshToken();
        if (!refreshToken) {
          await clearStoredRefreshToken();
          return;
        }
        const refreshed = await api<RefreshResponse>('/api/auth/refresh', {
          method: 'POST',
          body: { refresh_token: refreshToken },
          skipAuthRefresh: true,
        });
        if (!refreshed.access_token) {
          throw new ApiError('Phiên đăng nhập đã hết hạn', 401);
        }
        if (refreshed.refresh_token) {
          await setStoredRefreshToken(refreshed.refresh_token);
        }
        const me = await api<MeResponse>('/api/auth/me', {
          token: refreshed.access_token,
          skipAuthRefresh: true,
        });
        if (me.role !== 'STUDENT') {
          throw new ApiError('Phiên đăng nhập không hợp lệ', 401);
        }
        if (active) {
          applySession({
            access_token: refreshed.access_token,
            role: 'STUDENT',
            user_id: me.id,
            username: me.username || undefined,
          });
        }
      } catch (error) {
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
          await clearStoredRefreshToken().catch(() => {});
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [applySession]);

  const persist = useCallback(
    async (data: LoginResponse, username?: string) => {
      if (data.role !== 'STUDENT') throw new Error(EMPLOYER_ACCOUNT_MESSAGE);
      if (data.refresh_token) {
        await setStoredRefreshToken(data.refresh_token);
      }
      applySession({
        access_token: data.access_token,
        role: 'STUDENT',
        user_id: data.user_id,
        username: data.username || username,
      });
    },
    [applySession],
  );

  const signIn = useCallback(
    async (identifier: string, password: string) => {
      const data = await api<LoginResponse>('/api/auth/login', {
        method: 'POST',
        body: { identifier, password, client: 'mobile' },
        skipAuthRefresh: true,
      });
      await persist(data, identifier);
    },
    [persist],
  );

  const signUp = useCallback(async (fullName: string, username: string, email: string, password: string) => {
    await api('/api/auth/register', {
      method: 'POST',
      body: { role: 'STUDENT', full_name: fullName, username, email, password },
      skipAuthRefresh: true,
    });
  }, []);

  const verifySignUp = useCallback(
    async (email: string, code: string, username: string) => {
      const data = await api<LoginResponse>('/api/auth/register/verify', {
        method: 'POST',
        body: { email, code, client: 'mobile' },
        skipAuthRefresh: true,
      });
      await persist(data, username);
    },
    [persist],
  );

  const signOut = useCallback(async () => {
    const currentToken = latestTokenRef.current;
    const refreshToken = await getStoredRefreshToken();
    if (currentToken) await removePushToken(currentToken).catch(() => {});
    if (refreshToken) {
      await api('/api/auth/logout', {
        method: 'POST',
        body: { refresh_token: refreshToken },
        skipAuthRefresh: true,
      }).catch(() => {});
    }
    await clearLocalSession();
  }, [clearLocalSession]);

  const deleteAccount = useCallback(
    async (password: string) => {
      const currentToken = latestTokenRef.current;
      if (!currentToken) throw new Error('Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.');
      await removePushToken(currentToken).catch(() => {});
      await api('/api/me', { method: 'DELETE', token: currentToken, body: { password } });
      // The server already revoked every session; only local state is left to clear.
      await clearLocalSession();
    },
    [clearLocalSession],
  );

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      const currentToken = latestTokenRef.current;
      if (!currentToken) throw new Error('Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.');
      // A 403 here means the current password is wrong; api() does not sign the user out for it.
      const data = await api<LoginResponse>('/api/auth/change-password', {
        method: 'POST',
        token: currentToken,
        body: { current_password: currentPassword, new_password: newPassword, client: 'mobile' },
      });
      // The server revoked every session and issued new tokens for this device.
      await persist(data, session?.username);
    },
    [persist, session?.username],
  );

  useEffect(() => {
    if (!session) {
      registeredUserIdRef.current = null;
      return;
    }
    if (registeredUserIdRef.current === session.user_id) return;
    registeredUserIdRef.current = session.user_id;
    void registerPushToken(session.access_token).catch(() => {});
  }, [session]);

  const value = useMemo(
    () => ({ session, loading, signIn, signUp, verifySignUp, signOut, deleteAccount, changePassword }),
    [session, loading, signIn, signUp, verifySignUp, signOut, deleteAccount, changePassword],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useSession() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useSession must be used inside AuthProvider');
  return context;
}
