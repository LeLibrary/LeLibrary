// Debrid-Link API v2 (https://debrid-link.com/api/v2). It is a debrid
// service with two halves: torrents in a seedbox (`/seedbox/*`) and unlocked
// hoster links in the Downloader (`/downloader/*`). Both belong in the
// library: a Downloader link is the equivalent of a TorBox web download.
// There is no Usenet/NZB side.
//
// Auth is `Authorization: Bearer <private API key or OAuth access token>`.
// Responses are `{ success: true, value, pagination? }`; an error is
// `{ success: false, error: 'code' }` with a 4xx/5xx status. Error text never
// includes the key, a download URL or a file name.
const axios = require('axios');

const DL_BASE = 'https://debrid-link.com/api/v2';
// Seedbox status codes: 0 paused, 1 queued, 2 verifying, 4 downloading,
// 8 seeding, 100 finished. A torrent is usable once every file is complete.
const READY_STATUS = new Set([8, 100]);
const MAX_PAGES = 500;

type DlMethod = 'GET' | 'POST' | 'DELETE';
type DlOptions = { params?: Record<string, unknown>; form?: Record<string, unknown> };
type DlReply = { data?: any; pagination?: any; error?: string; status?: number };
type DlRequest = (apiKey: string, method: DlMethod, path: string, options?: DlOptions) => Promise<DlReply>;

interface DlTorrent {
  id?: unknown;
  name?: unknown;
  created?: unknown;
  hashString?: unknown;
  status?: unknown;
  totalSize?: unknown;
  downloadPercent?: unknown;
  files?: unknown;
}

interface DlFile {
  id?: unknown;
  name?: unknown;
  size?: unknown;
  downloadUrl?: unknown;
  downloadPercent?: unknown;
}

// A Downloader entry: one unlocked hoster link. `downloadUrl` expires; the
// original `url` is what re-adds it. `isProcessing` means Debrid-Link is still
// working on the file, so it cannot play yet.
interface DlLink {
  id?: unknown;
  name?: unknown;
  url?: unknown;
  downloadUrl?: unknown;
  created?: unknown;
  size?: unknown;
  expired?: unknown;
  isProcessing?: unknown;
  host?: unknown;
}

function dlText(value: unknown): string {
  return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, 120);
}

// A rejected key is reported in the provider's own wording (`badToken`,
// `invalidToken`, a 401). Only that becomes auth wording, so the provider
// guard parks the key; anything else stays an ordinary failure.
function isAuthError(error: unknown, status: number | undefined): boolean {
  return status === 401 || status === 403 || /bad_?token|invalid|unauthori[sz]ed|forbidden|expired/i.test(String(error || ''));
}

function dlError(label: string, error: unknown, status: number | undefined): Error {
  if (isAuthError(error, status)) return new Error('Debrid-Link authentication failed');
  return new Error(`[DebridLink] ${label}: ${dlText(error) || 'request failed'}`);
}

const dlRequest: DlRequest = async (apiKey, method, path, options = {}) => {
  const { params = {}, form = {} } = options;
  const headers: Record<string, string> = { Authorization: `Bearer ${apiKey}` };
  try {
    const config: Record<string, any> = {
      method,
      url: `${DL_BASE}${path}`,
      headers,
      timeout: 30000,
      // Read the JSON error body on 4xx so a rejected key is recognisable.
      validateStatus: (status: number) => status < 500,
    };
    if (method === 'GET') config.params = params;
    else {
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
      config.params = params;
      config.data = new URLSearchParams(form as Record<string, string>).toString();
    }
    const res = await axios(config);
    const body: any = res.data || {};
    if (body.success === false || body.error) return { error: String(body.error || 'request failed'), status: res.status };
    return { data: body.value, pagination: body.pagination || null, status: res.status };
  } catch (err: any) {
    // Never echo a request URL: it can carry the API key in some setups.
    return {
      error: String(err?.response?.data?.error || err?.code || 'network error'),
      status: err?.response?.status,
    };
  }
};

// Only complete torrents belong in the library; a torrent still downloading
// would show files that cannot play yet.
function completeTorrent(torrent: DlTorrent): boolean {
  if (!torrent || !torrent.id) return false;
  if (Number(torrent.downloadPercent) !== 100) return false;
  return READY_STATUS.has(Number(torrent.status));
}

