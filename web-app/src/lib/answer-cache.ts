import { getStoredUser } from './auth';

// The last answer to each GET, per signed-in account, kept in memory for this tab only. A page
// starts from it when the user comes back, so switching tabs shows data at once instead of an
// empty skeleton; the page still asks again and replaces it with the fresh answer.
const MAX_ANSWERS = 60;
const answers = new Map<string, unknown>();

function cacheKey(path: string) {
  return `${getStoredUser()?.user_id ?? 'anon'} ${path}`;
}

export function rememberAnswer(path: string, data: unknown) {
  if (typeof window === 'undefined') return;
  const key = cacheKey(path);
  answers.delete(key);
  answers.set(key, data);
  if (answers.size > MAX_ANSWERS) answers.delete(answers.keys().next().value as string);
}

/** The previous answer to GET `path` for this account, or null. Use as a page's initial state. */
export function lastAnswer<T>(path: string): T | null {
  if (typeof window === 'undefined') return null;
  return (answers.get(cacheKey(path)) as T | undefined) ?? null;
}
