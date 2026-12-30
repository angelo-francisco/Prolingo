import assert from 'node:assert/strict';
import test from 'node:test';
import { CoalescedTtlCache } from './readCache';

test('CoalescedTtlCache coalesces concurrent identical reads into one loader call', async () => {
  const cache = new CoalescedTtlCache({ defaultTtlMs: 5_000 });
  let loaderCalls = 0;
  const loader = async () => {
    loaderCalls += 1;
    await new Promise((resolve) => setTimeout(resolve, 15));
    return { xp: 250 };
  };

  const [a, b, c] = await Promise.all([
    cache.getOrFetch('progress:u1', loader),
    cache.getOrFetch('progress:u1', loader),
    cache.getOrFetch('progress:u1', loader),
  ]);

  assert.equal(loaderCalls, 1);
  assert.deepEqual(a, { xp: 250 });
  assert.deepEqual(b, { xp: 250 });
  assert.deepEqual(c, { xp: 250 });
  const metrics = cache.getMetrics();
  assert.equal(metrics.misses, 1);
  assert.equal(metrics.coalesced, 2);
});

test('CoalescedTtlCache serves cached hits within TTL and expires after TTL', async () => {
  let now = 1_000;
  const cache = new CoalescedTtlCache({ defaultTtlMs: 5_000, nowFn: () => now });
  let calls = 0;
  const loader = async () => {
    calls += 1;
    return `val-${calls}`;
  };

  assert.equal(await cache.getOrFetch('k', loader), 'val-1');
  now = 3_000;
  assert.equal(await cache.getOrFetch('k', loader), 'val-1');
  assert.equal(calls, 1);

  now = 6_500;
  assert.equal(await cache.getOrFetch('k', loader), 'val-2');
  assert.equal(calls, 2);
});

test('CoalescedTtlCache invalidates keys and prefixes cleanly', async () => {
  const cache = new CoalescedTtlCache({ defaultTtlMs: 10_000 });
  cache.set('user:u1:profile', { name: 'Ana' });
  cache.set('user:u1:progress', { xp: 10 });
  cache.set('user:u2:profile', { name: 'Bruno' });

  cache.invalidatePrefix('user:u1:');
  assert.equal(cache.get('user:u1:profile'), undefined);
  assert.equal(cache.get('user:u1:progress'), undefined);
  assert.deepEqual(cache.get('user:u2:profile'), { name: 'Bruno' });
});
