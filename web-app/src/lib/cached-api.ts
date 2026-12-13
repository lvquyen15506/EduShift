'use client';
import { useEffect, useState } from 'react';
import { api } from './api';
import { lastAnswer } from './answer-cache';

/** GET `path`, showing the previous answer straight away and replacing it when the new one arrives. */
export function useCachedApi<T>(path: string) {
  const [data, setData] = useState<T | null>(() => lastAnswer<T>(path));
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    api<T>(path)
      .then((answer) => {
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
