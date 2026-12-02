// "Check my install": two cheap reads with the install link the page already
// has. No key value is sent or returned; a failed probe is a diagnosis, never
// an edit or a push. The backend counterpart (Task 13) is setup-scoped.
export type InstallProbeState = 'checking' | 'ok' | 'no-catalogues' | 'no-keys' | 'unreachable';

export interface InstallProbeResult {
  state: Exclude<InstallProbeState, 'checking'>;
  catalogues: number;
}

const TIMEOUT_MS = 6000;

export async function probeInstall(
  manifestUrl: string,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = TIMEOUT_MS,
): Promise<InstallProbeResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const manifestResponse = await fetchImpl(manifestUrl, { signal: controller.signal, headers: { Accept: 'application/json' } });
    if (!manifestResponse.ok) return { state: 'unreachable', catalogues: 0 };
    const manifest: any = await manifestResponse.json();
    const catalogs = Array.isArray(manifest?.catalogs) ? manifest.catalogs : [];
    if (catalogs.length === 0) return { state: 'no-catalogues', catalogues: 0 };
    const first = catalogs.find((entry: any) => entry && entry.type && entry.id && !Array.isArray(entry.extraRequired));
    if (!first) return { state: 'no-catalogues', catalogues: catalogs.length };
    const base = manifestUrl.replace(/\/manifest\.json$/, '');
    const catalogUrl = `${base}/catalog/${encodeURIComponent(String(first.type))}/${encodeURIComponent(String(first.id))}.json`;
    const catalogResponse = await fetchImpl(catalogUrl, { signal: controller.signal, headers: { Accept: 'application/json' } });
    if (!catalogResponse.ok) return { state: 'no-keys', catalogues: catalogs.length };
    const body: any = await catalogResponse.json();
    if (body?.error && !(Array.isArray(body?.metas) && body.metas.length > 0)) return { state: 'no-keys', catalogues: catalogs.length };
    return { state: 'ok', catalogues: catalogs.length };
  } catch {
    return { state: 'unreachable', catalogues: 0 };
  } finally {
    clearTimeout(timer);
  }
}
