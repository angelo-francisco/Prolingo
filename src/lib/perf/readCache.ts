export interface ReadCacheMetrics {
  hits: number;
  misses: number;
  coalesced: number;
  writes: number;
  invalidations: number;
  entries: number;
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

/**
 * In-flight request deduplication + short-TTL read cache.
 * Eliminates duplicate concurrent Firestore reads across hooks mounted on the same view
 * and avoids redundant network round-trips across rapid route transitions.
 */
export class CoalescedTtlCache {
  private readonly store = new Map<string, CacheEntry<unknown>>();
  private readonly inflight = new Map<string, Promise<unknown>>();
  private readonly defaultTtlMs: number;
  private readonly maxEntries: number;
  private readonly nowFn: () => number;

  private metrics: Omit<ReadCacheMetrics, 'entries'> = {
    hits: 0,
    misses: 0,
    coalesced: 0,
    writes: 0,
    invalidations: 0,
  };

  constructor(options?: { defaultTtlMs?: number; maxEntries?: number; nowFn?: () => number }) {
    this.defaultTtlMs = options?.defaultTtlMs ?? 15_000;
    this.maxEntries = options?.maxEntries ?? 250;
    this.nowFn = options?.nowFn ?? (() => Date.now());
  }

  get<T>(key: string): T | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= this.nowFn()) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value as T;
  }

  set<T>(key: string, value: T, ttlMs = this.defaultTtlMs): void {
    if (this.store.size >= this.maxEntries && !this.store.has(key)) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, {
      value,
      expiresAt: this.nowFn() + Math.max(0, ttlMs),
    });
    this.metrics.writes += 1;
  }

  async getOrFetch<T>(
    key: string,
    loader: () => Promise<T>,
    ttlMs = this.defaultTtlMs
  ): Promise<T> {
    const cached = this.get<T>(key);
    if (cached !== undefined) {
      this.metrics.hits += 1;
      return cached;
    }

    const pending = this.inflight.get(key);
    if (pending) {
      this.metrics.coalesced += 1;
      return pending as Promise<T>;
    }

    this.metrics.misses += 1;
    const promise = loader()
      .then((value) => {
        this.set(key, value, ttlMs);
        return value;
      })
      .finally(() => {
        this.inflight.delete(key);
      });

    this.inflight.set(key, promise);
    return promise;
  }

  invalidate(key: string): void {
    if (this.store.delete(key)) {
      this.metrics.invalidations += 1;
    }
    this.inflight.delete(key);
  }

  invalidatePrefix(prefix: string): void {
    for (const key of Array.from(this.store.keys())) {
      if (key.startsWith(prefix)) {
        this.store.delete(key);
        this.metrics.invalidations += 1;
      }
    }
    for (const key of Array.from(this.inflight.keys())) {
      if (key.startsWith(prefix)) {
        this.inflight.delete(key);
      }
    }
  }

  clear(): void {
    this.store.clear();
    this.inflight.clear();
  }

  getMetrics(): ReadCacheMetrics {
    return {
      ...this.metrics,
      entries: this.store.size,
    };
  }
}
