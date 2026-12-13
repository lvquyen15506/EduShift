'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [
  { href: '/admin/revenue', label: 'Doanh thu' },
  { href: '/admin/payments', label: 'Giao dịch' },
  { href: '/admin/wallets', label: 'Số dư doanh nghiệp' },
];

/** Switches between the three money pages, which share one item in the admin menu. */
export default function FinanceTabs() {
  const pathname = usePathname();
  return (
    <nav className="finance-tabs" aria-label="Tài chính">
      {TABS.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          className={pathname === tab.href ? 'active' : ''}
          aria-current={pathname === tab.href ? 'page' : undefined}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
