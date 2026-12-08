// A tiny async gate. One instance caps one kind of expensive background work
// across the whole process: provider syncs, change probes, catalog warming and
// franchise rebuilds. Hosted prod resumed hundreds of scopes on every boot and
// ran a full provider scan plus catalog warm for each one at once, which grew
// RSS from ~400 MB to the 3 GB container limit in minutes; the kernel killed
// the process and the restart repeated the same stampede (2026-12-08).
//
// A gate is deliberately tiny and dependency-free: no timers, no metrics, just
// a bounded queue that always settles the caller's promise.
interface Waiter {
  fn: () => unknown;
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
}

export interface GateApi {
  createGate: (limit: number) => <T>(fn: () => Promise<T> | T) => Promise<T>;
}

function createGate(limit: number): <T>(fn: () => Promise<T> | T) => Promise<T> {
  const max = Math.max(1, Number(limit) || 1);
  let active = 0;
  const waiting: Waiter[] = [];

  const start = (fn: () => unknown, resolve: (value: unknown) => void, reject: (reason?: unknown) => void): void => {
    active += 1;
    Promise.resolve()
      .then(fn)
      .then(resolve, reject)
      .finally(() => {
        active -= 1;
        const next = waiting.shift();
        if (next) start(next.fn, next.resolve, next.reject);
      });
  };

  return function runGated<T>(fn: () => Promise<T> | T): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      if (active < max) start(fn, resolve as (value: unknown) => void, reject);
      else waiting.push({ fn, resolve: resolve as (value: unknown) => void, reject });
    });
  };
}

module.exports = { createGate } satisfies GateApi;
