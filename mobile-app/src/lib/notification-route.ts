import type { Href } from 'expo-router';

type NotificationTarget = { href: Href; label: string };

/** New shifts posted together come as one notification that points at no single shift. */
const NEW_SHIFT_KINDS = ['MATCH', 'FOLLOWED_EMPLOYER'];
const SHIFT_LIST: Href = '/(tabs)/jobs';

const shiftHref = (id: string): Href => ({ pathname: '/jobs/[id]', params: { id } });

/** Where a notification in the list leads, or null when there is nothing to open. */
export function notificationTarget(item: {
  shift_id: string | null;
  kind: string;
}): NotificationTarget | null {
  if (item.shift_id) return { href: shiftHref(item.shift_id), label: 'Xem ca làm' };
  if (NEW_SHIFT_KINDS.includes(item.kind)) return { href: SHIFT_LIST, label: 'Xem các ca đang tuyển' };
  return null;
}

/**
 * Where a tapped push leads. The payload only carries `shift_id`; the server sends it as null when
 * the notification is about several new shifts, so that opens the shift list.
 */
export function pushHref(data: Record<string, unknown> | undefined | null): Href | null {
  const value = data?.shift_id;
  if (typeof value === 'string' && value.trim()) return shiftHref(value.trim());
  return value === null ? SHIFT_LIST : null;
}
