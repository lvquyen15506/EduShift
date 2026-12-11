'use client';
import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Alert, Button, Spin } from 'antd';
import { API_URL } from '@/lib/api';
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
  if (path.startsWith('/checkout') || path.startsWith('/payments')) return role === 'EMPLOYER';
  if (path.startsWith('/student/shifts')) return role === 'STUDENT';
  if (path.startsWith('/shifts')) return role === 'EMPLOYER';
  if (path.startsWith('/notifications')) return true;
  return false;
}

export default function AuthGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [state, setState] = useState<{ path: string; status: 'ready' | 'error' } | null>(null);

  useEffect(() => {
    if (isPublicPath(pathname)) return;
    const controller = new AbortController();

    const validate = async () => {
      // Signed out (no cached account and no in-memory token): skip the refresh call,
      // which can only answer 401, and go straight to the login page.
      if (!hasSessionHint()) {
        router.replace('/login?next=' + encodeURIComponent(pathname));
        return;
      }
      const token = await getAccessToken();
      if (controller.signal.aborted) return;
      if (!token) {
        if (!getStoredUser()) {
          clearSession();
          router.replace('/login?next=' + encodeURIComponent(pathname));
          return;
        }
        setState({ path: pathname, status: 'error' });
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
            router.replace('/login?next=' + encodeURIComponent(pathname));
            return;
          }
          response = await fetchMe(refreshed);
        }

        if (response.status === 401 || response.status === 403) {
          clearSession();
          router.replace('/login?next=' + encodeURIComponent(pathname));
          return;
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

        if (!allowed(pathname, role)) {
          router.replace(home[role]);
          return;
        }
        setState({ path: pathname, status: 'ready' });
      } catch {
        if (!controller.signal.aborted) setState({ path: pathname, status: 'error' });
      }
    };

    void validate();
    return () => controller.abort();
  }, [pathname, router]);

  if (isPublicPath(pathname)) return <>{children}</>;
  if (state?.path === pathname && state.status === 'error') {
    return (
      <div className="auth-loading">
        <Alert
          type="error"
          title="Không thể kết nối máy chủ"
          description="Vui lòng thử lại sau khi kiểm tra Docker Compose."
          action={<Button onClick={() => window.location.reload()}>Thử lại</Button>}
        />
      </div>
    );
  }
  if (state?.path !== pathname || state.status !== 'ready') {
    return (
      <div className="auth-loading">
        <Spin description="Đang xác thực..." />
      </div>
    );
  }
  return <>{children}</>;
}
