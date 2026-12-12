'use client';
import { useEffect, useState } from 'react';
import { Alert, Skeleton, Table, Tag } from 'antd';
import { api } from '@/lib/api';

type Provider = {
  name: string;
  model: string;
  host: string;
  ready: boolean;
  answered_24h: number;
  failed_24h: number;
  cooling_down_seconds: number;
};
type Status = { legacy_gemini_config: boolean; providers: Provider[]; written_fallback_only: boolean };

/** Read-only view of the assistant's AI providers. Keys live in the server's .env and are never shown. */
export default function AiStatus() {
  const [data, setData] = useState<Status | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api<Status>('/api/admin/ai-status')
      .then(setData)
      .catch(() => setError('Chưa tải được trạng thái trợ lý AI.'));
  }, []);
  if (error) return <Alert type="error" title={error} />;
  if (!data) return <Skeleton active />;
  return (
    <div className="admin-ai-status">
      <p>
        Trợ lý thử lần lượt từng nhà cung cấp theo thứ tự dưới đây; bên nào hết hạn mức hoặc lỗi thì chuyển
        sang bên kế tiếp, hết cả thì dùng câu trả lời soạn sẵn. Danh sách và khoá được đặt trong file{' '}
        <code>.env</code> trên máy chủ (biến <code>LLM_PROVIDERS</code> và <code>LLM_&lt;TÊN&gt;_*</code>).
      </p>
      {data.written_fallback_only && (
        <Alert
          type="warning"
          title="Chưa có nhà cung cấp AI nào sẵn sàng: trợ lý đang chỉ dùng câu trả lời soạn sẵn."
        />
      )}
      {data.legacy_gemini_config && (
        <Alert
          type="info"
          title="Đang dùng cấu hình Gemini cũ (GEMINI_API_KEY). Thêm LLM_PROVIDERS để dùng nhiều nhà cung cấp."
        />
      )}
      <Table
        rowKey="name"
        size="small"
        pagination={false}
        dataSource={data.providers}
        locale={{ emptyText: 'Chưa cấu hình nhà cung cấp nào' }}
        columns={[
          { title: 'Thứ tự', render: (_, __, index) => index + 1, width: 70 },
          { title: 'Nhà cung cấp', dataIndex: 'name' },
          { title: 'Model', dataIndex: 'model' },
          { title: 'Máy chủ', dataIndex: 'host' },
          {
            title: 'Trạng thái',
            render: (_, row) =>
              !row.ready ? (
                <Tag color="red">Thiếu khoá hoặc model</Tag>
              ) : row.cooling_down_seconds ? (
                <Tag color="gold">Tạm nghỉ {row.cooling_down_seconds}s</Tag>
              ) : (
                <Tag color="green">Sẵn sàng</Tag>
              ),
          },
          { title: 'Trả lời (24 giờ)', dataIndex: 'answered_24h' },
          { title: 'Lỗi (24 giờ)', dataIndex: 'failed_24h' },
        ]}
      />
    </div>
  );
}
