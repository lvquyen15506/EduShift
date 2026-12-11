/** Shift id carried by a push notification payload, or null when it does not point to a shift. */
export function shiftIdFromPush(data: Record<string, unknown> | undefined | null): string | null {
  const value = data?.shift_id;
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}
