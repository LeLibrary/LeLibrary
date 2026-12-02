import { useEffect, useState } from 'react';
import { probeInstall, type InstallProbeResult, type InstallProbeState } from './install-probe';
import { setupCopy } from './setup-copy';

const MESSAGES: Record<InstallProbeState, string> = {
  checking: 'Checking your install…',
  ok: 'Manifest OK · {{count}} catalogues',
  'no-catalogues': 'No library rows yet: add a debrid key or Easynews login.',
  'no-keys': 'No metadata key, or the catalogue could not build.',
  unreachable: 'Manifest not reachable from here.',
};

// One-click diagnosis on both Ready surfaces. Uses only the install link
// already on the page: no key value, no push, no write.
export function InstallCheck({ manifest }: { manifest: string }) {
  const [result, setResult] = useState<InstallProbeResult | null>(null);
  const [busy, setBusy] = useState(false);

  async function check() {
    setBusy(true);
    setResult(null);
    try {
      setResult(await probeInstall(manifest));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    void probeInstall(manifest).then((out) => { if (!cancelled) setResult(out); });
    return () => { cancelled = true; };
  }, [manifest]);

  const state: InstallProbeState = busy || !result ? 'checking' : result.state;
  const message = setupCopy(MESSAGES[state], MESSAGES[state], { count: result?.catalogues ?? 0 });
  return (
    <div className="install-check">
      <button type="button" className="setup-secondary" disabled={busy || !manifest} onClick={() => void check()}>
        {setupCopy('Check my install', 'Check my install')}
      </button>
      <p role="status" className="install-check-result">{message}</p>
    </div>
  );
}