// Downloader entries share the `source: 'debridlink'` tag with torrents, so
// the item id marks which endpoint owns it. The raw provider id stays intact
// after the prefix, so files and playback can ask for exactly that entry.
const WEB_PREFIX = 'web:';
function webItemId(id: unknown): string {
  return `${WEB_PREFIX}${String(id || '')}`;
}
function webLinkId(itemId: unknown): string | null {
  const raw = String(itemId || '');
  if (!raw.startsWith(WEB_PREFIX)) return null;
  const id = raw.slice(WEB_PREFIX.length);
  return id || null;
}

function createdIso(value: unknown): string | undefined {
  const seconds = Number(value);
  if (!Number.isFinite(seconds) || seconds <= 0) return undefined;
  return new Date(seconds * 1000).toISOString();
}

async function listDebridLinkTorrents(apiKey: string, request: DlRequest): Promise<any[]> {
  const items: any[] = [];
  let page = 0;
  for (let guard = 0; guard < MAX_PAGES; guard += 1) {
    const { data, pagination, error, status } = await request(apiKey, 'GET', '/seedbox/list', {
      params: { page, perPage: 100, structureType: 'list' },
    });
    if (error) throw dlError('library scan failed', error, status);
    const rows: DlTorrent[] = Array.isArray(data) ? data : [];
    for (const torrent of rows) {
      if (!completeTorrent(torrent)) continue;
      const name = String(torrent.name || torrent.hashString || '');
      items.push({
        id: String(torrent.id),
        name,
        filename: name,
        size: Number(torrent.totalSize) || 0,
        source: 'debridlink',
        download_state: 'completed',
        download_finished: true,
        created_at: createdIso(torrent.created),
        // The torrent hash lets the Knaben playback path reuse a copy that is
        // already in the account instead of adding the magnet again.
        hash: String(torrent.hashString || '').toLowerCase() || undefined,
      });
    }
    const next = pagination ? Number(pagination.next) : -1;
    if (!pagination || !Number.isFinite(next) || next < 0 || rows.length === 0) break;
    page = next;
  }
  return items;
}

// Downloader links are single files (a hoster link already resolves to one
// file), so each entry is one library item. A link Debrid-Link is still
// processing cannot play yet, so it waits for a later scan, exactly like a
// torrent that has not finished downloading.
function webLinkItem(link: DlLink): any | null {
  const id = String(link?.id || '').trim();
  const name = String(link?.name || '').trim();
  if (!id || !name) return null;
  if (link.isProcessing === true) return null;
  return {
    id: webItemId(id),
    name,
    filename: name,
    size: Number(link.size) || 0,
    source: 'debridlink',
    download_state: 'completed',
    download_finished: true,
    created_at: createdIso(link.created),
  };
}

async function listDebridLinkWebLinks(apiKey: string, request: DlRequest): Promise<any[]> {
  const items: any[] = [];
  let page = 0;
  for (let guard = 0; guard < MAX_PAGES; guard += 1) {
    const { data, pagination, error, status } = await request(apiKey, 'GET', '/downloader/list', {
      params: { page, perPage: 100 },
    });
    if (error) throw dlError('web downloads scan failed', error, status);
    const rows: DlLink[] = Array.isArray(data) ? data : [];
    for (const link of rows) {
      const item = webLinkItem(link);
      if (item) items.push(item);
    }
    const next = pagination ? Number(pagination.next) : -1;
    if (!pagination || !Number.isFinite(next) || next < 0 || rows.length === 0) break;
    page = next;
  }
  return items;
}

async function getDebridLinkDownloads(apiKey: string, request: DlRequest = dlRequest): Promise<any[]> {
  const torrents = await listDebridLinkTorrents(apiKey, request);
  // A Downloader outage must not hide the seedbox, but a rejected key still
  // has to propagate so the provider guard can park it.
  let web: any[] = [];
  try {
    web = await listDebridLinkWebLinks(apiKey, request);
  } catch (err: any) {
    if (/authentication failed/i.test(String(err?.message || ''))) throw err;
    console.warn(`[DebridLink] web downloads skipped: ${err?.message || 'failed'}`);
  }
  console.log(`[DebridLink] Downloads: ${torrents.length} torrents + ${web.length} web downloads`);
  return [...torrents, ...web];
}

// One torrent's full file list. The meta prefetch and the stream request ask
// for the same title close together, so the answer is shared for a minute:
// Debrid-Link rate-limits, and a new file appears on the next request anyway.
const torrentCache = new Map<string, Promise<DlTorrent | null>>();
// Same for one Downloader entry (files + play link come from one call).
const webCache = new Map<string, Promise<DlLink | null>>();
const TORRENT_CACHE_MS = 60_000;
// A renewed Downloader link is remembered for an hour: `/downloader/add` is the
// documented way to un-expire one, but repeating it on every play would add the
// same hoster link to the account again and again.
const refreshedLinks = new Map<string, { url: string; at: number }>();
const REFRESH_TTL_MS = 60 * 60 * 1000;



