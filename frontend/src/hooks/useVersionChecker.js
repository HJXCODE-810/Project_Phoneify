import { useEffect, useRef } from 'react';

// Poll /version.json and reload page when it changes
export default function useVersionChecker({ intervalMs = 30000, autoReload = true } = {}) {
  const current = useRef(null);

  useEffect(() => {
    let stopped = false;

    const check = async () => {
      try {
        const res = await fetch('/version.json', { cache: 'no-cache' });
        if (!res.ok) return;
        const data = await res.json();
        const ver = data.version || (data.git ? `${data.git}` : null);
        if (!ver) return;
        if (!current.current) {
          current.current = ver;
          return;
        }
        if (current.current !== ver) {
          console.log('[version-checker] detected new version', { from: current.current, to: ver });
          if (autoReload) {
            // Give a tiny delay so logs flush
            setTimeout(() => window.location.reload(), 200);
          }
        }
      } catch (e) {
        // ignore network errors
      }
    };

    // initial check immediately
    check();
    const id = setInterval(() => { if (!stopped) check(); }, intervalMs);
    return () => { stopped = true; clearInterval(id); };
  }, [intervalMs, autoReload]);
}
