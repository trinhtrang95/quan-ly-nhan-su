/**
 * Shared Stale-While-Revalidate (SWR) Cache Core for ST Work & App Modules.
 * Combines fast in-memory Map lookup (0ms) with safe localStorage persistence,
 * TTL freshness tracking, version checking, prefix invalidation, and pub/sub updates.
 */

export const DEFAULT_APP_CACHE_VERSION = 1;
export const DEFAULT_APP_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes soft SWR freshness
export const MAX_APP_CACHE_PERSIST_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days hard cap in localStorage
const APP_CACHE_STORAGE_PREFIX = 'app_cache_v1:';

export interface AppCacheOptions {
  ttlMs?: number;
  version?: number;
}

export interface AppCacheMeta {
  updatedAt: number;
  ttlMs: number;
  version: number;
  persistToStorage: boolean;
}

interface MemoryCacheRecord<T> {
  data: T;
  updatedAt: number;
  ttlMs: number;
  version: number;
  persistToStorage: boolean;
}

interface PersistedCacheEnvelope<T> {
  v: number;
  t: number;
  ttl: number;
  d: T;
}

export type CacheSubscriber<T = unknown> = (data: T | null) => void;

const memoryCache = new Map<string, MemoryCacheRecord<unknown>>();
const subscribersMap = new Map<string, Set<CacheSubscriber<unknown>>>();
const inFlightRequests = new Map<string, Promise<unknown>>();
const keyGenerationMap = new Map<string, number>();
let globalInvalidationCounter = 0;

function getSafeLocalStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
    const globalObj = globalThis as { localStorage?: Storage };
    if (globalObj && globalObj.localStorage) {
      return globalObj.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function getStorageKey(key: string): string {
  return `${APP_CACHE_STORAGE_PREFIX}${key}`;
}

function listPersistedEntries(storage: Storage): Array<{
  storageKey: string;
  updatedAt: number;
}> {
  const entries: Array<{ storageKey: string; updatedAt: number }> = [];
  try {
    for (let i = 0; i < storage.length; i += 1) {
      const storageKey = storage.key(i);
      if (!storageKey || !storageKey.startsWith(APP_CACHE_STORAGE_PREFIX)) {
        continue;
      }
      let updatedAt = 0;
      try {
        const raw = storage.getItem(storageKey);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<
            PersistedCacheEnvelope<unknown>
          >;
          if (typeof parsed.t === 'number' && Number.isFinite(parsed.t)) {
            updatedAt = parsed.t;
          }
        }
      } catch {
        updatedAt = 0;
      }
      entries.push({ storageKey, updatedAt });
    }
  } catch {
    return [];
  }
  return entries;
}

function evictPersistedCacheEntries(
  storage: Storage,
  excludeStorageKey?: string
): void {
  const entries = listPersistedEntries(storage).filter(
    (e) => e.storageKey !== excludeStorageKey
  );
  if (entries.length === 0) return;

  // Sort oldest first and remove at least half of existing cache entries
  entries.sort((a, b) => a.updatedAt - b.updatedAt);
  const removeCount = Math.max(1, Math.ceil(entries.length / 2));
  for (let i = 0; i < removeCount; i += 1) {
    try {
      storage.removeItem(entries[i].storageKey);
    } catch {
      // Ignore single-key removal errors
    }
  }
}

function readFromStorage<T>(
  key: string,
  expectedVersion: number
): MemoryCacheRecord<T> | null {
  const storage = getSafeLocalStorage();
  if (!storage) return null;

  const storageKey = getStorageKey(key);
  try {
    const raw = storage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedCacheEnvelope<T>>;
    if (!parsed || typeof parsed !== 'object' || !('d' in parsed)) {
      return null;
    }
    const version =
      typeof parsed.v === 'number' && Number.isFinite(parsed.v)
        ? parsed.v
        : DEFAULT_APP_CACHE_VERSION;
    if (version !== expectedVersion) {
      storage.removeItem(storageKey);
      return null;
    }
    const updatedAt =
      typeof parsed.t === 'number' && Number.isFinite(parsed.t)
        ? parsed.t
        : Date.now();
    if (Date.now() - updatedAt > MAX_APP_CACHE_PERSIST_AGE_MS) {
      storage.removeItem(storageKey);
      return null;
    }
    const ttlMs =
      typeof parsed.ttl === 'number' && Number.isFinite(parsed.ttl) && parsed.ttl > 0
        ? parsed.ttl
        : DEFAULT_APP_CACHE_TTL_MS;

    return {
      data: parsed.d as T,
      updatedAt,
      ttlMs,
      version,
      persistToStorage: true,
    };
  } catch {
    return null;
  }
}

