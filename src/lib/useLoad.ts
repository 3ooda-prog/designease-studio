"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// Runs an async loader on mount, again whenever `key` changes, and on reload(); state is set only once data arrives.
export function useLoad<T>(fetcher: () => Promise<T>, key = "") {
  const [data, setData] = useState<T | null>(null);
  const latest = useRef(fetcher);
  useEffect(() => { latest.current = fetcher; });
  const reload = useCallback(() => latest.current().then(setData), []);
  useEffect(() => {
    let live = true;
    latest.current().then((d) => { if (live) setData(d); });
    return () => { live = false; };
  }, [key]);
  return [data, reload, setData] as const;
}
