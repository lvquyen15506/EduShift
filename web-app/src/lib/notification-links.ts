type LinkableNotification = { shift_id?: string | null; kind: string };

/** Notification kinds that are about one of the student's applications. */
const STUDENT_APPLICATION_KINDS = ['APPLICATION', 'INVITATION', 'ATTENDANCE', 'SUCCESS', 'SHIFT'];

/**
 * Where a notification should take the user. Students land on the shift page (it shows the true
 * application state, the invitation panel and every action); without a shift they land on "Ca của tôi".
 */
export function notificationHref(role: string | undefined, item: LinkableNotification): string {
  if (role === 'EMPLOYER') {
    return item.shift_id ? '/candidates?shift_id=' + encodeURIComponent(item.shift_id) : '/notifications';
  }
  if (role === 'ADMIN') return '/notifications';
  if (item.shift_id) return '/student/shifts/' + encodeURIComponent(item.shift_id);
  return STUDENT_APPLICATION_KINDS.includes(item.kind) ? '/student/applications' : '/notifications';
}