function writeToStorage<T>(
  key: string,
  record: MemoryCacheRecord<T>
): void {
  const storage = getSafeLocalStorage();
  if (!storage) return;

  const storageKey = getStorageKey(key);
  const payload = JSON.stringify({
    v: record.version,
    t: record.updatedAt,
    ttl: record.ttlMs,
    d: record.data,
  } satisfies PersistedCacheEnvelope<T>);

  try {
    storage.setItem(storageKey, payload);
  } catch {
    // Handle QuotaExceededError cleanly: evict oldest app_cache entries and retry once
    evictPersistedCacheEntries(storage, storageKey);
    try {
      storage.setItem(storageKey, payload);
    } catch {
      // Still exceeds quota (e.g. tiny browser quota): fall back cleanly to memory cache only
    }
  }
}

function removeStorageMatchingPrefix(prefixOrKey: string): void {
  const storage = getSafeLocalStorage();
  if (!storage) return;
  const fullPrefix = getStorageKey(prefixOrKey);
  try {
    for (let i = storage.length - 1; i >= 0; i -= 1) {
      const k = storage.key(i);
      if (k && k.startsWith(fullPrefix)) {
        storage.removeItem(k);
      }
    }
  } catch {
    // Ignore storage iteration failures
  }
}

function notifySubscribers(key: string, data: unknown): void {
  const listeners = subscribersMap.get(key);
  if (!listeners || listeners.size === 0) return;
  for (const cb of Array.from(listeners)) {
    try {
      cb(data);
    } catch {
      // Never let one subscriber break others or cache operations
    }
  }
}

/**
 * Synchronously retrieves cached data (0ms) from Memory Cache or localStorage.
 * Returns null only if no entry exists or version mismatches.
 */
export function getCache<T>(
  key: string,
  options?: { version?: number }
): T | null {
  const expectedVersion = options?.version ?? DEFAULT_APP_CACHE_VERSION;
  const mem = memoryCache.get(key);
  if (mem) {
    if (mem.version !== expectedVersion) {
      memoryCache.delete(key);
      return null;
    }
    return mem.data as T;
  }

  const stored = readFromStorage<T>(key, expectedVersion);
  if (stored) {
    memoryCache.set(key, stored);
    return stored.data;
  }
  return null;
}

/**
 * Stores data in Memory Cache and optionally persists to localStorage safely.
 * Notifies any subscribed UI components immediately.
 */
export function setCache<T>(
  key: string,
  data: T,
  persistToStorage: boolean = false,
  options?: AppCacheOptions
): void {
  const record: MemoryCacheRecord<T> = {
    data,
    updatedAt: Date.now(),
    ttlMs:
      typeof options?.ttlMs === 'number' && options.ttlMs > 0
        ? options.ttlMs
        : DEFAULT_APP_CACHE_TTL_MS,
    version: options?.version ?? DEFAULT_APP_CACHE_VERSION,
    persistToStorage,
  };
  memoryCache.set(key, record);

  if (persistToStorage) {
    writeToStorage(key, record);
  }

  notifySubscribers(key, data);
}

/**
 * Returns metadata for a cached key (from memory or localStorage), or null if absent.
 */
