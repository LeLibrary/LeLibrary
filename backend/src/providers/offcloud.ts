// Offcloud API (https://offcloud.com/api). A cloud download manager: the
// library is the account's cloud history, and playback uses the delivery URLs
// from the cloud explore endpoint. Torrents and hoster links share that list;
// only magnet entries carry a torrent hash for the reuse path.
//
// Auth is `Authorization: Bearer <API key>` (the official docs also accept
// `?key=`, but the header keeps the key out of URLs and logs). Responses are
// JSON; an auth rejection is `{ error: 'NOAUTH' }` with a 401.
const axios = require('axios');
const crypto = require('crypto');

const OC_BASE = 'https://offcloud.com/api';
const HISTORY_CACHE_MS = 30_000;
const FILES_CACHE_MS = 60_000;
const MAX_POLLS = 10;

type OcMethod = 'GET' | 'POST';
type OcOptions = { params?: Record<string, unknown>; json?: Record<string, unknown> };
type OcReply = { data?: any; error?: string; status?: number };
type OcRequest = (apiKey: string, method: OcMethod, path: string, options?: OcOptions) => Promise<OcReply>;

interface OcFile {
  id: string;
  path: string;
  name: string;
  size: number;
  url: string;
}

function ocText(value: unknown): string {
  return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, 120);
}

function isAuthError(error: unknown, status: number | undefined): boolean {
  return status === 401 || status === 403 || /noauth|no auth|unauthori[sz]ed|invalid [^.]*key|forbidden/i.test(String(error || ''));
}

function ocError(label: string, error: unknown, status: number | undefined): Error {
  if (isAuthError(error, status)) return new Error('Offcloud authentication failed');
  return new Error(`[Offcloud] ${label}: ${ocText(error) || 'request failed'}`);
}

const ocRequest: OcRequest = async (apiKey, method, path, options = {}) => {
  const { params = {}, json } = options;
  const headers: Record<string, string> = { Authorization: `Bearer ${apiKey}` };
  try {
    const config: Record<string, any> = {
      method,
      url: `${OC_BASE}${path}`,
      headers,
      params,
      timeout: 30000,
      // Read the JSON body on 4xx so NOAUTH is recognisable.
      validateStatus: (status: number) => status < 500,
    };
    if (json !== undefined) {
      headers['Content-Type'] = 'application/json';
      config.data = JSON.stringify(json);
    }
    const res = await axios(config);
    const body: any = res.data;
    if (body && typeof body === 'object' && body.error) return { error: String(body.error), status: res.status };
    return { data: body, status: res.status };
  } catch (err: any) {
    // Never echo a request URL: it can carry the key through a proxy log.
    return {
      error: String(err?.response?.data?.error || err?.code || 'network error'),
      status: err?.response?.status,
    };
  }
};

// A file id must fit the 200-char play-url segment. Archive paths can be far
// longer, so use a short stable digest of the path (the delivery URL itself is
// refreshed; the path is not).
function fileIdFor(path: string): string {
  return crypto.createHash('sha1').update(String(path), 'utf8').digest('hex').slice(0, 32);
}

function basename(path: string): string {
  return String(path || '').split(/[\\/]/).filter(Boolean).pop() || String(path || '');
}

function urlName(url: string): string {
  try {
    const parsed = new URL(url);
    return decodeURIComponent(parsed.pathname.split('/').filter(Boolean).pop() || '');
  } catch {
    return basename(String(url).split('?')[0]);
  }
}

function hashFromLink(link: unknown): string {
  const match = String(link || '').match(/(?:^|[?&])xt=urn:btih:([a-f0-9]{40})(?:&|$)/i);
  return match ? match[1].toLowerCase() : '';
}

function historyRows(data: unknown): any[] {
  if (Array.isArray(data)) return data;
  const wrapped = data as any;
  if (Array.isArray(wrapped?.history)) return wrapped.history;
  if (Array.isArray(wrapped?.items)) return wrapped.items;
  return [];
}

function historyStatus(row: any): string {
  return String(row?.status || '').toLowerCase();
}