async function fetchDebridLinkTorrent(apiKey: string, itemId: string, request: DlRequest = dlRequest): Promise<DlTorrent | null> {
  const cacheKey = `${apiKey}:${itemId}`;
  if (request === dlRequest) {
    const hit = torrentCache.get(cacheKey);
    if (hit) return hit;
  }
  const pending = (async (): Promise<DlTorrent | null> => {
    const { data, error, status } = await request(apiKey, 'GET', '/seedbox/list', {
      params: { ids: String(itemId), perPage: 100, structureType: 'list' },
    });
    if (error) throw dlError('file list failed', error, status);
    const rows: DlTorrent[] = Array.isArray(data) ? data : [];
    return rows.find((row) => String(row?.id) === String(itemId)) || rows[0] || null;
  })();
  if (request === dlRequest) {
    torrentCache.set(cacheKey, pending);
    setTimeout(() => { if (torrentCache.get(cacheKey) === pending) torrentCache.delete(cacheKey); }, TORRENT_CACHE_MS).unref?.();
  }
  try { return await pending; } catch (err) { torrentCache.delete(cacheKey); throw err; }
}

function readyFile(file: DlFile): boolean {
  return Boolean(file && file.id && file.downloadUrl && Number(file.downloadPercent) === 100);
}

// One Downloader entry, cached for a minute like the torrent lookup.
async function fetchDebridLinkWebLink(apiKey: string, linkId: string, request: DlRequest = dlRequest): Promise<DlLink | null> {
  const cacheKey = `${apiKey}:${linkId}`;
  if (request === dlRequest) {
    const hit = webCache.get(cacheKey);
    if (hit) return hit;
  }
  const pending = (async (): Promise<DlLink | null> => {
    const { data, error, status } = await request(apiKey, 'GET', '/downloader/list', {
      params: { ids: String(linkId), perPage: 20 },
    });
    if (error) throw dlError('web download lookup failed', error, status);
    const rows: DlLink[] = Array.isArray(data) ? data : [];
    return rows.find((row) => String(row?.id) === String(linkId)) || rows[0] || null;
  })();
  if (request === dlRequest) {
    webCache.set(cacheKey, pending);
    setTimeout(() => { if (webCache.get(cacheKey) === pending) webCache.delete(cacheKey); }, TORRENT_CACHE_MS).unref?.();
  }
  try { return await pending; } catch (err) { webCache.delete(cacheKey); throw err; }
}

// `/seedbox/list?ids=<id>` returns every file of the torrent even when the
// account view would collapse a large torrent into a ZIP. Only files that are
// themselves complete have a usable downloadUrl. A Downloader entry is a
// single ready file already.
async function getDebridLinkFiles(apiKey: string, itemId: string, request: DlRequest = dlRequest): Promise<any[]> {
  const linkId = webLinkId(itemId);
  if (linkId) {
    const link = await fetchDebridLinkWebLink(apiKey, linkId, request);
    if (!link || link.isProcessing === true) return [];
    const name = String(link.name || '');
    if (!name) return [];
    return [{ id: String(link.id), name, size: Number(link.size) || 0 }];
  }
  const torrent = await fetchDebridLinkTorrent(apiKey, itemId, request);
  const files: DlFile[] = Array.isArray(torrent?.files) ? torrent.files as DlFile[] : [];
  return files
    .filter(readyFile)
    .map((file) => ({
      id: String(file.id),
      name: String(file.name || ''),
      size: Number(file.size) || 0,
    }));
}

function absoluteUrl(value: unknown): string | null {
  const raw = String(value || '').trim();
  if (!raw) return null;
  return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
}

// A Downloader link's `downloadUrl` expires; the entry keeps the hoster `url`,
// and the documented way to get a working link again is `/downloader/add`.
async function refreshDebridLinkWebLink(apiKey: string, link: DlLink, request: DlRequest): Promise<string | null> {
  const source = absoluteUrl(link.url);
  if (!source) return null;
  const cacheKey = `${apiKey}:${String(link.id || '')}`;
  const remembered = refreshedLinks.get(cacheKey);
  if (remembered && Date.now() - remembered.at < REFRESH_TTL_MS) return remembered.url;
  const { data, error, status } = await request(apiKey, 'POST', '/downloader/add', { form: { url: source } });
  if (error) throw dlError('web download refresh failed', error, status);
  const value = Array.isArray(data) ? data[0] : data;
  const url = absoluteUrl(value && (value as DlLink).downloadUrl);
  if (url) {
    if (refreshedLinks.size > 500) refreshedLinks.clear();
    refreshedLinks.set(cacheKey, { url, at: Date.now() });
  }
  return url;
}

