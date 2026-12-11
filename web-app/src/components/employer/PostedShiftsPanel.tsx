'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';

type Props = { count: number; matchedStudents: number; onPostAnother: () => void };

export default function PostedShiftsPanel({ count, matchedStudents, onPostAnother }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  // The form this replaces was scrolled to its end: bring the result into view and announce it.
  useEffect(() => heading.current?.focus(), []);
  return (
    <section className="panel form-panel posted-shifts" aria-labelledby="posted-shifts-title">
      <h2 id="posted-shifts-title" ref={heading} tabIndex={-1}>
        {`Đã đăng ${count} ca`}
      </h2>
      <p>
        {matchedStudents
          ? `Có ${matchedStudents} sinh viên phù hợp với các ca này.`
          : 'Chưa có sinh viên nào phù hợp lúc này. Sinh viên vẫn có thể tìm thấy ca và ứng tuyển.'}
      </p>
      <div className="posted-shifts-actions">
        <Link href="/shifts" className="action-button primary">
          Xem danh sách ca
        </Link>
        <button type="button" className="action-button secondary" onClick={onPostAnother}>
          Đăng ca khác
        </button>
      </div>
    </section>
  );
}
