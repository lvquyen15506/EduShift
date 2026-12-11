import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { apiWithHeaders, errorMessage } from './api';
import { useSession } from './session';
import type { Shift } from './types';

export const PAGE_SIZE = 20;

export type ShiftSort = 'start_time' | 'rate_desc';
export type ShiftFilters = {
  q: string;
  dateFrom: string;
  dateTo: string;
  minRate: string;
  skill: string;
  sort: ShiftSort;
};

export const EMPTY_FILTERS: ShiftFilters = {
  q: '',
  dateFrom: '',
  dateTo: '',
  minRate: '',
  skill: '',
  sort: 'start_time',
};

export function buildShiftQuery(filters: ShiftFilters, offset: number): string {
  const params = new URLSearchParams();
  const text = { q: filters.q, date_from: filters.dateFrom, date_to: filters.dateTo, skill: filters.skill };
  for (const [key, value] of Object.entries(text)) {
    if (value.trim()) params.set(key, value.trim());
  }
  const minRate = Number(filters.minRate);
  if (filters.minRate.trim() && Number.isFinite(minRate) && minRate >= 0) {
    params.set('min_rate', String(minRate));
  }
  params.set('sort', filters.sort);
  params.set('limit', String(PAGE_SIZE));
  params.set('offset', String(offset));
  return '/api/shifts?' + params.toString();
}

type Page = { rows: Shift[]; total: number | null };

function readTotal(headers: Headers): number | null {
  const raw = headers.get('X-Total-Count');
  const value = raw === null ? NaN : Number(raw);
  return Number.isFinite(value) ? value : null;
}

/** Paged list of open shifts: first page when filters change, next pages on demand. */
export function useOpenShifts(filters: ShiftFilters) {
  const { session } = useSession();
  const token = session?.access_token;
  const [items, setItems] = useState<Shift[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [moreError, setMoreError] = useState('');
  const requestRef = useRef(0);
  const busyMoreRef = useRef(false);
  const doneRef = useRef(false);
  const countRef = useRef(0);
  const loadedKeyRef = useRef('');
  const key = buildShiftQuery(filters, 0) + (token ?? '');

  const fetchPage = useCallback(
    async (offset: number): Promise<Page> => {
      const result = await apiWithHeaders<Shift[]>(buildShiftQuery(filters, offset), { token });
      return { rows: result.data, total: readTotal(result.headers) };
    },
    [filters, token],
  );

  const isDone = (rows: Shift[], page: Page, count: number) =>
    rows.length < PAGE_SIZE || (page.total !== null && count >= page.total);

  const reload = useCallback(async () => {
    if (!token) return;
    const request = ++requestRef.current;
    loadedKeyRef.current = key;
    busyMoreRef.current = false;
    setLoading(true);
    setLoadingMore(false);
    try {
      const page = await fetchPage(0);
      if (request !== requestRef.current) return;
      setItems(page.rows);
      setTotal(page.total);
      countRef.current = page.rows.length;
      doneRef.current = isDone(page.rows, page, page.rows.length);
      setError('');
      setMoreError('');
    } catch (cause) {
      if (request === requestRef.current) setError(errorMessage(cause));
    } finally {
      if (request === requestRef.current) setLoading(false);
    }
  }, [fetchPage, key, token]);

  const loadMore = useCallback(
    async (retry = false) => {
      if (!token || busyMoreRef.current || doneRef.current || loading || error) return;
      if (moreError && !retry) return;
      const request = requestRef.current;
      busyMoreRef.current = true;
      setLoadingMore(true);
      setMoreError('');
      try {
        const page = await fetchPage(countRef.current);
        if (request !== requestRef.current) return;
        const seen = new Set(items.map((item) => item.id));
        const next = [...items, ...page.rows.filter((row) => !seen.has(row.id))];
        countRef.current = next.length;
        setItems(next);
        if (page.total !== null) setTotal(page.total);
        doneRef.current = isDone(page.rows, page, next.length);
      } catch (cause) {
        if (request === requestRef.current) setMoreError(errorMessage(cause));
      } finally {
        if (request === requestRef.current) {
          busyMoreRef.current = false;
          setLoadingMore(false);
        }
      }
    },
    [error, fetchPage, items, loading, moreError, token],
  );

  // Load on first focus and whenever the filters change; coming back from a detail keeps the list.
  useFocusEffect(
    useCallback(() => {
      if (loadedKeyRef.current !== key) void reload();
    }, [key, reload]),
  );

  return { items, total, loading, loadingMore, error, moreError, reload, loadMore };
}