export function getCacheMeta(
  key: string,
  options?: { version?: number }
): AppCacheMeta | null {
  const expectedVersion = options?.version ?? DEFAULT_APP_CACHE_VERSION;
  const mem = memoryCache.get(key);
  if (mem && mem.version === expectedVersion) {
    return {
      updatedAt: mem.updatedAt,
      ttlMs: mem.ttlMs,
      version: mem.version,
      persistToStorage: mem.persistToStorage,
    };
  }
  const stored = readFromStorage<unknown>(key, expectedVersion);
  if (stored) {
    memoryCache.set(key, stored);
    return {
      updatedAt: stored.updatedAt,
      ttlMs: stored.ttlMs,
      version: stored.version,
      persistToStorage: true,
    };
  }
  return null;
}

/**
 * Checks whether a cached entry is still within its fresh SWR TTL window.
 */
export function isCacheFresh(
  key: string,
  overrideTtlMs?: number,
  options?: { version?: number }
): boolean {
  const meta = getCacheMeta(key, options);
  if (!meta) return false;
  const effectiveTtl =
    typeof overrideTtlMs === 'number' && overrideTtlMs >= 0
      ? overrideTtlMs
      : meta.ttlMs;
  return Date.now() - meta.updatedAt <= effectiveTtl;
}

/**
 * Returns a monotonically increasing generation number for a cache key/prefix.
 * Used to discard stale in-flight API responses that started before an invalidation.
 */
export function getCacheGeneration(key: string): number {
  return (keyGenerationMap.get(key) ?? 0) + globalInvalidationCounter;
}

/**
 * Invalidates all cached entries matching an exact key or prefix (e.g. 'st:' or 'st:products').
 * Clears Memory Cache, localStorage, active in-flight deduplication handles, and notifies subscribers with null.
 */
export function invalidateCache(prefixOrKey: string): void {
  const target = (prefixOrKey || '').trim();
  if (!target) {
    globalInvalidationCounter += 1;
    memoryCache.clear();
    inFlightRequests.clear();
    removeStorageMatchingPrefix('');
    for (const key of Array.from(subscribersMap.keys())) {
      notifySubscribers(key, null);
    }
    return;
  }

  const matchedKeys = new Set<string>();

  for (const key of Array.from(memoryCache.keys())) {
    if (key === target || key.startsWith(target)) {
      memoryCache.delete(key);
      matchedKeys.add(key);
    }
  }

  for (const key of Array.from(inFlightRequests.keys())) {
    if (key === target || key.startsWith(target)) {
      inFlightRequests.delete(key);
    }
  }

  for (const key of Array.from(subscribersMap.keys())) {
    if (key === target || key.startsWith(target)) {
      matchedKeys.add(key);
    }
  }

  // Also bump generation for the prefix key itself and any matched keys
  keyGenerationMap.set(target, (keyGenerationMap.get(target) ?? 0) + 1);
  for (const key of matchedKeys) {
    keyGenerationMap.set(key, (keyGenerationMap.get(key) ?? 0) + 1);
  }

  removeStorageMatchingPrefix(target);

  for (const key of matchedKeys) {
    notifySubscribers(key, null);
  }
}

/**
 * Subscribes to updates for a specific cache key.
 * Returns an unsubscribe cleanup function.
 */
export function subscribeCache<T = unknown>(
  key: string,
  callback: CacheSubscriber<T>
): () => void {
  let set = subscribersMap.get(key);
  if (!set) {
    set = new Set();
    subscribersMap.set(key, set);
  }
  const typedCb = callback as CacheSubscriber<unknown>;
  set.add(typedCb);

  return () => {
    const current = subscribersMap.get(key);
    if (!current) return;
    current.delete(typedCb);
    if (current.size === 0) {
      subscribersMap.delete(key);
    }
  };
}

/**
 * Deduplicates concurrent async fetches for the same cache key.
 */
export function dedupeCacheFetch<T>(
  key: string,
  fetcher: () => Promise<T>
): Promise<T> {
  const existing = inFlightRequests.get(key);
  if (existing) {
    return existing as Promise<T>;
  }
  const promise = fetcher().finally(() => {
    if (inFlightRequests.get(key) === promise) {
      inFlightRequests.delete(key);
    }
  });
  inFlightRequests.set(key, promise);
  return promise;
}
