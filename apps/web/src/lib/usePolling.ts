"use client";
import { useEffect, useRef } from "react";

/**
 * Calls `fn` now and then every `intervalMs` while `enabled`, pausing while the tab is hidden.
 * TODO(frontend): swap for server-sent events once the API exposes a stream.
 */
export function usePolling(fn: () => unknown, intervalMs: number, enabled = true) {
  const fnRef = useRef(fn);
  fnRef.current = fn;

  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const start = () => {
      stop();
      timer = setInterval(() => void fnRef.current(), intervalMs);
    };
    const stop = () => timer && clearInterval(timer);
    const onVisibility = () => {
      if (document.hidden) stop();
      else {
        void fnRef.current();
        start();
      }
    };
    void fnRef.current();
    if (!document.hidden) start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [intervalMs, enabled]);
}
