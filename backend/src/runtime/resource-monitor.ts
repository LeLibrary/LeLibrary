// Periodic aggregate diagnostics. Never include cache keys, job IDs or errors:
// these samples can be read from ordinary application logs.
const cache = require('./cache.ts');
const db = require('../library/db.ts');
const jobs = require('./jobs.ts');
const metrics = require('../library/metrics.ts');

let timer: ReturnType<typeof setInterval> | null = null;

function cacheSizes(): Record<string, number> {
  const out: Record<string, number> = {};
  const add = (mod: { cacheStats?: () => Record<string, number> }) => {
    try {
      const stats = mod?.cacheStats?.();
      if (stats) Object.assign(out, stats);
    } catch { /* diagnostics must never break the app */ }
  };
  try { add(require('../media/tmdb.ts') as { cacheStats?: () => Record<string, number> }); } catch { /* not loaded */ }
  try { add(require('../catalog/builder.ts') as { cacheStats?: () => Record<string, number> }); } catch { /* not loaded */ }
  try { add(require('../catalog/franchise-collections.ts') as { cacheStats?: () => Record<string, number> }); } catch { /* not loaded */ }
  return out;
}

function resourceSnapshot() {
  // When Node is started with --expose-gc (the hosted compose file sets it),
  // collect before the heap reaches --max-old-space-size. The metadata and
  // collection caches can leave a lot of garbage between major collections;
  // 60s is enough to keep the process below the container's V8 abort point.
  const collect = (globalThis as { gc?: () => void }).gc;
  if (typeof collect === 'function' && process.memoryUsage().heapUsed > 1_200_000_000) {
    try { collect(); } catch { /* best effort */ }
  }
  const memory = process.memoryUsage();
  const pool = db.poolStats();
  const library = metrics.snapshot().counters;
  return {
    uptimeSeconds: Math.floor(process.uptime()),
    memory: { rss: memory.rss, heapUsed: memory.heapUsed, heapTotal: memory.heapTotal, external: memory.external, arrayBuffers: memory.arrayBuffers },
    cache: cache.memoryStats(),
    database: { enabled: pool.enabled, total: pool.total, idle: pool.idle, waiting: pool.waiting, max: pool.max },
    jobs: jobs.queueStats(),
    caches: cacheSizes(),
    library: { syncs: library.syncs, syncErrors: library.syncErrors, probeChanged: library.probeChanged, probeUnchanged: library.probeUnchanged, probeUnknown: library.probeUnknown },
  };
}

function startResourceMonitor() {
  if (timer) return;
  timer = setInterval(() => {
    try { console.log('[Resources]', JSON.stringify(resourceSnapshot())); }
    catch { console.warn('[Resources] sample failed'); }
  }, 60_000);
  timer.unref();
}

function stopResourceMonitor() {
  if (timer) clearInterval(timer);
  timer = null;
}

module.exports = { resourceSnapshot, startResourceMonitor, stopResourceMonitor };
