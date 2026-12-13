'use client';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Alert, Button, Card, Empty, Input, Pagination, Select, Skeleton, Tag, message } from 'antd';
import { CalendarOutlined, DollarOutlined, EnvironmentOutlined, FilterOutlined } from '@ant-design/icons';
import AppShell from '@/components/AppShell';
import FitBadge from '@/components/student/FitBadge';
import { apiList } from '@/lib/api-list';
import { applicationApi, applicationStatus, type ApplicationStatus } from '@/lib/applications';
import { directionsUrl, type ShiftFit } from '@/lib/shift-fit';
import { formatShiftRange } from '@/lib/vn-time';

const PAGE_SIZE = 12;
const DEBOUNCE_MS = 400;

type Shift = ShiftFit & {
  id: string;
  employer_id?: string;
  company_name?: string;
  title: string;
  location: string;
  latitude?: number | null;
  longitude?: number | null;
  start_time: string;
  end_time: string;
  /** Overlaps a shift this student already holds. */
  shift_conflict?: boolean;
  hourly_rate: number;
  required_skills: string[];
  applicants: number;
  application_id?: string | null;
  application_status?: ApplicationStatus | null;
};

type Filters = {
  q: string;
  date_from: string;
  date_to: string;
  min_rate: string;
  skill: string;
  sort: string;
  page: number;
};

const DEFAULT_SORT = 'match';
const SORTS = [
  { value: 'match', label: 'Hợp lịch nhất' },
  { value: 'start_time', label: 'Sắp diễn ra trước' },
  { value: 'rate_desc', label: 'Lương cao nhất' },
];

function readFilters(params: URLSearchParams): Filters {
  const page = Number(params.get('page'));
  return {
    q: params.get('q') ?? '',
    date_from: params.get('date_from') ?? '',
    date_to: params.get('date_to') ?? '',
    min_rate: params.get('min_rate') ?? '',
    skill: params.get('skill') ?? '',
    sort: SORTS.some((sort) => sort.value === params.get('sort'))
      ? (params.get('sort') as string)
      : DEFAULT_SORT,
    page: Number.isInteger(page) && page > 0 ? page : 1,
  };
}

/** Only non-default values go in the URL, so a clean page has a clean link. */
function toQuery(filters: Filters): URLSearchParams {
  const query = new URLSearchParams();
  if (filters.q.trim()) query.set('q', filters.q.trim());
  if (filters.date_from) query.set('date_from', filters.date_from);
  if (filters.date_to) query.set('date_to', filters.date_to);
  if (filters.min_rate) query.set('min_rate', filters.min_rate);
  if (filters.skill.trim()) query.set('skill', filters.skill.trim());
  if (filters.sort !== DEFAULT_SORT) query.set('sort', filters.sort);
  if (filters.page > 1) query.set('page', String(filters.page));
  return query;
}

function apiPath(filters: Filters): string {
  const query = toQuery(filters);
  query.delete('page');
  query.set('sort', filters.sort);
  query.set('limit', String(PAGE_SIZE));
  query.set('offset', String((filters.page - 1) * PAGE_SIZE));
  return '/api/shifts?' + query.toString();
}