// Debrid-Link hands out a direct CDN link per file; no unrestrict round trip.
async function getDebridLinkStreamLink(apiKey: string, itemId: string, fileId: string, request: DlRequest = dlRequest): Promise<string | null> {
  const linkId = webLinkId(itemId);
  if (linkId) {
    const link = await fetchDebridLinkWebLink(apiKey, linkId, request);
    if (!link || link.isProcessing === true) return null;
    if (link.expired !== true) {
      const direct = absoluteUrl(link.downloadUrl);
      if (direct) return direct;
    }
    return refreshDebridLinkWebLink(apiKey, link, request);
  }
  const torrent = await fetchDebridLinkTorrent(apiKey, itemId, request);
  const files: DlFile[] = Array.isArray(torrent?.files) ? torrent.files as DlFile[] : [];
  const file = files.find((entry) => readyFile(entry) && String(entry.id) === String(fileId))
    || files.find(readyFile);
  if (!file || !file.downloadUrl) return null;
  return String(file.downloadUrl);
}

// Change probe (library/change-probe.ts): one small page, a short signature
// of ids/status plus the page count. It is only a trigger for a full listing;
// a missed change falls back to the normal resync cadence.
async function debridLinkProbe(apiKey: string, request: DlRequest = dlRequest): Promise<string | null> {
  const { data, pagination, error } = await request(apiKey, 'GET', '/seedbox/list', {
    params: { page: 0, perPage: 20, structureType: 'list' },
  });
  if (error) return null;
  const rows: DlTorrent[] = Array.isArray(data) ? data : [];
  const head = rows[0] ? `${rows[0].id}:${rows[0].status}:${rows[0].downloadPercent}` : '-';
  const tail = rows[rows.length - 1] ? `${rows[rows.length - 1].id}:${rows[rows.length - 1].status}:${rows[rows.length - 1].downloadPercent}` : '-';
  const pages = pagination && pagination.pages != null ? String(pagination.pages) : String(rows.length);
  // Downloader additions must trigger a resync too, otherwise a new web
  // download waits for the normal cadence.
  let web = '-';
  try {
    const reply = await request(apiKey, 'GET', '/downloader/list', { params: { page: 0, perPage: 20 } });
    if (reply.error) throw dlError('web downloads probe failed', reply.error, reply.status);
    const links: DlLink[] = Array.isArray(reply.data) ? reply.data : [];
    const webPages = reply.pagination && reply.pagination.pages != null ? String(reply.pagination.pages) : String(links.length);
    const webHead = links[0] ? `${links[0].id}:${links[0].created}` : '-';
    web = `${webPages}|${webHead}`;
  } catch { /* no downloader access on this account: seedbox signature stands */ }
  return `${pages}|${head}|${tail}|${web}`;
}

// Verification for the setup page: /account/infos answers with the account on
// a valid key. accountType 0 = free, 1 = premium, 2 = lifetime.
async function verifyDebridLinkKey(apiKey: string, request: DlRequest = dlRequest): Promise<{ valid: boolean; username?: string | null; isPremium?: boolean; error?: string; status?: number }> {
  const { data, error, status } = await request(apiKey, 'GET', '/account/infos');
  if (error) {
    return {
      valid: false,
      error: isAuthError(error, status)
        ? 'Invalid or expired Debrid-Link API key: copy a new one from debrid-link.com/webapp/apikey'
        : dlError('account check failed', error, status).message,
      status,
    };
  }
  if (!data || typeof data !== 'object') return { valid: false, error: 'Unexpected Debrid-Link response', status };
  return {
    valid: true,
    username: data.username || null,
    isPremium: Number(data.accountType) > 0,
  };
}

export interface DebridlinkApi {
  getDebridLinkDownloads: typeof getDebridLinkDownloads;
  getDebridLinkFiles: typeof getDebridLinkFiles;
  getDebridLinkStreamLink: typeof getDebridLinkStreamLink;
  debridLinkProbe: typeof debridLinkProbe;
  verifyDebridLinkKey: typeof verifyDebridLinkKey;
}

module.exports = { getDebridLinkDownloads, getDebridLinkFiles, getDebridLinkStreamLink, debridLinkProbe, verifyDebridLinkKey } satisfies DebridlinkApi;
