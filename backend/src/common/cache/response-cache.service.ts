import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';

import { RedisService } from '../redis/redis.service';

/** Default lifetime of a cached GET answer. */
export const RESPONSE_CACHE_DEFAULT_TTL_MS = 20_000;
/** Larger answers (exports, big histories) are not worth pushing through Redis. */
export const RESPONSE_CACHE_MAX_BYTES = 256 * 1024;

const KEY_ROOT = 'af:rcache';
const VERSION_TTL_SECONDS = 86_400;

/**
 * Reads `{version, value}` in one round trip. The version is part of the data
 * key, so bumping it invalidates every entry for that user without scanning
 * for keys.
 */
const READ_SCRIPT = `
local version = redis.call('GET', KEYS[1])
if not version then version = '0' end
return {version, redis.call('GET', KEYS[2] .. ':' .. version)}
`;

/** Stores under the version that is current *now* (not the one read earlier). */
const WRITE_SCRIPT = `
local version = redis.call('GET', KEYS[1])
if not version then version = '0' end
redis.call('SET', KEYS[2] .. ':' .. version, ARGV[1], 'PX', ARGV[2])
return version
`;

/** Any write bumps the user's version, so every cached GET for them is stale. */
const BUMP_SCRIPT = `
local version = redis.call('INCR', KEYS[1])
redis.call('EXPIRE', KEYS[1], ARGV[1])
return version
`;

/**
 * The version key and the data key share a `{userId}` hash tag so they live in
 * the same Redis cluster slot (the scripts touch both).
 */
function versionKey(userId: string): string {
  return `${KEY_ROOT}:{${userId}}:ver`;
}

function dataKey(userId: string, role: string, url: string): string {
  const hash = createHash('sha1').update(url).digest('base64url');
  return `${KEY_ROOT}:{${userId}}:${role}:${hash}`;
}

/**
 * Short-lived, per-user GET response cache backed by Redis.
 *
 * Clicking between tabs (Dashboard → Reports → Audit log → Dashboard) used to
 * hit the API — and Postgres — again every single time. This keeps the last
 * answer for each URL for a few seconds so those repeated reads are served
 * from Redis instead.
 *
 * Rules:
 *  - **Never breaks a request.** Redis is optional; when it is not configured
 *    or unreachable every method degrades to a miss / no-op.
 *  - **Scoped to the signed-in user** (id + role): one user's answers can
 *    never be served to another.
 *  - **Invalidated on writes.** A successful POST/PATCH/DELETE bumps the
 *    user's version, so the next read after a change is fresh.
 */
@Injectable()
export class ResponseCacheService {
  readonly ttlMs: number;

  constructor(
    private readonly redis: RedisService,
    config: ConfigService,
  ) {
    const configured = Number(config.get('RESPONSE_CACHE_TTL_MS'));
    this.ttlMs =
      Number.isFinite(configured) && configured >= 0
        ? Math.floor(configured)
        : RESPONSE_CACHE_DEFAULT_TTL_MS;
  }

  /** Caching needs both a shared store and a positive TTL. */
  get enabled(): boolean {
    return this.redis.enabled && this.ttlMs > 0;
  }

  /** The cached answer, or `undefined` on a miss (or when Redis is down). */
  async get(
    userId: string,
    role: string,
    url: string,
  ): Promise<unknown | undefined> {
    if (!this.enabled) return undefined;

    const answer = await this.redis.eval<[string, string | null]>(
      READ_SCRIPT,
      [versionKey(userId), dataKey(userId, role, url)],
      [],
    );
    const payload = Array.isArray(answer) ? answer[1] : null;
    if (typeof payload !== 'string') return undefined;
    try {
      return JSON.parse(payload) as unknown;
    } catch {
      return undefined;
    }
  }

  /** Remember `value` for this user/URL (no-op for empty or oversized answers). */
  async set(
    userId: string,
    role: string,
    url: string,
    value: unknown,
  ): Promise<void> {
    if (!this.enabled || value === undefined || value === null) return;

    let payload: string;
    try {
      payload = JSON.stringify(value);
    } catch {
      return;
    }
    if (
      typeof payload !== 'string' ||
      payload.length > RESPONSE_CACHE_MAX_BYTES
    ) {
      return;
    }

    await this.redis.eval(
      WRITE_SCRIPT,
      [versionKey(userId), dataKey(userId, role, url)],
      [payload, this.ttlMs],
    );
  }

  /** Drop every cached GET answer for one user (called after a write). */
  async invalidate(userId: string): Promise<void> {
    if (!this.enabled) return;
    await this.redis.eval(BUMP_SCRIPT, [versionKey(userId)], [
      VERSION_TTL_SECONDS,
    ]);
  }
}
