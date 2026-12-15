// Per-IP in-memory buckets for the sensitive routes only. Addon protocol
// routes (catalog/meta/stream) are deliberately not limited here.
import type { Request, Response, NextFunction, RequestHandler } from 'express';

export interface RateLimitOptions {
  windowMs?: number;
  max?: number;
  scope?: string;
}

export interface RateLimitApi {
  rateLimit: (options?: RateLimitOptions) => RequestHandler;
  rateLimitBuckets: Map<string, Bucket>;
  clientIp: (req: Request) => string;
}

interface Bucket { start: number; count: number }

// A rotated leftmost X-Forwarded-For used to open a fresh bucket on every
// request. A trusted reverse proxy appends the real peer as the RIGHTMOST
// entry, so that is the stable client identity. On a direct listener the
// header is caller-controlled, so the socket peer wins. Everything that limits
// or audits a request uses this helper instead of `req.ip`.
const TRUSTED_PROXIES = new Set(
  String(process.env.TRUST_PROXY_ADDRS || '')
    .split(',').map((value) => value.trim()).filter(Boolean)
    .concat(['127.0.0.1', '::1', '::ffff:127.0.0.1']),
);

function isTrustedProxy(remote: string): boolean {
  return TRUSTED_PROXIES.has(remote);
}

function clientIp(req: Request): string {
  const remote = String((req as any).socket?.remoteAddress || (req as any).connection?.remoteAddress || 'unknown');
  if (!isTrustedProxy(remote)) return remote;
  const forwarded = (req as unknown as { headers?: Record<string, unknown> }).headers?.['x-forwarded-for'];
  const entries = String(Array.isArray(forwarded) ? forwarded[forwarded.length - 1] : (forwarded ?? ''))
    .split(',').map((value) => value.trim()).filter(Boolean);
  return entries.length ? entries[entries.length - 1] : remote;
}

type BucketStore = Map<string, Bucket>;

const rateLimitBuckets: BucketStore = new Map();

function rateLimit({ windowMs = 60000, max = 30, scope = '' }: RateLimitOptions = {}): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = clientIp(req);
    const now = Date.now();
    // Buckets are per IP *and* per route: one shared bucket let a busy
    // endpoint (or a retrying user) starve every other sensitive route on
    // the same IP. req.route.path is the matched pattern (stable for
    // parameterised routes), falling back to the raw path.
    const route = req.route as { path?: string | string[] } | undefined;
    const pattern = Array.isArray(route?.path) ? route.path.join(',') : (route?.path || req.path);
    // `scope` separates limiters that share a route (WebDAV vs debrid playback).
    const key = `${ip} ${req.method} ${pattern}${scope ? ` ${scope}` : ''}`;
    let bucket = rateLimitBuckets.get(key);
    if (!bucket || now - bucket.start > windowMs) {
      bucket = { start: now, count: 0 };
      rateLimitBuckets.set(key, bucket);
    }
    bucket.count++;
    if (bucket.count > max) {
      const retryAfter = Math.max(1, Math.ceil((bucket.start + windowMs - now) / 1000));
      if (typeof res.setHeader === 'function') res.setHeader('Retry-After', String(retryAfter));
      res.status(429).json({ error: 'Rate limit exceeded. Please slow down.' });
      return;
    }
    next();
  };
}

setInterval(() => {
  const cutoff = Date.now() - 120000;
  for (const [ip, b] of rateLimitBuckets) { if (b.start < cutoff) rateLimitBuckets.delete(ip); }
}, 300000).unref?.();

module.exports = { rateLimit, rateLimitBuckets, clientIp } satisfies RateLimitApi;
