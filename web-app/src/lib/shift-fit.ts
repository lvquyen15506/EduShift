/** How well an open shift suits the signed-in student, as GET /api/shifts and the dashboard report it. */
export type ShiftFit = {
  match_score?: number | null;
  match_reasons?: string[] | null;
  /** False when the shift clashes with a class or busy time the student declared. */
  available?: boolean | null;
};

/** Short, student-facing wording for the server's reasons. */
function plain(reason: string): string {
  if (reason === 'Phù hợp thời gian') return 'Không trùng lịch học';
  if (reason === 'Chưa khai báo lịch quanh ngày này') return 'Chưa khai báo lịch tuần này';
  return reason;
}

/** The badge and the first reasons to show on a shift card; null when the server sent no fit. */
export function describeFit(
  fit: ShiftFit,
  count = 2,
): { label: string; tone: 'good' | 'fair' | 'clash'; reasons: string[] } | null {
  if (fit.match_score == null) return null;
  if (fit.available === false) return { label: 'Trùng lịch học', tone: 'clash', reasons: [] };
  const reasons = (fit.match_reasons ?? []).filter((reason) => reason !== 'Chưa có đánh giá').map(plain);
  return {
    label: `${Math.round(fit.match_score)}% phù hợp`,
    tone: fit.match_score >= 75 ? 'good' : 'fair',
    reasons: reasons.slice(0, count),
  };
}

export function directionsUrl(location: string, latitude?: number | null, longitude?: number | null): string {
  const hasCoordinates = Number.isFinite(latitude) && Number.isFinite(longitude);
  const query = hasCoordinates ? String(latitude) + ',' + String(longitude) : location;
  return 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(query);
}
