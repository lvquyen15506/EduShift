'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Alert, Avatar, Button, Card, Empty, Skeleton, Tag } from 'antd';
import { ArrowLeftOutlined, EnvironmentOutlined, StarFilled, TeamOutlined } from '@ant-design/icons';
import AppShell from '@/components/AppShell';
import SimulatedNotice from '@/components/student/SimulatedNotice';
import { api } from '@/lib/api';
import { formatDate, formatDateTime, formatShiftRange } from '@/lib/vn-time';
type Review = { rating: number; comment?: string; created_at: string; shift_title?: string };
type Profile = {
  id: string;
  name: string;
  university?: string;
  major?: string;
  skills?: string[];
  rating?: number | null;
  following?: boolean;
  address?: string;
  phone?: string;
  verified?: boolean;
  is_simulated?: boolean;
  open_shifts?: {
    id: string;
    title: string;
    location: string;
    start_time: string;
    end_time: string;
    hourly_rate: number | null;
  }[];
  history: {
    id: string;
    shift_id?: string;
    title: string;
    company_name?: string;
    location?: string;
    status: string;
    start_time: string;
  }[];
  reviews: Review[];
};
const statusLabel: Record<string, string> = {
  PENDING: 'Đang chờ',
  INVITED: 'Được mời',
  ACCEPTED: 'Đã nhận',
  COMPLETED: 'Hoàn thành',
  REJECTED: 'Từ chối',
  DECLINED: 'Đã từ chối',
  OPEN: 'Đang tuyển',
  FULL: 'Đủ người',
  CLOSED: 'Đã đóng',
};
export default function PublicProfile({ params }: { params: Promise<{ role: string; id: string }> }) {
  const [route, setRoute] = useState<{ role: string; id: string } | null>(null);
  const [data, setData] = useState<Profile | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    params.then(setRoute).catch(() => setError('Không thể đọc hồ sơ'));
  }, [params]);
  useEffect(() => {
    if (!route || !['student', 'employer'].includes(route.role)) return;
    api<Profile>(
      '/api/' +
        (route.role === 'student' ? 'students' : 'employers') +
        '/' +
        encodeURIComponent(route.id) +
        '/profile',
    )
      .then(setData)
      .catch((cause) => setError(cause.message));
  }, [route]);
  const [followBusy, setFollowBusy] = useState(false);
  const toggleFollow = async () => {
    if (!route || !data || route.role !== 'employer' || followBusy) return;
    setFollowBusy(true);
    setError('');
    try {
      const result = await api<{ following: boolean }>(
        '/api/employers/' + encodeURIComponent(route.id) + '/follow',
        { method: data.following ? 'DELETE' : 'PUT' },
      );
      setData((current) => (current ? { ...current, following: result.following } : current));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể cập nhật theo dõi');
    } finally {
      setFollowBusy(false);
    }
  };
  const isStudent = route?.role === 'student';
  const invalidRole = Boolean(route && !['student', 'employer'].includes(route.role));
  // An employer's open shifts already have their own card above; history lists the rest.
  const openIds = new Set((data?.open_shifts ?? []).map((item) => item.id));
  const history = (data?.history ?? []).filter((item) => isStudent || !openIds.has(item.id));
  return (
    <AppShell>
      <div className="role-page profile-public-page">
        <Link href={isStudent ? '/candidates' : '/student/shifts'} className="pricing-back">
          <ArrowLeftOutlined /> Quay lại
        </Link>
        {error && <Alert type="error" title={error} />}
        {invalidRole ? (
          <Empty description="Hồ sơ không tồn tại" />
        ) : !route || (!data && !error) ? (
          <Skeleton active />
        ) : (
          data && (
            <>
              <div className="role-heading">
                <div>
                  <span className="eyebrow">HỒ SƠ {isStudent ? 'ỨNG VIÊN' : 'DOANH NGHIỆP'}</span>
                  <h1>{data.name}</h1>
                  <p>
                    {isStudent
                      ? 'Thông tin, lịch sử nhận ca và đánh giá từ các doanh nghiệp.'
                      : 'Thông tin doanh nghiệp, lịch sử ca và đánh giá từ sinh viên.'}
                  </p>
                </div>
              </div>
              {data.is_simulated && <SimulatedNotice />}
              <div className="profile-grid">
                <Card className="profile-avatar-card">
                  <div className="profile-avatar-banner" aria-hidden="true">
                    {isStudent ? <TeamOutlined /> : <EnvironmentOutlined />}
                  </div>
                  <Avatar size={112} className="profile-avatar">
                    {data.name.replace('[Mô phỏng] ', '').slice(0, 1).toUpperCase()}
                  </Avatar>
                  <h2>{data.name}</h2>
                  <p className="profile-role">
                    {isStudent
                      ? [data.university, data.major].filter(Boolean).join(' · ') || 'Sinh viên EduShift'
                      : data.is_simulated
                        ? 'Doanh nghiệp mô phỏng'
                        : data.verified
                          ? 'Doanh nghiệp đã xác minh'
                          : 'Doanh nghiệp EduShift'}
                  </p>
                  <div className="profile-rating">
                    <StarFilled />{' '}
                    {data.rating == null
                      ? 'Chưa có đánh giá'
                      : Number(data.rating).toFixed(1) + ' / 5 · ' + data.reviews.length + ' đánh giá'}
                  </div>
                  {!isStudent && (
                    <Button
                      type={data.following ? 'default' : 'primary'}
                      loading={followBusy}
                      onClick={() => void toggleFollow()}
                    >
                      {data.following ? 'Đang theo dõi · Bỏ theo dõi' : 'Theo dõi doanh nghiệp'}
                    </Button>
                  )}
                  {data.address && <small>{data.address}</small>}
                </Card>
                <div className="profile-public-main">
                  <Card>
                    <h2>{isStudent ? 'Kỹ năng & thông tin' : 'Thông tin doanh nghiệp'}</h2>
                    {isStudent ? (
                      <>
                        <div className="job-tags">
                          {data.skills?.length ? (
                            data.skills.map((skill) => <Tag key={skill}>{skill}</Tag>)
                          ) : (
                            <span>Chưa cập nhật kỹ năng</span>
                          )}
                        </div>
                      </>
                    ) : (
                      <dl className="profile-facts">
                        <div>
                          <dt>Số điện thoại</dt>
                          <dd>
                            {data.phone ? <a href={'tel:' + data.phone}>{data.phone}</a> : 'Chưa công khai'}
                          </dd>
                        </div>
                        {data.address && (
                          <div>
                            <dt>Địa chỉ</dt>
                            <dd>{data.address}</dd>
                          </div>
                        )}
                      </dl>
                    )}
                  </Card>
                  {!isStudent && (
                    <Card>
                      <h2>Ca đang tuyển</h2>
                      {data.open_shifts?.length ? (
                        <div className="profile-history">
                          {data.open_shifts.map((item) => (
                            <div className="profile-history-row" key={item.id}>
                              <div>
                                <Link href={'/student/shifts/' + encodeURIComponent(item.id)}>
                                  <b>{item.title}</b>
                                </Link>
                                <small>
                                  {item.location} · {formatShiftRange(item.start_time, item.end_time)} ·{' '}
                                  {Number(item.hourly_rate || 0).toLocaleString('vi-VN')} ₫/giờ
                                </small>
                              </div>
                              <Tag color="green">Đang tuyển</Tag>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <Empty description="Hiện chưa có ca đang tuyển" />
                      )}
                    </Card>
                  )}
                  <Card>
                    <h2>{isStudent ? 'Lịch sử nhận ca' : 'Ca đã đăng trước đây'}</h2>
                    {history.length ? (
                      <div className="profile-history">
                        {history.map((item) => (
                          <div className="profile-history-row" key={item.id}>
                            <div>
                              {!isStudent && item.status === 'OPEN' ? (
                                <Link href={'/student/shifts/' + encodeURIComponent(item.id)}>
                                  <b>{item.title}</b>
                                </Link>
                              ) : (
                                <b>{item.title}</b>
                              )}
                              <small>
                                {item.company_name || item.location || ''} · {formatDateTime(item.start_time)}
                              </small>
                            </div>
                            <Tag
                              color={
                                item.status === 'COMPLETED'
                                  ? 'green'
                                  : item.status === 'ACCEPTED' || item.status === 'OPEN'
                                    ? 'blue'
                                    : 'default'
                              }
                            >
                              {statusLabel[item.status] || item.status}
                            </Tag>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <Empty description="Chưa có lịch sử" />
                    )}
                  </Card>
                  <Card>
                    <h2>Đánh giá</h2>
                    {data.reviews.length ? (
                      <div className="profile-reviews">
                        {data.reviews.map((review, index) => (
                          <div className="profile-review" key={review.created_at + index}>
                            <b>
                              <StarFilled /> {review.rating}/5
                            </b>
                            {review.shift_title && <small> · {review.shift_title}</small>}
                            <p>{review.comment || 'Không có nhận xét.'}</p>
                            <small>{formatDate(review.created_at)}</small>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <Empty description="Chưa có đánh giá" />
                    )}
                  </Card>
                </div>
              </div>
            </>
          )
        )}
      </div>
    </AppShell>
  );
}
