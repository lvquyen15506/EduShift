type LinkableNotification = { shift_id?: string | null; kind: string };

/** Notification kinds that are about one of the student's applications. */
const STUDENT_APPLICATION_KINDS = ['APPLICATION', 'INVITATION', 'ATTENDANCE', 'SUCCESS', 'SHIFT'];

/** New shifts posted together come as one notification that points at no single shift. */
const NEW_SHIFT_KINDS = ['MATCH', 'FOLLOWED_EMPLOYER'];

/**
 * Where a notification should take the user. Students land on the shift page (it shows the true
 * application state, the invitation panel and every action). Without a shift they land on the shift list for new
 * shifts, or on "Ca của tôi" for their applications.
 */
export function notificationHref(role: string | undefined, item: LinkableNotification): string {
  if (role === 'EMPLOYER') {
    return item.shift_id ? '/candidates?shift_id=' + encodeURIComponent(item.shift_id) : '/notifications';
  }
  if (role === 'ADMIN') return '/notifications';
  if (item.shift_id) return '/student/shifts/' + encodeURIComponent(item.shift_id);
  if (NEW_SHIFT_KINDS.includes(item.kind)) return '/student/shifts';
  return STUDENT_APPLICATION_KINDS.includes(item.kind) ? '/student/applications' : '/notifications';
}
