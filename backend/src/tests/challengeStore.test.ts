import { describe, it, expect, vi, afterEach } from 'vitest';
import { TtlMemoryStore, transitionChallenge, recordIssuedChallenge, memoryChallengeStore } from '../modules/auth/challengeStore.js';
import { redisCache } from '../config/redis.js';

describe('TtlMemoryStore (SEP-0010 in-memory fallback, #346)', () => {
  it('evicts expired entries on read and on sweep', () => {
    let now = 1_000;
    const store = new TtlMemoryStore(100, () => now);
    store.set('a', 'pending', 300_000);
    store.set('b', 'pending', 10_000);

    now += 10_001;
    expect(store.get('b')).toBeNull(); // lazily evicted on read
    expect(store.get('a')).toBe('pending');

    now += 300_000;
    expect(store.evictExpired()).toBe(1);
    expect(store.size).toBe(0);
  });

  it('stays bounded, dropping expired entries first and then the oldest', () => {
    let now = 0;
    const store = new TtlMemoryStore(3, () => now);
    store.set('expired', 'pending', 5);
    store.set('k1', 'pending', 1_000);
    store.set('k2', 'pending', 1_000);
    now = 10;

    store.set('k3', 'pending', 1_000); // evicts 'expired', not 'k1'
    expect(store.size).toBe(3);
    expect(store.get('k1')).toBe('pending');

    store.set('k4', 'pending', 1_000); // full of live entries: drops oldest ('k1')
    expect(store.size).toBe(3);
    expect(store.get('k1')).toBeNull();
    expect(store.get('k4')).toBe('pending');
  });

  it('compareAndSwap only succeeds from an allowed state and reports the previous state', () => {
    const store = new TtlMemoryStore();
    store.set('c', 'pending', 60_000);
    expect(store.compareAndSwap('c', ['pending'], 'consumed')).toEqual({ swapped: true, previous: 'pending' });
    expect(store.compareAndSwap('c', ['pending'], 'consumed')).toEqual({ swapped: false, previous: 'consumed' });
    expect(store.compareAndSwap('missing', ['pending'], 'consumed')).toEqual({ swapped: false, previous: null });
  });
});

describe('challengeStore Redis fallback (#346)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    memoryChallengeStore.clear();
  });

  it('uses the in-memory store when Redis is offline', async () => {
    expect(redisCache.isReady()).toBe(false);
    await recordIssuedChallenge('deadbeef');
    expect(await transitionChallenge('deadbeef', ['pending'], 'consumed')).toEqual({ swapped: true, previous: 'pending' });
    expect(await transitionChallenge('deadbeef', ['pending'], 'consumed')).toEqual({ swapped: false, previous: 'consumed' });
  });

  it('prefers Redis when it knows the digest', async () => {
    const cas = vi.spyOn(redisCache, 'compareAndSwap').mockResolvedValue({ swapped: true, previous: 'pending' });
    expect(await transitionChallenge('cafe', ['pending'], 'consumed')).toEqual({ swapped: true, previous: 'pending' });
    expect(cas).toHaveBeenCalledWith('sep10:challenge:cafe', ['pending'], 'consumed');
  });

  it('falls back to memory for digests issued while Redis was down', async () => {
    memoryChallengeStore.set('sep10:challenge:f00d', 'pending', 60_000);
    vi.spyOn(redisCache, 'compareAndSwap').mockResolvedValue({ swapped: false, previous: null });
    expect(await transitionChallenge('f00d', ['pending'], 'consumed')).toEqual({ swapped: true, previous: 'pending' });
  });
});
