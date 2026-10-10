'use client';

import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api } from './api';
import { isFinalStatus } from './format';

/** Polling de job a cada 2 s ate status final. */
export function useJob(jobId: string | null | undefined) {
  return useQuery({
    queryKey: ['job', jobId],
    queryFn: () => api.getJob(jobId!),
    enabled: !!jobId,
    refetchInterval: (q) => (q.state.data && isFinalStatus(q.state.data.status) ? false : 2000),
  });
}

export function useProfiles() {
  return useQuery({ queryKey: ['profiles'], queryFn: api.profiles, staleTime: Infinity, retry: 1 });
}

export function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** Valor em localStorage (tolerante a modo privado). */
export function useLocalStorage(key: string, initial = ''): [string, (v: string) => void] {
  const [v, setV] = useState(initial);
  useEffect(() => {
    try {
      const s = localStorage.getItem(key);
      if (s !== null) setV(s);
    } catch {
      /* sem storage */
    }
  }, [key]);
  const set = (nv: string) => {
    setV(nv);
    try {
      localStorage.setItem(key, nv);
    } catch {
      /* sem storage */
    }
  };
  return [v, set];
}