function ShiftSearch() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const filters = readFilters(new URLSearchParams(params.toString()));
  const [messageApi, contextHolder] = message.useMessage();
  const [rows, setRows] = useState<Shift[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState('');
  const [applying, setApplying] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  // Text inputs keep their own value and push to the URL after a pause.
  const [draft, setDraft] = useState({ q: filters.q, skill: filters.skill, min_rate: filters.min_rate });
  const timer = useRef<number | undefined>(undefined);
  const key = apiPath(filters);
  const extraFilters = Number(Boolean(filters.min_rate)) + Number(Boolean(filters.skill));
  const [showMore, setShowMore] = useState(extraFilters > 0);

  const push = useCallback(
    (next: Filters) => {
      const query = toQuery(next).toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [router, pathname],
  );
  // Includes the draft, so text typed just before picking a date or a sort order is not lost.
  const update = (patch: Partial<Filters>) => {
    window.clearTimeout(timer.current);
    push({ ...filters, ...draft, page: 1, ...patch });
  };
  const updateDraft = (patch: Partial<typeof draft>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => push({ ...filters, ...next, page: 1 }), DEBOUNCE_MS);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);

  useEffect(() => {
    const controller = new AbortController();
    apiList<Shift>(key, controller.signal)
      .then((result) => {
        setRows(result.items);
        setTotal(result.total);
        setError('');
      })
      .catch((cause) => {
        if (controller.signal.aborted) return;
        setError(cause instanceof Error ? cause.message : 'Không tải được danh sách ca');
      });
    return () => controller.abort();
  }, [key, reload]);

  const refresh = () => setReload((value) => value + 1);
  const retry = () => {
    setError('');
    setRows(null);
    refresh();
  };
  const hasFilters = Boolean(
    filters.q || filters.date_from || filters.date_to || filters.min_rate || filters.skill,
  );
  const clearFilters = () => {
    window.clearTimeout(timer.current);
    setDraft({ q: '', skill: '', min_rate: '' });
    push({ q: '', date_from: '', date_to: '', min_rate: '', skill: '', sort: filters.sort, page: 1 });
  };

  const apply = async (shiftId: string) => {
    if (applying) return;
    setApplying(shiftId);
    try {
      await applicationApi.apply(shiftId);
      messageApi.success('Đã gửi đơn ứng tuyển');
    } catch (cause) {
      messageApi.error(cause instanceof Error ? cause.message : 'Không thể ứng tuyển');
    }
    refresh();
    setApplying(null);
  };

  const renderAction = (shift: Shift) => {
    const detail = '/student/shifts/' + encodeURIComponent(shift.id);
    const state = shift.application_status;
    if (state && state !== 'WITHDRAWN') {
      return (
        <Link href={detail} className="action-button secondary block-link">
          {state === 'INVITED' ? 'Xem lời mời' : 'Xem đơn của bạn'}
        </Link>
      );
    }
    if (shift.shift_conflict) {
      return (
        <Button block disabled>
          Trùng giờ ca đã nhận
        </Button>
      );
    }
    return (
      <Button
        type="primary"
        block
        loading={applying === shift.id}
        disabled={applying !== null}
        onClick={() => void apply(shift.id)}
      >
        {state === 'WITHDRAWN' ? 'Ứng tuyển lại' : 'Ứng tuyển ca này'}
      </Button>
    );
  };

  return (
    <div className="role-page student-page">
      {contextHolder}
      <div className="role-heading">
        <div>
          <span className="eyebrow">SINH VIÊN / TÌM CA LÀM</span>
          <h1>Ca làm phù hợp</h1>
          <p>Ca hợp lịch học của bạn được xếp lên đầu. Ca trùng giờ học hoặc giờ bận được đánh dấu.</p>
        </div>
      </div>
      <form className="shift-filters" role="search" onSubmit={(event) => event.preventDefault()}>
        <div className="filter-field filter-wide">
          <label htmlFor="shift-q">Tìm kiếm</label>
          <Input
            id="shift-q"
            allowClear
            placeholder="Tên ca, doanh nghiệp, địa điểm"
            value={draft.q}
            onChange={(event) => updateDraft({ q: event.target.value })}
          />
        </div>
        <div className="filter-field">
          <label htmlFor="shift-date-from">Từ ngày</label>
          <Input
            id="shift-date-from"
            type="date"
            value={filters.date_from}
            onChange={(event) => update({ date_from: event.target.value })}
          />
        </div>
        <div className="filter-field">
          <label htmlFor="shift-date-to">Đến ngày</label>
          <Input
            id="shift-date-to"
            type="date"
            min={filters.date_from || undefined}
            value={filters.date_to}
            onChange={(event) => update({ date_to: event.target.value })}
          />
        </div>
        <div className="filter-field">
          <label htmlFor="shift-sort">Sắp xếp</label>
          <Select
            id="shift-sort"
            value={filters.sort}
            options={SORTS}
            onChange={(value) => update({ sort: value })}
          />
        </div>
        <div className="filter-field filter-more">
          <Button
            icon={<FilterOutlined />}
            aria-expanded={showMore}
            aria-controls="shift-more-filters"
            onClick={() => setShowMore((open) => !open)}
          >
            {showMore ? 'Ẩn bớt bộ lọc' : 'Thêm bộ lọc'}
            {extraFilters > 0 && <b className="filter-count">{extraFilters}</b>}
          </Button>
        </div>
        <div id="shift-more-filters" className="shift-more-filters" hidden={!showMore}>
          <div className="filter-field">
            <label htmlFor="shift-min-rate">Lương tối thiểu (₫/giờ)</label>
            <Input
              id="shift-min-rate"
              type="number"
              min={0}
              step={5000}
              inputMode="numeric"
              value={draft.min_rate}
              onChange={(event) => updateDraft({ min_rate: event.target.value })}
            />
          </div>
          <div className="filter-field">
            <label htmlFor="shift-skill">Kỹ năng</label>
            <Input
              id="shift-skill"
              allowClear
              placeholder="Ví dụ: Phục vụ"
              value={draft.skill}
              onChange={(event) => updateDraft({ skill: event.target.value })}
            />
          </div>
        </div>
        {hasFilters && (
          <div className="filter-field filter-clear">
            <Button onClick={clearFilters}>Xoá bộ lọc</Button>
          </div>
        )}
      </form>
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
      ) : rows.length ? (
        <>
          <p className="result-count" aria-live="polite">
            {total} ca phù hợp
          </p>
          <div className="role-cards">
            {rows.map((shift) => (
              <Card key={shift.id} className="job-card student-job-card">
                <div className="job-card-top">
                  {shift.application_status ? (
                    <Tag color={applicationStatus(shift.application_status).color}>
                      {applicationStatus(shift.application_status).label}
                    </Tag>
                  ) : (
                    <FitBadge fit={shift} withReasons={false} />
                  )}
                </div>
                <h3>
                  <Link className="job-title-link" href={'/student/shifts/' + encodeURIComponent(shift.id)}>
                    {shift.title}
                  </Link>
                </h3>
                {shift.employer_id ? (
                  <Link
                    className="job-company"
                    aria-label={'Xem hồ sơ doanh nghiệp ' + (shift.company_name ?? '')}
                    href={'/profiles/employer/' + encodeURIComponent(shift.employer_id)}
                  >
                    {shift.company_name || 'Xem hồ sơ doanh nghiệp'}
                  </Link>
                ) : (
                  <span className="job-company">{shift.company_name}</span>
                )}
                <div className="job-facts">
                  <span>
                    <CalendarOutlined /> {formatShiftRange(shift.start_time, shift.end_time)}
                  </span>
                  <strong>
                    <DollarOutlined /> {Number(shift.hourly_rate || 0).toLocaleString('vi-VN')} ₫/giờ
                  </strong>
                  <span className="job-place">
                    <EnvironmentOutlined /> {shift.location}{' '}
                    <a
                      href={directionsUrl(shift.location, shift.latitude, shift.longitude)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Chỉ đường ↗︎
                    </a>
                  </span>
                </div>
                {!shift.application_status && <FitBadge fit={shift} withBadge={false} />}
                <div className="job-tags">
                  {shift.required_skills.map((skill) => (
                    <Tag key={skill}>{skill}</Tag>
                  ))}
                </div>
                <div className="job-card-actions">
                  <Link href={'/student/shifts/' + encodeURIComponent(shift.id)} className="job-detail-link">
                    Xem chi tiết ca
                  </Link>
                  {renderAction(shift)}
                </div>
              </Card>
            ))}
          </div>
          {total > PAGE_SIZE && (
            <Pagination
              className="shift-pagination"
              current={filters.page}
              pageSize={PAGE_SIZE}
              total={total}
              showSizeChanger={false}
              onChange={(page) => push({ ...filters, page })}
            />
          )}
        </>
      ) : (
        <Empty description={hasFilters ? 'Không có ca nào khớp bộ lọc' : 'Chưa có ca đang tuyển'}>
          {hasFilters && <Button onClick={clearFilters}>Xoá bộ lọc</Button>}
        </Empty>
      )}
    </div>
  );
}

export default function StudentShifts() {
  return (
    <AppShell>
      <Suspense fallback={<Skeleton active />}>
        <ShiftSearch />
      </Suspense>
    </AppShell>
  );
}
