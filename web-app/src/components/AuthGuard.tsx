'use client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Alert, Button, Spin } from 'antd';
import { API_URL } from '@/lib/api';
import AppShell from '@/components/AppShell';
import {
  clearSession,
  getAccessToken,
  getStoredUser,
  hasSessionHint,
  isPublicPath,
  logout,
  refreshAccessToken,
  updateStoredUser,
  type Role,
} from '@/lib/auth';

const home: Record<Role, string> = { STUDENT: '/student', EMPLOYER: '/dashboard', ADMIN: '/admin' };

function allowed(path: string, role: Role) {
  if (path === '/profile' || path.startsWith('/profiles/')) return role === 'STUDENT' || role === 'EMPLOYER';
  if (path.startsWith('/admin')) return role === 'ADMIN';
  if (path.startsWith('/student')) return role === 'STUDENT';
  if (path.startsWith('/dashboard') || path.startsWith('/candidates') || path.startsWith('/shifts/new'))
    return role === 'EMPLOYER';
  if (path.startsWith('/checkout') || path.startsWith('/payments') || path.startsWith('/wallet'))
    return role === 'EMPLOYER';
  if (path.startsWith('/student/shifts')) return role === 'STUDENT';
  if (path.startsWith('/shifts')) return role === 'EMPLOYER';
  if (path.startsWith('/notifications')) return true;
  return false;
}

// Pages that clear or replace the signed-in account. Visiting one forgets the checked role,
// so the next signed-in page checks the (possibly different) account again.
const AUTH_PAGES = ['/login', '/register', '/forgot-password'];

const subscribeAccount = (onChange: () => void) => {
  window.addEventListener('storage', onChange);
  window.addEventListener('edushift-account-updated', onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener('edushift-account-updated', onChange);
  };
};
const readStoredRole = () => (getStoredUser()?.role as Role | undefined) ?? null;

/**
 * Checks the session once, then keeps a single AppShell mounted while the user moves between
 * signed-in pages. Switching tabs only re-checks the role locally: no /api/auth/me call, no
 * full-page spinner, and the menu, notifications and assistant stay in place. An expired session
 * is still caught by the API client, which sends any 401 back to the login page.
 */
export default function AuthGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isPublic = isPublicPath(pathname);
  const [check, setCheck] = useState<{ status: 'checking' | 'ready' | 'error'; role: Role | null }>({
    status: 'checking',
    role: null,
  });
  // Signed-in visitors see /pricing inside their workspace; guests see the public page.
  const storedRole = useSyncExternalStore(subscribeAccount, readStoredRole, () => null);

  // Reset during render (not in an effect) when the user reaches a sign-in page.
  const [seenPath, setSeenPath] = useState(pathname);
  if (seenPath !== pathname) {
    setSeenPath(pathname);
    if (AUTH_PAGES.includes(pathname) && check.status !== 'checking')
      setCheck({ status: 'checking', role: null });
  }

  const needsCheck = !isPublic && check.status === 'checking';
  useEffect(() => {
    if (!needsCheck) return;
    const controller = new AbortController();
    const toLogin = () => router.replace('/login?next=' + encodeURIComponent(window.location.pathname));

    const validate = async () => {
      // Signed out (no cached account and no in-memory token): skip the refresh call,
      // which can only answer 401, and go straight to the login page.
      if (!hasSessionHint()) return toLogin();
      const token = await getAccessToken();
      if (controller.signal.aborted) return;
      if (!token) {
        if (!getStoredUser()) {
          clearSession();
          return toLogin();
        }
        setCheck({ status: 'error', role: null });
        return;
      }

      try {
        const fetchMe = (bearer: string) =>
          fetch(API_URL + '/api/auth/me', {
            headers: { Authorization: 'Bearer ' + bearer },
            credentials: 'include',
            cache: 'no-store',
            signal: controller.signal,
          });

        let response = await fetchMe(token);
        if (response.status === 401) {
          const refreshed = await refreshAccessToken();
          if (controller.signal.aborted) return;
          if (!refreshed) {
            clearSession();
            return toLogin();
          }
          response = await fetchMe(refreshed);
        }

        if (response.status === 401 || response.status === 403) {
          clearSession();
          return toLogin();
        }
        if (!response.ok) throw new Error('Không thể xác thực phiên đăng nhập');

        const me = await response.json();
        const role = me.role as Role;
        if (!home[role]) {
          await logout();
          router.replace('/login');
          return;
        }

        updateStoredUser({
          user_id: me.id,
          role,
          profile: me.profile,
          username: me.username,
          email: me.email,
          avatar_url: me.avatar_url,
        });
        setCheck({ status: 'ready', role });
      } catch {
        if (!controller.signal.aborted) setCheck({ status: 'error', role: null });
      }
    };

    void validate();
    return () => controller.abort();
  }, [needsCheck, router]);

  const role = check.role;
  const blocked = !isPublic && role !== null && !allowed(pathname, role);
  useEffect(() => {
    if (blocked && role) router.replace(home[role]);
  }, [blocked, role, router]);

  if (isPublic) {
    if (pathname === '/pricing' && (role || storedRole)) return <AppShell>{children}</AppShell>;
    return <>{children}</>;
  }
  if (check.status === 'error') {
    return (
      <div className="auth-loading">
        <Alert
          type="error"
          title="Không thể kết nối máy chủ"
          description="Vui lòng kiểm tra kết nối mạng rồi thử lại."
          action={<Button onClick={() => window.location.reload()}>Thử lại</Button>}
        />
      </div>
    );
  }
  if (check.status !== 'ready' || blocked) {
    return (
      <div className="auth-loading">
        <Spin description="Đang xác thực..." />
      </div>
    );
  }
  return <AppShell>{children}</AppShell>;
}
