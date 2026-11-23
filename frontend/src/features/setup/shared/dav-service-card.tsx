import { apiClient } from '@/api/client';
import type { SetupKeysDraft } from '@/features/setup/shared/config-contract';
import { webdavErrorMessage } from '@/features/setup/shared/webdav-card';
import { setupCopy } from '@/features/setup/shared/setup-copy';

// Field sets and checks for the WebDAV-backed Usenet services. Kept apart from
// the modal so the verification wording is testable without a browser.
//
// AltMount and NZBDav ask for what AIOStreams asks for: address, SABnzbd API
// key, WebDAV username, WebDAV password. StremThru Newz uses its
// STREMTHRU_AUTH token instead of a WebDAV login.

export type DavServiceKind = 'altmount' | 'nzbdav' | 'stremthru';

export type FieldSet = {
  url: keyof SetupKeysDraft;
  apiKey?: keyof SetupKeysDraft;
  user?: keyof SetupKeysDraft;
  password?: keyof SetupKeysDraft;
  auth?: keyof SetupKeysDraft;
};

const FIELD_NAMES: Record<DavServiceKind, FieldSet> = {
  altmount: { url: 'altmountUrl', apiKey: 'altmountApiKey', user: 'altmountUser', password: 'altmountPassword' },
  nzbdav: { url: 'nzbdavUrl', apiKey: 'nzbdavApiKey', user: 'nzbdavUser', password: 'nzbdavPassword' },
  stremthru: { url: 'stremthruUrl', auth: 'stremthruAuth' },
};

export function davServiceFields(kind: DavServiceKind, values: SetupKeysDraft): Record<string, string> {
  const names = FIELD_NAMES[kind];
  const out: Record<string, string> = {};
  out.url = String(values[names.url] ?? '');
  if (names.apiKey) out.apiKey = String(values[names.apiKey] ?? '');
  if (names.user) out.user = String(values[names.user] ?? '');
  if (names.password) out.password = String(values[names.password] ?? '');
  if (names.auth) out.auth = String(values[names.auth] ?? '');
  return out;
}

export function davServiceFieldsFor(kind: DavServiceKind): FieldSet {
  return FIELD_NAMES[kind];
}

type VerifyReply = { valid?: boolean; error?: string; folders?: number; videos?: number };
type Post = (path: string, body: unknown) => Promise<VerifyReply>;

export async function checkDavService(kind: DavServiceKind, values: Record<string, string>, post: Post): Promise<{ ok: boolean; message: string }> {
  const url = (values.url ?? '').trim();
  if (!url) return { ok: false, message: webdavErrorMessage('bad-url') };
  let reply: VerifyReply;
  try {
    reply = await post(`/api/verify/${kind}`, {
      url,
      user: (values.user ?? '').trim(),
      password: values.password ?? '',
      apiKey: (values.apiKey ?? '').trim(),
      auth: (values.auth ?? '').trim(),
    });
  } catch {
    return { ok: false, message: webdavErrorMessage('unreachable') };
  }
  if (!reply.valid) return { ok: false, message: webdavErrorMessage(reply.error) };
  const videos = Number(reply.videos) || 0;
  const folders = Number(reply.folders) || 0;
  const count = (value: number) => new Intl.NumberFormat().format(value);
  if (folders > 0 && videos > 0) {
    return {
      ok: true,
      message: setupCopy('Connected: {{folders}} folders and {{videos}} videos at the top.', `Connected: ${count(folders)} folders and ${count(videos)} videos at the top.`, { folders: count(folders), videos: count(videos) }),
    };
  }
  if (folders > 0) {
    return { ok: true, message: setupCopy('Connected: {{folders}} folders to scan.', `Connected: ${count(folders)} folders to scan.`, { folders: count(folders) }) };
  }
  if (videos > 0) {
    return { ok: true, message: setupCopy('Connected: {{videos}} videos.', `Connected: ${count(videos)} videos.`, { videos: count(videos) }) };
  }
  return { ok: true, message: setupCopy('Connected, but no videos were found in it. Check the address points at the library folder.', 'Connected, but no videos were found in it. Check the address points at the library folder.') };
}

// Drop the card's fields and report which saved ones the server must clear.
export function davServiceRemoval(kind: DavServiceKind, values: SetupKeysDraft, savedServices: readonly string[] = []): { next: SetupKeysDraft; clear: string[] } {
  const fields = Object.values(FIELD_NAMES[kind]) as (keyof SetupKeysDraft)[];
  const next = { ...values };
  for (const field of fields) delete next[field];
  return { next, clear: fields.filter((field) => savedServices.includes(field)) };
}

export function davServiceVerifier(kind: DavServiceKind): Post {
  return (path, body) => apiClient.post<VerifyReply>(path, body);
}
