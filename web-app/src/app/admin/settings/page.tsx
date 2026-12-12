'use client';
import { ReactNode, useEffect, useState } from 'react';
import { Alert, Button, Card, Col, Empty, Input, Row, Skeleton, Space, Tabs, Upload, message } from 'antd';
import { DeleteOutlined, InboxOutlined } from '@ant-design/icons';
import AppShell from '@/components/AppShell';
import AiStatus from '@/components/admin/AiStatus';
import { api } from '@/lib/api';
import { publishBrandSettings } from '@/components/Branding';
type Setting = { key: string; value: string; group_name: string; is_public: boolean };
const groups = {
  branding: {
    label: 'Thương hiệu',
    keys: ['brand_name', 'brand_tagline', 'brand_logo_url', 'brand_primary_color'],
  },
  seo: { label: 'SEO & chia sẻ', keys: ['seo_title', 'seo_description', 'seo_keywords', 'seo_og_image'] },
  landing: {
    label: 'Landing page',
    keys: ['landing_hero_title', 'landing_hero_description', 'landing_maintenance'],
  },
} as const;
const labels: Record<string, string> = {
  brand_name: 'Tên thương hiệu',
  brand_tagline: 'Thông điệp ngắn',
  brand_logo_url: 'Logo thương hiệu',
  brand_primary_color: 'Màu chủ đạo',
  seo_title: 'Tiêu đề SEO',
  seo_description: 'Mô tả SEO',
  seo_keywords: 'Từ khóa',
  seo_og_image: 'Ảnh chia sẻ (OG image)',
  landing_hero_title: 'Tiêu đề hero',
  landing_hero_description: 'Mô tả hero',
  landing_maintenance: 'Bảo trì landing (true/false)',
};
export default function AdminSettingsPage() {
  const [settings, setSettings] = useState<Record<string, Setting>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState<string | null>(null);
  // What the server holds, to know which fields were edited and enable the tab's single save button.
  const [stored, setStored] = useState<Record<string, string>>({});
  useEffect(() => {
    api<Setting[]>('/api/admin/settings')
      .then((rows) => {
        setSettings(Object.fromEntries(rows.map((row) => [row.key, row])));
        setStored(Object.fromEntries(rows.map((row) => [row.key, row.value])));
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);
  const update = (key: string, value: string) =>
    setSettings((current) => ({ ...current, [key]: { ...current[key], key, value } }));
  const put = async (key: string, value: string) => {
    const row = await api<Setting>('/api/admin/settings/' + encodeURIComponent(key), {
      method: 'PUT',
      body: JSON.stringify({ value }),
    });
    setSettings((current) => ({ ...current, [key]: row }));
    setStored((current) => ({ ...current, [key]: row.value }));
    if (['brand_logo_url', 'brand_name', 'brand_tagline', 'seo_title'].includes(key))
      publishBrandSettings(key === 'brand_logo_url' ? row.value : undefined);
  };
  /** The logo saves on its own as soon as it is picked or removed. */
  const save = async (key: string, value: string) => {
    setSaving(key);
    try {
      await put(key, value);
      message.success('Đã lưu cấu hình');
    } catch (e) {
      message.error(e instanceof Error ? e.message : 'Không thể lưu');
    } finally {
      setSaving(null);
    }
  };
  const edited = (keys: readonly string[]) =>
    keys.filter((key) => key !== 'brand_logo_url' && settings[key] && settings[key].value !== stored[key]);
  const saveGroup = async (group: string, keys: readonly string[]) => {
    const changed = edited(keys);
    if (!changed.length) return;
    setSaving(group);
    try {
      for (const key of changed) await put(key, settings[key].value);
      message.success(`Đã lưu ${changed.length} mục`);
    } catch (e) {
      message.error(e instanceof Error ? e.message : 'Không thể lưu');
    } finally {
      setSaving(null);
    }
  };
  const uploadLogo = (file: File) => {
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'].includes(file.type)) {
      message.error('Chỉ hỗ trợ PNG, JPG, WEBP hoặc SVG');
      return false;
    }
    if (file.size > 1024 * 1024) {
      message.error('Logo không được vượt quá 1 MB');
      return false;
    }
    const reader = new FileReader();
    reader.onload = () => {
      void save('brand_logo_url', String(reader.result || ''));
    };
    reader.onerror = () => message.error('Không thể đọc ảnh logo');
    reader.readAsDataURL(file);
    return false;
  };
  const panel = (key: string) => {
    const row = settings[key];
    if (!row) return null;
    const multiline = key.includes('description') || key === 'seo_keywords';
    const isLogo = key === 'brand_logo_url';
    const inputId = 'setting-' + key;
    return (
      <Card key={key} size="small" className="admin-settings-card">
        <Space orientation="vertical" style={{ width: '100%' }} size={8}>
          {isLogo ? (
            <span style={{ fontWeight: 600 }}>{labels[key] || key}</span>
          ) : (
            <label htmlFor={inputId} style={{ fontWeight: 600 }}>
              {labels[key] || key}
            </label>
          )}
          {isLogo ? (
            <>
              <Upload.Dragger
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                showUploadList={false}
                beforeUpload={uploadLogo}
                multiple={false}
                disabled={saving === key}
              >
                <p className="ant-upload-drag-icon">
                  <InboxOutlined />
                </p>
                <p className="ant-upload-text">Kéo logo vào đây hoặc bấm để chọn ảnh</p>
                <p className="ant-upload-hint">PNG, JPG, WEBP hoặc SVG · tối đa 1 MB · tự lưu sau khi chọn</p>
              </Upload.Dragger>
              {row.value && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  {/* Admin uploaded logo preview may be a data URL or external URL. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={row.value}
                    alt="Xem trước logo"
                    style={{
                      width: 56,
                      height: 56,
                      objectFit: 'contain',
                      border: '1px solid #f0dce3',
                      borderRadius: 10,
                      padding: 6,
                    }}
                  />
                  <Button
                    danger
                    type="text"
                    icon={<DeleteOutlined />}
                    loading={saving === key}
                    onClick={() => {
                      void save(key, '');
                    }}
                  >
                    Xóa logo
                  </Button>
                </div>
              )}
            </>
          ) : multiline ? (
            <Input.TextArea
              id={inputId}
              rows={3}
              value={row.value}
              onChange={(e) => update(key, e.target.value)}
            />
          ) : (
            <Input id={inputId} value={row.value} onChange={(e) => update(key, e.target.value)} />
          )}
        </Space>
      </Card>
    );
  };
  const items = Object.entries(groups).map(([key, group]) => ({
    key,
    label: group.label,
    children: (
      <>
        <Row gutter={[16, 16]}>
          {group.keys.map((settingKey) => (
            <Col xs={24} md={12} key={settingKey}>
              {panel(settingKey)}
            </Col>
          ))}
        </Row>
        <div className="admin-settings-save">
          <Button
            type="primary"
            disabled={!edited(group.keys).length}
            loading={saving === key}
            onClick={() => void saveGroup(key, group.keys)}
          >
            Lưu thay đổi
          </Button>
          <span>
            {edited(group.keys).length
              ? `${edited(group.keys).length} mục chưa lưu`
              : 'Không có thay đổi chưa lưu'}
          </span>
        </div>
      </>
    ),
  }));
  const tabs: { key: string; label: string; children: ReactNode }[] = [
    ...items,
    { key: 'ai', label: 'Trợ lý AI', children: <AiStatus /> },
  ];
  return (
    <AppShell>
      <div className="role-page admin-page">
        <div className="role-heading">
          <div>
            <span className="eyebrow">QUẢN TRỊ / CẤU HÌNH</span>
            <h1>Cấu hình hệ thống</h1>
            <p>Quản lý thương hiệu, nội dung landing, thông tin SEO và xem trạng thái trợ lý AI.</p>
          </div>
        </div>
        {error && <Alert type="error" title={error} />}
        {loading ? (
          <Skeleton active />
        ) : error ? null : Object.keys(settings).length ? (
          <Tabs items={tabs} />
        ) : (
          <Empty description="Chưa có cấu hình hệ thống" />
        )}
      </div>
    </AppShell>
  );
}
