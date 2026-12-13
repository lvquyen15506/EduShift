'use client';
import { useEffect, useState } from 'react';
import { api } from './api';
import { getStoredUser } from './auth';

// Last answer per signed-in account and path, kept for this tab only. Going back to a page shows it
// at once while a fresh copy loads, instead of an empty skeleton every time.
const lastAnswer = new Map<string, unknown>();

function cacheKey(path: string) {
  return `${getStoredUser()?.user_id ?? 'anon'} ${path}`;
}

/** GET `path`, showing the previous answer straight away and replacing it when the new one arrives. */
export function useCachedApi<T>(path: string) {
  const [data, setData] = useState<T | null>(() => (lastAnswer.get(cacheKey(path)) as T) ?? null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    const key = cacheKey(path);
    api<T>(path)
      .then((answer) => {
        lastAnswer.set(key, answer);
        if (live) {
          setData(answer);
          setError('');
        }
      })
      .catch((e: Error) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [path]);
  return { data, error };
}
