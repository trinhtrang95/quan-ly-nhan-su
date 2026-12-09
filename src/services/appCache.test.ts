import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dedupeCacheFetch,
  getCache,
  getCacheGeneration,
  getCacheMeta,
  invalidateCache,
  isCacheFresh,
  setCache,
  subscribeCache,
} from './appCache';

class MockStorage implements Storage {
  private store = new Map<string, string>();
  public quotaLimitKeys: number | null = null;

  get length(): number {
    return this.store.size;
  }

  clear(): void {
    this.store.clear();
  }

  getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }

  key(index: number): string | null {
    return Array.from(this.store.keys())[index] ?? null;
  }

  removeItem(key: string): void {
    this.store.delete(key);
  }

  setItem(key: string, value: string): void {
    if (
      this.quotaLimitKeys !== null &&
      !this.store.has(key) &&
      this.store.size >= this.quotaLimitKeys
    ) {
      const err = new Error('QuotaExceededError');
      err.name = 'QuotaExceededError';
      throw err;
    }
    this.store.set(key, value);
  }
}

test('appCache supports 0ms get/set, prefix invalidation, generation bump, and pub/sub', () => {
  invalidateCache('');

  const events: Array<string[] | null> = [];
  const off = subscribeCache<string[]>('st:demo:items', (val) => {
    events.push(val);
  });

  const genBefore = getCacheGeneration('st:demo:items');
  setCache('st:demo:items', ['A', 'B'], false);
  setCache('st:demo:other', { ok: true }, false);
  setCache('other:keep', 123, false);

  assert.deepEqual(getCache<string[]>('st:demo:items'), ['A', 'B']);
  assert.deepEqual(getCache<{ ok: boolean }>('st:demo:other'), { ok: true });
  assert.equal(getCache<number>('other:keep'), 123);
  assert.equal(isCacheFresh('st:demo:items'), true);

  invalidateCache('st:demo:');
  assert.equal(getCache('st:demo:items'), null);
  assert.equal(getCache('st:demo:other'), null);
  assert.equal(getCache<number>('other:keep'), 123);
  assert.ok(getCacheGeneration('st:demo:items') > genBefore);

  assert.deepEqual(events, [['A', 'B'], null]);
  off();

  setCache('st:demo:items', ['C'], false);
  assert.equal(events.length, 2);
});

test('appCache persists to localStorage safely, handles QuotaExceededError eviction, and validates version/TTL', (t) => {
  const originalStorage = (globalThis as { localStorage?: Storage })
    .localStorage;
  const mockStorage = new MockStorage();
  (globalThis as { localStorage?: Storage }).localStorage = mockStorage;

  t.after(() => {
    invalidateCache('');
    if (originalStorage === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      (globalThis as { localStorage?: Storage }).localStorage = originalStorage;
    }
  });

  invalidateCache('');

  // Persist to storage
  setCache('st:catalog', [{ id: 'p1', code: 'M01' }], true, {
    ttlMs: 60_000,
    version: 2,
  });

  const meta = getCacheMeta('st:catalog', { version: 2 });
  assert.ok(meta);
  assert.equal(meta.version, 2);
  assert.equal(meta.persistToStorage, true);

  // Version mismatch invalidates cleanly
  assert.equal(getCache('st:catalog', { version: 3 }), null);

  // Quota eviction test: limit storage to 2 keys, add 2 entries, then write 3rd
  invalidateCache('');
  mockStorage.quotaLimitKeys = 2;
  setCache('st:k1', 'v1', true);
  setCache('st:k2', 'v2', true);
  // Adding 3rd triggers QuotaExceededError -> evicts oldest -> retries cleanly without throwing
  setCache('st:k3', 'v3', true);
  assert.equal(getCache<string>('st:k3'), 'v3');
  assert.ok(mockStorage.length <= 2);

  // TTL expiration check
  setCache('st:short_ttl', 'fresh', false, { ttlMs: 1 });
  const originalNow = Date.now;
  Date.now = () => originalNow() + 50;
  try {
    assert.equal(isCacheFresh('st:short_ttl'), false);
    assert.equal(getCache<string>('st:short_ttl'), 'fresh'); // SWR still returns stale value immediately
  } finally {
    Date.now = originalNow;
  }
});

test('dedupeCacheFetch shares concurrent in-flight promises per key', async () => {
  invalidateCache('');
  let invokeCount = 0;

  const work = () =>
    dedupeCacheFetch('st:dedupe_key', async () => {
      invokeCount += 1;
      await new Promise((resolve) => setTimeout(resolve, 10));
      return { count: invokeCount };
    });

  const [r1, r2, r3] = await Promise.all([work(), work(), work()]);
  assert.equal(invokeCount, 1);
  assert.deepEqual(r1, { count: 1 });
  assert.deepEqual(r2, { count: 1 });
  assert.deepEqual(r3, { count: 1 });

  // Subsequent fetch after settle executes fresh
  const r4 = await work();
  assert.equal(invokeCount, 2);
  assert.deepEqual(r4, { count: 2 });
});
