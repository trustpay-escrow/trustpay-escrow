import { redisCache } from '../../config/redis.js';
import { logger } from '../../shared/utils/logger.js';

/**
 * SEP-0010 challenge replay protection (#346).
 *
 * Every challenge the server issues is recorded by its transaction hash. The hash covers the
 * transaction body only (not signatures), so the client-signed XDR hashes to the same digest
 * as the one we issued. Lifecycle:
 *
 *   pending ──(existing user, or new user + email)──────────────▶ consumed
 *   pending ──(new user, no email: "registration required")──▶ registration
 *   registration ──(resubmitted with email)─────────────────────▶ consumed
 *
 * Any other submission (unknown, expired, or already consumed digest) is rejected. Redis is the
 * primary store; when it is disabled or unreachable a bounded in-memory TTL map is used.
 */

export type ChallengeState = 'pending' | 'registration' | 'consumed';

export const CHALLENGE_TTL_SECONDS = 300;
const KEY_PREFIX = 'sep10:challenge:';

interface MemoryEntry {
  value: string;
  expiresAt: number;
}

/** Minimal TTL key/value map with a hard size cap, used when Redis is unavailable. */
export class TtlMemoryStore {
  private readonly entries = new Map<string, MemoryEntry>();

  constructor(
    private readonly maxEntries = 10_000,
    private readonly now: () => number = Date.now
  ) {}

  get size(): number {
    return this.entries.size;
  }

  get(key: string): string | null {
    const entry = this.entries.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= this.now()) {
      this.entries.delete(key);
      return null;
    }
    return entry.value;
  }

  set(key: string, value: string, ttlMs: number): void {
    this.entries.delete(key); // re-insert so Map order tracks recency
    if (this.entries.size >= this.maxEntries) {
      this.evictExpired();
    }
    while (this.entries.size >= this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
    this.entries.set(key, { value, expiresAt: this.now() + ttlMs });
  }

  /** Synchronous, so it is atomic within this Node.js process. Keeps the existing expiry. */
  compareAndSwap(key: string, fromValues: string[], toValue: string): { swapped: boolean; previous: string | null } {
    const current = this.get(key);
    if (current === null || !fromValues.includes(current)) {
      return { swapped: false, previous: current };
    }
    const entry = this.entries.get(key)!;
    entry.value = toValue;
    return { swapped: true, previous: current };
  }

  evictExpired(): number {
    const now = this.now();
    let evicted = 0;
    for (const [key, entry] of this.entries) {
      if (entry.expiresAt <= now) {
        this.entries.delete(key);
        evicted++;
      }
    }
    return evicted;
  }

  clear(): void {
    this.entries.clear();
  }
}

export const memoryChallengeStore = new TtlMemoryStore();

// Periodically sweep expired entries so idle challenges don't linger until the cap is hit.
const sweeper = setInterval(() => memoryChallengeStore.evictExpired(), 60_000);
sweeper.unref?.();

/** Records a freshly issued challenge digest as `pending` for CHALLENGE_TTL_SECONDS. */
export async function recordIssuedChallenge(digest: string): Promise<void> {
  const key = KEY_PREFIX + digest;
  if (redisCache.isReady()) {
    const client = redisCache.getClient();
    try {
      await client!.set(key, 'pending', 'EX', CHALLENGE_TTL_SECONDS);
      return;
    } catch (err: any) {
      logger.warn(`[SEP-10] Failed to record challenge in Redis, using in-memory store: ${err.message}`);
    }
  }
  memoryChallengeStore.set(key, 'pending', CHALLENGE_TTL_SECONDS * 1000);
}

/**
 * Atomically transitions a challenge digest from one of `from` to `to`.
 * `previous` is the state found (null if unknown/expired), useful for distinguishing replays.
 */
export async function transitionChallenge(
  digest: string,
  from: ChallengeState[],
  to: ChallengeState
): Promise<{ swapped: boolean; previous: ChallengeState | null }> {
  const key = KEY_PREFIX + digest;

  const redisResult = await redisCache.compareAndSwap(key, from, to);
  if (redisResult && (redisResult.swapped || redisResult.previous !== null)) {
    return redisResult as { swapped: boolean; previous: ChallengeState | null };
  }

  // Redis is down, errored, or never saw this digest (e.g. it was issued while Redis was offline).
  return memoryChallengeStore.compareAndSwap(key, from, to) as {
    swapped: boolean;
    previous: ChallengeState | null;
  };
}
