'use client';

import { useRef, useState, type ReactNode } from 'react';
import { Button, Checkbox, Modal } from 'antd';
import type { BulkResponse } from '@/lib/bulk-hiring';
import BulkResult, { type BulkOutcome } from './BulkResult';
import type { BulkSelection } from './useBulkSelection';

/** `stale` means the action went through but the list could not be reloaded. */
export type BulkRun = { response: BulkResponse; stale: boolean };

export type BulkOperation = {
  /** Used in the button, the confirm step and the result: "Nhận", "Từ chối", "Mời". */
  verb: string;
  /** What is counted: "người", "đơn". */
  unit: string;
  danger?: boolean;
  /** Explains in the confirm step what happens to the `count` selected items. */
  consequence: (count: number) => ReactNode;
  run: (ids: string[]) => Promise<BulkRun>;
};

type Props = {
  /** Names the action bar for screen readers. */
  label: string;
  selection: BulkSelection;
  selectAllLabel: string;
  operations: BulkOperation[];
  busy: boolean;
  nameOf: (id: string) => string;
  /** Extra information in the bar, such as a seat warning. */
  notice?: ReactNode;
};

type Request = { operation: BulkOperation; ids: string[]; names: Map<string, string> };

function describe({ operation, names }: Request, { response, stale }: BulkRun): BulkOutcome {
  const verb = operation.verb.toLowerCase();
  const failures = response.results
    .filter((item) => !item.ok)
    .map((item) => ({
      id: item.id,
      name: names.get(item.id) ?? 'Sinh viên',
      error: item.error ?? 'Không rõ lý do',
    }));
  return {
    success: response.succeeded ? `Đã ${verb} ${response.succeeded} ${operation.unit}.` : '',
    problem: failures.length ? `${failures.length} ${operation.unit} không ${verb} được:` : '',
    failures,
    stale,
  };
}

function describeError({ operation }: Request, cause: unknown): BulkOutcome {
  const reason = cause instanceof Error ? cause.message : 'vui lòng thử lại.';
  return {
    success: '',
    problem: `Không thể ${operation.verb.toLowerCase()}: ${reason}`,
    failures: [],
    stale: false,
  };
}

/** "Select all", the action bar, its confirm step and the result, shared by both candidate lists. */
export default function BulkActions(props: Props) {
  const { label, selection, selectAllLabel, operations, busy, nameOf, notice } = props;
  const [request, setRequest] = useState<Request | null>(null);
  const [open, setOpen] = useState(false);
  const [running, setRunning] = useState(false);
  const [outcome, setOutcome] = useState<BulkOutcome | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const focusResult = useRef(false);
  const { selected, eligibleCount, limit } = selection;
  const count = selected.length;

  const ask = (operation: BulkOperation) => {
    setRequest({ operation, ids: selected, names: new Map(selected.map((id) => [id, nameOf(id)])) });
    setOpen(true);
  };

  async function confirm() {
    if (!request || running) return;
    setRunning(true);
    setOutcome(null);
    try {
      const result = await request.operation.run(request.ids);
      selection.remove(result.response.results.filter((item) => item.ok).map((item) => item.id));
      setOutcome(describe(request, result));
    } catch (cause) {
      setOutcome(describeError(request, cause));
    } finally {
      focusResult.current = true;
      setRunning(false);
      setOpen(false);
    }
  }

  return (
    <>
      <BulkResult ref={resultRef} outcome={outcome} onDismiss={() => setOutcome(null)} />
      {eligibleCount >= 2 && (
        <Checkbox
          className="bulk-check bulk-check-all"
          checked={selection.allSelected}
          indeterminate={count > 0 && !selection.allSelected}
          disabled={busy}
          onChange={selection.toggleAll}
        >
          {selectAllLabel}
        </Checkbox>
      )}
      {count > 0 && (
        <div className="bulk-bar" role="group" aria-label={label}>
          <div className="bulk-bar-text" aria-live="polite">
            <strong>Đã chọn {count}</strong>
            {count >= limit && eligibleCount > limit && (
              <span>Mỗi lần chọn được tối đa {limit}, hãy xử lý phần còn lại ở lượt sau.</span>
            )}
            {notice}
          </div>
          <div className="bulk-bar-buttons">
            {operations.map((operation) => (
              <Button
                key={operation.verb}
                className="bulk-button"
                type={operation.danger ? 'default' : 'primary'}
                danger={operation.danger}
                disabled={busy}
                onClick={() => ask(operation)}
              >
                {`${operation.verb} (${count})`}
              </Button>
            ))}
            <Button className="bulk-button" type="text" disabled={busy} onClick={selection.clear}>
              Bỏ chọn
            </Button>
          </div>
        </div>
      )}
      {request && (
        <Modal
          title={`${request.operation.verb} ${request.ids.length} ${request.operation.unit}?`}
          open={open}
          okText={`${request.operation.verb} ${request.ids.length} ${request.operation.unit}`}
          cancelText="Quay lại"
          okButtonProps={{ danger: request.operation.danger, loading: running, className: 'bulk-button' }}
          cancelButtonProps={{ disabled: running, className: 'bulk-button' }}
          closable={!running}
          mask={{ closable: !running }}
          keyboard={!running}
          onCancel={() => setOpen(false)}
          onOk={() => void confirm()}
          afterClose={() => {
            // The button that opened the dialog may be gone; continue at the result instead.
            if (focusResult.current) resultRef.current?.focus();
            focusResult.current = false;
          }}
        >
          {request.operation.consequence(request.ids.length)}
        </Modal>
      )}
    </>
  );
}
