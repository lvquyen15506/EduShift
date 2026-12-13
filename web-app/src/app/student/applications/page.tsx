'use client';
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Alert, Button, Empty, Skeleton, Tabs, message } from 'antd';
import AppShell from '@/components/AppShell';
import { useNow } from '@/components/student/ApplicationActions';
import ApplicationCard from '@/components/student/ApplicationCard';
import { api } from '@/lib/api';
import { lastAnswer } from '@/lib/answer-cache';
import {
  APPLICATION_TABS,
  applicationTab,
  type ApplicationTab,
  type StudentApplication,
} from '@/lib/applications';

const EMPTY_TEXT: Record<ApplicationTab, string> = {
  upcoming: 'Bạn chưa có ca nào sắp tới',
  pending: 'Không có đơn hoặc lời mời nào đang chờ',
  done: 'Chưa có ca nào đã kết thúc',
};

function sortTab(rows: StudentApplication[], tab: ApplicationTab): StudentApplication[] {
  const direction = tab === 'done' ? -1 : 1;
  return [...rows].sort(
    (a, b) => direction * (new Date(a.start_time).getTime() - new Date(b.start_time).getTime()),
  );
}

function MyApplications() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const now = useNow();
  const [messageApi, contextHolder] = message.useMessage();
  const requested = params.get('tab');
  const [rows, setRows] = useState<StudentApplication[] | null>(() =>
    lastAnswer<StudentApplication[]>('/api/student/applications'),
  );
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setRows(await api<StudentApplication[]>('/api/student/applications'));
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không tải được danh sách ca');
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch
    void load();
  }, [load]);

  const grouped = useMemo(() => {
    const result: Record<ApplicationTab, StudentApplication[]> = { upcoming: [], pending: [], done: [] };
    for (const row of rows ?? []) result[applicationTab(row, now)].push(row);
    return result;
  }, [rows, now]);
  // No tab in the link: open the first one that has something, so a pending application is never hidden.
  const activeTab: ApplicationTab = APPLICATION_TABS.some((tab) => tab.key === requested)
    ? (requested as ApplicationTab)
    : (APPLICATION_TABS.find((tab) => grouped[tab.key].length)?.key ?? 'upcoming');

  const retry = () => {
    setError('');
    setRows(null);
    void load();
  };
  const changeTab = (key: string) => router.replace(`${pathname}?tab=${key}`, { scroll: false });

  const renderTab = (tab: ApplicationTab) => {
    const items = sortTab(grouped[tab], tab);
    if (!items.length) {
      return (
        <Empty description={EMPTY_TEXT[tab]}>
          <Link href="/student/shifts" className="action-button primary">
            Tìm ca làm
          </Link>
        </Empty>
      );
    }
    return (
      <div className="application-grid">
        {items.map((item) => (
          <ApplicationCard key={item.id} application={item} onChanged={load} messageApi={messageApi} />
        ))}
      </div>
    );
  };

  return (
    <div className="role-page student-page">
      {contextHolder}
      <div className="role-heading">
        <div>
          <span className="eyebrow">SINH VIÊN / CA CỦA TÔI</span>
          <h1>Ca của tôi</h1>
          <p>Theo dõi đơn ứng tuyển, lời mời và các ca bạn đã nhận.</p>
        </div>
      </div>
      {error && (
        <Alert
          type="error"
          showIcon
          title={error}
          action={
            <Button size="small" onClick={retry}>
              Thử lại
            </Button>
          }
        />
      )}
      {!rows ? (
        error ? null : (
          <Skeleton active />
        )
      ) : (
        <Tabs
          activeKey={activeTab}
          onChange={changeTab}
          items={APPLICATION_TABS.map((tab) => ({
            key: tab.key,
            label: `${tab.label} (${grouped[tab.key].length})`,
            children: renderTab(tab.key),
          }))}
        />
      )}
    </div>
  );
}

export default function StudentApplicationsPage() {
  return (
    <AppShell>
      <Suspense fallback={<Skeleton active />}>
        <MyApplications />
      </Suspense>
    </AppShell>
  );
}
