'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, useState } from 'react';
import {
  AppstoreOutlined,
  BellOutlined,
  CalendarOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  DashboardOutlined,
  DownOutlined,
  LogoutOutlined,
  MenuOutlined,
  SearchOutlined,
  TeamOutlined,
  UnorderedListOutlined,
  UserOutlined,
  SettingOutlined,
  WalletOutlined,
  LineChartOutlined,
} from '@ant-design/icons';
import { Avatar, Badge, Button, Divider, Drawer, Popover } from 'antd';
import { api, mediaUrl } from '@/lib/api';
import { getStoredUser, logout as authLogout, type StoredUser } from '@/lib/auth';
import ChatWidget from '@/components/ChatWidget';
import { BrandLogo } from '@/components/Branding';
import { notificationHref } from '@/lib/notification-links';

type Role = 'STUDENT' | 'EMPLOYER' | 'ADMIN';
type Notification = {
  id: string;
  shift_id?: string | null;
  title: string;
  body: string;
  kind: string;
  is_read: boolean;
  created_at: string;
};
const navigation = {
  STUDENT: [
    { href: '/student', label: 'Tổng quan', icon: <DashboardOutlined /> },
    { href: '/student/shifts', label: 'Tìm ca làm', icon: <SearchOutlined /> },
    { href: '/student/applications', label: 'Ca của tôi', icon: <CheckCircleOutlined /> },
    { href: '/student/following', label: 'Đang theo dõi', icon: <TeamOutlined /> },
    { href: '/student/schedule', label: 'Lịch học', icon: <CalendarOutlined /> },
  ],
  EMPLOYER: [
    { href: '/dashboard', label: 'Tổng quan', icon: <DashboardOutlined /> },
    { href: '/pricing', label: 'Gói đăng ca', icon: <AppstoreOutlined /> },
    { href: '/wallet', label: 'Số dư', icon: <WalletOutlined /> },
    { href: '/shifts', label: 'Ca làm việc', icon: <CalendarOutlined /> },
    { href: '/candidates', label: 'Ứng viên', icon: <TeamOutlined /> },
  ],
  ADMIN: [
    { href: '/admin', label: 'Điều hành', icon: <AppstoreOutlined /> },
    { href: '/admin/plans', label: 'Gói đăng ca', icon: <AppstoreOutlined /> },
    { href: '/admin/revenue', label: 'Tài chính', icon: <LineChartOutlined /> },
    { href: '/admin/notifications', label: 'Thông báo', icon: <BellOutlined /> },
    { href: '/admin/users', label: 'Tài khoản', icon: <UserOutlined /> },
    { href: '/admin/shifts', label: 'Ca làm việc', icon: <UnorderedListOutlined /> },
    { href: '/admin/settings', label: 'Cấu hình', icon: <SettingOutlined /> },
  ],
};
const home = { STUDENT: '/student', EMPLOYER: '/dashboard', ADMIN: '/admin' };
function notificationTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleString('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
}
const notificationMeta: Record<string, { label: string; className: string; icon: React.ReactNode }> = {
  MATCH: { label: 'CA PHÙ HỢP', className: 'pink', icon: <BellOutlined /> },
  FOLLOWED_EMPLOYER: { label: 'DOANH NGHIỆP THEO DÕI', className: 'pink', icon: <BellOutlined /> },
  APPLICATION: { label: 'ỨNG TUYỂN', className: 'green', icon: <TeamOutlined /> },
  INVITATION: { label: 'LỜI MỜI', className: 'purple', icon: <CheckCircleOutlined /> },
  SUCCESS: { label: 'HOÀN TẤT', className: 'green', icon: <CheckCircleOutlined /> },
  SHIFT: { label: 'CA LÀM', className: 'yellow', icon: <ClockCircleOutlined /> },
};
function notificationKind(kind: string) {
  return notificationMeta[kind] || { label: 'CẬP NHẬT', className: 'pink', icon: <BellOutlined /> };
}
// AuthGuard mounts one shell for every signed-in page. Pages still wrap themselves in <AppShell>,
// which then just passes their content through instead of mounting a second frame.
const ShellMounted = createContext(false);

export default function AppShell({ children }: { children: React.ReactNode }) {
  const inShell = useContext(ShellMounted);
  if (inShell) return <>{children}</>;
  return (
    <ShellMounted.Provider value>
      <ShellFrame>{children}</ShellFrame>
    </ShellMounted.Provider>
  );
}

function ShellFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<StoredUser | null>(null);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  useEffect(() => {
    const refreshUser = () => {
      setUser(getStoredUser());
    };
    const timer = window.setTimeout(() => {
      refreshUser();
      api<Notification[]>('/api/notifications')
        .then(setNotifications)
        .catch(() => setNotifications([]));
    }, 0);
    window.addEventListener('edushift-account-updated', refreshUser);
    window.addEventListener('storage', refreshUser);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('edushift-account-updated', refreshUser);
      window.removeEventListener('storage', refreshUser);
    };
  }, []);
  const role: Role = user?.role || 'STUDENT';
  const name =
    (user?.profile?.full_name as string | undefined) ||
    (user?.profile?.company_name as string | undefined) ||
    user?.username ||
    user?.email ||
    'Tài khoản';
  const initials = name
    .split(/\s+/)
    .map((part) => part[0])
    .join('')
    .slice(-2)
    .toUpperCase();
  const unread = notifications.filter((item) => !item.is_read).length;
  const logout = async () => {
    setMobileMenuOpen(false);
    await authLogout();
    router.replace('/login');
  };
  const isActive = (href: string) =>
    pathname === href ||
    (href === '/shifts' && pathname.startsWith('/shifts/')) ||
    (href === '/pricing' && pathname === '/payments') ||
    (href === '/admin/revenue' && (pathname === '/admin/payments' || pathname === '/admin/wallets'));
  const notificationTarget = (item: Notification) => notificationHref(role, item);
  const markRead = async () => {
    try {
      await api('/api/notifications/read-all', { method: 'PATCH' });
      setNotifications((items) => items.map((item) => ({ ...item, is_read: true })));
    } catch {
      /* Keep actual state on API error. */
    }
  };
  const openNotification = async (item: Notification) => {
    if (!item.is_read) {
      setNotifications((items) =>
        items.map((current) => (current.id === item.id ? { ...current, is_read: true } : current)),
      );
      try {
        await api('/api/notifications/' + encodeURIComponent(item.id) + '/read', { method: 'PATCH' });
      } catch {
        /* Keep optimistic UI state. */
      }
    }
    router.push(notificationTarget(item));
  };
  const notificationPanel = (
    <div className="notification-popover">
      <div className="notification-popover-head">
        <div>
          <strong>Thông báo</strong>
          <Badge count={unread} />
        </div>
        <Button type="link" size="small" onClick={markRead}>
          Đánh dấu tất cả đã đọc
        </Button>
      </div>
      <Divider />
      <div className="notification-popover-list">
        {notifications.length ? (
          notifications.slice(0, 4).map((item) => {
            const meta = notificationKind(item.kind);
            return (
              <button
                type="button"
                className={'notification-popover-item ' + (!item.is_read ? 'unread' : '')}
                key={item.id}
                onClick={() => void openNotification(item)}
              >
                <span className={'notification-popover-icon ' + meta.className}>{meta.icon}</span>
                <span className="notification-popover-copy">
                  <span className="notification-popover-meta">
                    <span>{meta.label}</span>
                    <time>{notificationTime(item.created_at)}</time>
                  </span>
                  <b>{item.title}</b>
                  <p>{item.body}</p>
                </span>
                {!item.is_read && <i aria-label="Chưa đọc" />}
              </button>
            );
          })
        ) : (
          <p className="empty-note">Chưa có thông báo mới.</p>
        )}
      </div>
      <Divider />
      <Link href="/notifications" className="notification-popover-footer">
        Xem tất cả thông báo
      </Link>
    </div>
  );
  const accountPanel = (
    <div className="account-popover">
      <div className="account-popover-head">
        <Avatar
          size={42}
          src={mediaUrl(user?.avatar_url)}
          style={{ backgroundColor: '#FFE0EA', color: '#B10E6B', fontWeight: 700 }}
        >
          {initials}
        </Avatar>
        <div>
          <strong>{name}</strong>
          <small>{user?.email || user?.username || 'Tài khoản EduShift'}</small>
        </div>
      </div>
      <Link href="/profile" className="account-popover-link">
        <UserOutlined /> Hồ sơ cá nhân
      </Link>
      <button
        type="button"
        className="account-popover-logout"
        onClick={() => {
          void logout();
        }}
      >
        <LogoutOutlined /> Đăng xuất
      </button>
    </div>
  );
  return (
    <div className={'product-shell role-' + role.toLowerCase()}>
      {role === 'EMPLOYER' && (
        <aside className="employer-sidebar">
          <Link href="/dashboard" className="brand employer-sidebar-brand" aria-label="EduShift">
            <BrandLogo />
            <small>DOANH NGHIỆP</small>
          </Link>
          <nav className="employer-sidebar-nav" aria-label="Điều hướng doanh nghiệp">
            {navigation.EMPLOYER.map((link) => (
              <Link
                key={link.href}
                className={isActive(link.href) ? 'active' : ''}
                aria-current={isActive(link.href) ? 'page' : undefined}
                href={link.href}
              >
                <span>{link.icon}</span>
                {link.label}
              </Link>
            ))}
          </nav>
        </aside>
      )}
      <header className="product-topbar">
        <Button
          type="text"
          className="mobile-menu-button"
          icon={<MenuOutlined />}
          aria-label="Mở menu điều hướng"
          aria-expanded={mobileMenuOpen}
          aria-controls="mobile-product-navigation"
          onClick={() => setMobileMenuOpen(true)}
        />
        <Link href={home[role]} className="brand" aria-label="EduShift">
          <BrandLogo />
        </Link>
        <span className="workspace-label">
          {role === 'STUDENT'
            ? 'Không gian sinh viên'
            : role === 'ADMIN'
              ? 'Bảng điều hành'
              : 'Không gian doanh nghiệp'}
        </span>
        <nav className="product-nav" aria-label="Điều hướng chính">
          {navigation[role].map((link) => (
            <Link
              key={link.href}
              className={isActive(link.href) ? 'active' : ''}
              aria-current={isActive(link.href) ? 'page' : undefined}
              href={link.href}
            >
              <span>{link.icon}</span>
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="product-actions">
          <Popover trigger="click" placement="bottomRight" arrow={false} content={notificationPanel}>
            <Button type="text" className="notification-button" aria-label="Thông báo">
              <Badge count={unread} size="small">
                <BellOutlined />
              </Badge>
            </Button>
          </Popover>
          <Popover trigger={['hover', 'click']} placement="bottomRight" arrow={false} content={accountPanel}>
            <button
              type="button"
              className="user-chip account-trigger"
              aria-label="Mở menu tài khoản"
              aria-haspopup="true"
            >
              <Avatar
                size={36}
                src={mediaUrl(user?.avatar_url)}
                style={{ backgroundColor: '#FFE0EA', color: '#B10E6B', fontWeight: 700 }}
              >
                {initials}
              </Avatar>
              <span className="account-trigger-text">
                <b>{name}</b>
                <small>
                  {role === 'ADMIN' ? 'Quản trị viên' : role === 'STUDENT' ? 'Sinh viên' : 'Doanh nghiệp'}
                </small>
              </span>
              <DownOutlined className="account-chevron" />
            </button>
          </Popover>
        </div>
      </header>
      <Drawer
        className="product-mobile-drawer"
        title={
          <Link href={home[role]} className="brand" onClick={() => setMobileMenuOpen(false)}>
            <BrandLogo />
          </Link>
        }
        placement="left"
        size={320}
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
      >
        <span className="mobile-menu-caption">
          {role === 'STUDENT'
            ? 'Không gian sinh viên'
            : role === 'ADMIN'
              ? 'Bảng điều hành'
              : 'Không gian doanh nghiệp'}
        </span>
        <nav id="mobile-product-navigation" className="mobile-product-nav" aria-label="Điều hướng mobile">
          {navigation[role].map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={isActive(link.href) ? 'active' : ''}
              aria-current={isActive(link.href) ? 'page' : undefined}
              onClick={() => setMobileMenuOpen(false)}
            >
              <span>{link.icon}</span>
              {link.label}
            </Link>
          ))}
          <Link
            href="/notifications"
            className={pathname === '/notifications' ? 'active' : ''}
            aria-current={pathname === '/notifications' ? 'page' : undefined}
            onClick={() => setMobileMenuOpen(false)}
          >
            <span>
              <BellOutlined />
            </span>
            Thông báo{unread > 0 && <Badge count={unread} size="small" />}
          </Link>
          <Link
            href="/profile"
            className={pathname === '/profile' ? 'active' : ''}
            aria-current={pathname === '/profile' ? 'page' : undefined}
            onClick={() => setMobileMenuOpen(false)}
          >
            <span>
              <UserOutlined />
            </span>
            Hồ sơ cá nhân
          </Link>
        </nav>
        <button
          className="mobile-menu-logout"
          type="button"
          onClick={() => {
            void logout();
          }}
        >
          <LogoutOutlined /> Đăng xuất
        </button>
      </Drawer>
      <main className="product-content">{children}</main>
      <ChatWidget support={Boolean(user)} />
    </div>
  );
}