// The cloud history is the library. A request still downloading ('created')
// and a failed one ('error') have no playable files yet; a completed item has
// a requestId whose explore endpoint lists its files.
function libraryItems(rows: any[]): any[] {
  const items = [];
  for (const row of rows) {
    if (!row || row.requestId == null || !row.fileName) continue;
    const status = historyStatus(row);
    if (status === 'created' || status === 'error' || status === 'failed') continue;
    const created = row.createdOn || row.created;
    const createdDate = created == null ? undefined
      : (typeof created === 'number' ? new Date(created < 10_000_000_000 ? created * 1000 : created).toISOString() : String(created));
    items.push({
      id: String(row.requestId),
      name: String(row.fileName),
      filename: String(row.fileName),
      size: Number(row.fileSize || row.size || 0) || 0,
      source: 'offcloud',
      download_state: 'completed',
      download_finished: true,
      created_at: createdDate,
      // A magnet entry can be reused by the Knaben playback path. Hoster
      // entries have no torrent hash and simply resolve through explore.
      hash: hashFromLink(row.originalLink || row.url) || undefined,
    });
  }
  return items;
}

const historyCache = new Map<string, { at: number; items: any[] }>();
const historyInFlight = new Map<string, Promise<any[]>>();

async function getOffcloudHistory(apiKey: string, request: OcRequest = ocRequest, fresh = false): Promise<any[]> {
  const cached = historyCache.get(apiKey);
  if (!fresh && cached && Date.now() - cached.at < HISTORY_CACHE_MS) return cached.items;
  if (!fresh && historyInFlight.has(apiKey)) return historyInFlight.get(apiKey) as Promise<any[]>;
  const pending = (async () => {
    const { data, error, status } = await request(apiKey, 'GET', '/cloud/history');
    if (error) throw ocError('library scan failed', error, status);
    const items = libraryItems(historyRows(data));
    historyCache.set(apiKey, { at: Date.now(), items });
    return items;
  })();
  if (!fresh) historyInFlight.set(apiKey, pending);
  try { return await pending; } finally { historyInFlight.delete(apiKey); }
}

async function getOffcloudDownloads(apiKey: string, request: OcRequest = ocRequest): Promise<any[]> {
  const items = await getOffcloudHistory(apiKey, request);
  console.log(`[Offcloud] Downloads: ${items.length} items`);
  return items;
}

// Detailed explore: `{ files: [{ path, size, url }] }`. Older deployments
// return a plain array of URLs; both shapes are accepted. The file id is the
// base64url of the archive path, which stays stable when a delivery URL is
// refreshed.
function normalizeExplore(data: unknown): OcFile[] {
  const list = Array.isArray(data) ? data : (Array.isArray((data as any)?.files) ? (data as any).files : []);
  const out: OcFile[] = [];
  for (const entry of list) {
    if (!entry) continue;
    const url = typeof entry === 'string' ? entry : String(entry.url || entry.downloadUrl || entry.link || '');
    if (!url) continue;
    const path = typeof entry === 'string'
      ? urlName(url)
      : String(entry.path || entry.filename || entry.name || urlName(url));
    if (!path) continue;
    out.push({
      id: fileIdFor(path),
      path,
      name: basename(path),
      size: typeof entry === 'string' ? 0 : Number(entry.size || entry.bytes || 0) || 0,
      url,
    });
  }
  return out;
}

const filesCache = new Map<string, { at: number; files: OcFile[] }>();
const filesInFlight = new Map<string, Promise<OcFile[]>>();

async function exploreOffcloud(apiKey: string, requestId: string, request: OcRequest = ocRequest, fresh = false): Promise<OcFile[]> {
  const cacheKey = `${apiKey}:${requestId}`;
  const cached = filesCache.get(cacheKey);
  if (!fresh && cached && Date.now() - cached.at < FILES_CACHE_MS) return cached.files;
  if (!fresh && filesInFlight.has(cacheKey)) return filesInFlight.get(cacheKey) as Promise<OcFile[]>;
  const pending = (async () => {
    const { data, error, status } = await request(apiKey, 'GET', `/cloud/explore/${encodeURIComponent(requestId)}`, {
      params: { format: 'detailed' },
    });
    if (error) throw ocError('file list failed', error, status);
    const files = normalizeExplore(data);
    filesCache.set(cacheKey, { at: Date.now(), files });
    return files;
  })();
  if (!fresh) filesInFlight.set(cacheKey, pending);
  try { return await pending; } finally { filesInFlight.delete(cacheKey); }
}

