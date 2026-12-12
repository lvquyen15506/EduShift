import { describeFit, type ShiftFit } from '@/lib/shift-fit';

/** "86% phù hợp" with its first reasons, or "Trùng lịch học". Nothing when the server sent no fit. */
export default function FitBadge({
  fit,
  withReasons = true,
  withBadge = true,
}: {
  fit: ShiftFit;
  withReasons?: boolean;
  /** Off when the badge is already shown at the top of the card. */
  withBadge?: boolean;
}) {
  const described = describeFit(fit);
  if (!described || (!withBadge && !described.reasons.length)) return null;
  return (
    <div className="fit-summary">
      {withBadge && <span className={'fit-badge fit-' + described.tone}>{described.label}</span>}
      {withReasons && described.reasons.length > 0 && (
        <ul className="fit-reasons">
          {described.reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
