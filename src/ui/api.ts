"use client";
/**
 * Small client helpers for the app's own API: JSON fetch with readable
 * errors, and a polling hook.
 */
import { useCallback, useEffect, useRef, useState } from "react";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: init?.body && !(init.body instanceof FormData) ? { "content-type": "application/json", ...init?.headers } : init?.headers,
    cache: "no-store",
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = body?.issues?.length ? body.issues.join("; ") : (body?.error ?? `Request failed (${res.status})`);
    throw new ApiError(res.status, msg);
  }
  return body as T;
}

/**
 * Fetches `path`, then again every `intervalMs` while `active(data)` is true
 * (or always when no `active` is given). Returns data, error and a manual refresh.
 */
export function usePoll<T>(path: string | null, intervalMs: number, active?: (data: T) => boolean) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const activeRef = useRef(active);
  useEffect(() => {
    activeRef.current = active;
  });

  const load = useCallback(async () => {
    if (!path) return null;
    try {
      const d = await api<T>(path);
      setData(d);
      setError(null);
      return d;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return null;
    }
  }, [path]);

  useEffect(() => {
    if (!path) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      const d = await load();
      if (stopped) return;
      if (!activeRef.current || (d && activeRef.current(d)) || !d) timer = setTimeout(tick, intervalMs);
    };
    tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [path, intervalMs, load]);

  return { data, error, refresh: load };
}
