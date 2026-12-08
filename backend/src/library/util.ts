// @ts-nocheck
// Small shared helpers for the library engine.
function chunk(array, size) {
  const out = [];
  for (let i = 0; i < array.length; i += size) out.push(array.slice(i, i + size));
  return out;
}

async function pLimit(tasks, limit, worker) {
  const list = Array.isArray(tasks) ? tasks : [];
  const results = new Array(list.length);
  let cursor = 0;
  const run = async () => {
    while (cursor < list.length) {
      const index = cursor++;
      try { results[index] = await worker(list[index], index); }
      catch (err) { results[index] = { error: err }; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(Math.max(1, limit), list.length) }, run));
  return results;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms).unref?.());
}

// Bounded round-robin over a list. Background loops that used to inspect every
// saved scope every tick now take a slice; the cursor advances so every scope
// is covered within a few passes. Pure so the rotation is easy to test.
function rotateSlice(list, cursor, limit) {
  const items = Array.isArray(list) ? list : [];
  const total = items.length;
  if (!total) return { items: [], cursor: 0 };
  const count = Math.min(Math.max(1, Number(limit) || 1), total);
  const start = ((Number(cursor) || 0) % total + total) % total;
  const slice = [];
  for (let i = 0; i < count; i += 1) slice.push(items[(start + i) % total]);
  return { items: slice, cursor: (start + count) % total };
}

export interface UtilApi {
  chunk: any;
  pLimit: any;
  sleep: any;
  rotateSlice: any;
}

module.exports = { chunk, pLimit, sleep, rotateSlice } satisfies UtilApi;