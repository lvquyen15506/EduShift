'use client';

import type { Ref } from 'react';
import { Button } from 'antd';

export type BulkOutcome = {
  /** Sentence about what worked; empty when nothing did. */
  success: string;
  /** Sentence introducing `failures`, or the error of the whole request. */
  problem: string;
  failures: { id: string; name: string; error: string }[];
  /** The action went through but the list could not be refreshed. */
  stale: boolean;
};

type Props = { outcome: BulkOutcome | null; onDismiss: () => void; ref?: Ref<HTMLDivElement> };

/** Result of a bulk action. The live region stays mounted so screen readers announce new content. */
export default function BulkResult({ outcome, onDismiss, ref }: Props) {
  return (
    <div ref={ref} className="bulk-result-region" role="status" aria-live="polite" tabIndex={-1}>
      {outcome && (
        <div className={'bulk-result' + (outcome.problem ? ' has-problem' : '')}>
          <div className="bulk-result-text">
            <p>
              {outcome.success && <strong>{outcome.success}</strong>} {outcome.problem}
            </p>
            {outcome.failures.length > 0 && (
              <ul>
                {outcome.failures.map((item) => (
                  <li key={item.id}>
                    <b>{item.name}</b>: {item.error}
                  </li>
                ))}
              </ul>
            )}
            {outcome.stale && <p>Chưa tải lại được danh sách, hãy tải lại trang để xem trạng thái mới.</p>}
          </div>
          <Button className="bulk-button" type="text" aria-label="Đóng kết quả" onClick={onDismiss}>
            Đóng
          </Button>
        </div>
      )}
    </div>
  );
}
