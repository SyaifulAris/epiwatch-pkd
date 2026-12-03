import { useEffect, useState } from 'react';
import { fmtHours } from '../lib/utils';

/** Live elapsed time since notification receipt (updates every minute). */
export function Elapsed({ from, stop }: { from: string | null; stop?: string | null }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (stop) return;
    const h = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(h);
  }, [stop]);
  if (!from) return <span className="muted">—</span>;
  const end = stop ? Date.parse(stop) : now;
  return <span className="tabular">{fmtHours((end - Date.parse(from)) / 3_600_000)}</span>;
}
