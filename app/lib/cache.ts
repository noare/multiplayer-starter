/**
 * Tiny in-memory TTL cache, scoped to the Node.js / Edge function instance.
 *
 * Vercel keeps Pro-tier function instances warm for several minutes between
 * invocations, so this is effective for chatty workloads where the same
 * Repo files are read repeatedly. New instances start cold (acceptable).
 *
 * Writes invalidate by key — see invalidate() — so a fresh read after a
 * commit never sees stale data within the same instance.
 */

type Entry<T> = { value: T; expiresAt: number };

const store = new Map<string, Entry<unknown>>();
/** The load in progress per key. Invalidating drops it, so a read that began before a write cannot store the old value after it. */
const loading = new Map<string, symbol>();

export async function cached<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>,
): Promise<T> {
  const hit = store.get(key);
  if (hit && hit.expiresAt > Date.now()) {
    return hit.value as T;
  }
  const mine = Symbol(key);
  loading.set(key, mine);
  try {
    const value = await loader();
    if (loading.get(key) === mine) store.set(key, { value, expiresAt: Date.now() + ttlMs });
    return value;
  } finally {
    if (loading.get(key) === mine) loading.delete(key);
  }
}

/** Return the cached value if present and unexpired, without loading. */
export function peek<T>(key: string): T | undefined {
  const hit = store.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.value as T;
  return undefined;
}

export function invalidate(key: string): void {
  store.delete(key);
  loading.delete(key);
}

export function invalidatePrefix(prefix: string): void {
  for (const k of store.keys()) {
    if (k.startsWith(prefix)) store.delete(k);
  }
  for (const k of loading.keys()) {
    if (k.startsWith(prefix)) loading.delete(k);
  }
}
