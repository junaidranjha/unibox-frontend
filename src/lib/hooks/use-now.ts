'use client';

import { useEffect, useState } from 'react';

/** The current time, updated twice a minute. For labels such as "waiting 12 min". */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