async function getOffcloudFiles(apiKey: string, itemId: string, request: OcRequest = ocRequest): Promise<any[]> {
  const files = await exploreOffcloud(apiKey, itemId, request);
  return files.map((file) => ({ id: file.id, name: file.name, size: file.size }));
}

async function getOffcloudStreamLink(apiKey: string, itemId: string, fileId: string, request: OcRequest = ocRequest): Promise<string | null> {
  const files = await exploreOffcloud(apiKey, itemId, request);
  const file = files.find((entry) => entry.id === String(fileId) || entry.name === String(fileId));
  return file?.url || null;
}

// Change probe: a history signature (count plus first/last request id and
// status). History is a single list, so this is a cheap standalone call.
async function offcloudProbe(apiKey: string, request: OcRequest = ocRequest): Promise<string | null> {
  const { data, error } = await request(apiKey, 'GET', '/cloud/history');
  if (error) return null;
  const rows = historyRows(data);
  const first = rows[0] ? `${rows[0].requestId}:${rows[0].status || ''}` : '-';
  const last = rows[rows.length - 1] ? `${rows[rows.length - 1].requestId}:${rows[rows.length - 1].status || ''}` : '-';
  return `${rows.length}|${first}|${last}`;
}

// Verification: /account/info answers for a valid key. The endpoint is also
// used by the public status check with no key, where NOAUTH means the API is
// reachable but the credential was not supplied.
async function verifyOffcloudKey(apiKey: string, request: OcRequest = ocRequest): Promise<{ valid: boolean; username?: string | null; error?: string; status?: number }> {
  const { data, error, status } = await request(apiKey, 'GET', '/account/info');
  if (error) {
    return {
      valid: false,
      error: isAuthError(error, status)
        ? 'Invalid or expired Offcloud API key: copy a new one from offcloud.com/#/account'
        : ocError('account check failed', error, status).message,
      status,
    };
  }
  if (!data || typeof data !== 'object') return { valid: false, error: 'Unexpected Offcloud response', status };
  return { valid: true, username: data.email || data.username || null };
}

// Knaben selected-result path: use a globally cached magnet directly when
// possible, otherwise add it to the account and poll its history entry.
async function addOffcloudUrl(apiKey: string, url: string, request: OcRequest = ocRequest): Promise<string | null> {
  const { data, error, status } = await request(apiKey, 'POST', '/cloud', { json: { url } });
  if (error) throw ocError('add failed', error, status);
  return data && (data.requestId != null || data.id != null) ? String(data.requestId ?? data.id) : null;
}

async function offcloudCachedFiles(apiKey: string, url: string, request: OcRequest = ocRequest): Promise<OcFile[]> {
  try {
    const { data, error } = await request(apiKey, 'POST', '/cache/download', { json: { url } });
    if (error) return [];
    return normalizeExplore(data);
  } catch {
    return [];
  }
}

export interface OffcloudApi {
  getOffcloudDownloads: typeof getOffcloudDownloads;
  getOffcloudFiles: typeof getOffcloudFiles;
  getOffcloudStreamLink: typeof getOffcloudStreamLink;
  offcloudProbe: typeof offcloudProbe;
  verifyOffcloudKey: typeof verifyOffcloudKey;
  addOffcloudUrl: typeof addOffcloudUrl;
  offcloudCachedFiles: typeof offcloudCachedFiles;
  getOffcloudHistory: typeof getOffcloudHistory;
  exploreOffcloud: typeof exploreOffcloud;
}

module.exports = {
  getOffcloudDownloads,
  getOffcloudFiles,
  getOffcloudStreamLink,
  offcloudProbe,
  verifyOffcloudKey,
  addOffcloudUrl,
  offcloudCachedFiles,
  getOffcloudHistory,
  exploreOffcloud,
} satisfies OffcloudApi;
