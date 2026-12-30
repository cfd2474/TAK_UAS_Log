import { useEffect, useState } from 'react';
import { getNewerVersion } from '@/lib/api';

/** The server asks GitHub far less often; this only keeps long-open pages up to date. */
const ASK_AGAIN_MS = 60 * 60 * 1000;

/** The newest published version, or null while there is none newer than the server's. */
export function useUpdate(): string | null {
  const [version, setVersion] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    // Not worth an error message: it is tried again later.
    const ask = () => getNewerVersion().then((newer) => { if (active) setVersion(newer); }, () => {});
    void ask();
    const timer = window.setInterval(ask, ASK_AGAIN_MS);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);
  return version;
}
