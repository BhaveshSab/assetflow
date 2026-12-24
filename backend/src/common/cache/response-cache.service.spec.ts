import { ConfigService } from '@nestjs/config';

import { RedisService } from '../redis/redis.service';
import {
  RESPONSE_CACHE_DEFAULT_TTL_MS,
  RESPONSE_CACHE_MAX_BYTES,
  ResponseCacheService,
} from './response-cache.service';

type EvalCall = {
  script: string;
  keys: string[];
  args: (string | number)[];
};

/** A Redis double that records every script call and answers what it is told. */
function redisDouble(
  options: {
    enabled?: boolean;
    answer?: unknown;
  } = {},
) {
  const calls: EvalCall[] = [];
  const service = {
    enabled: options.enabled ?? true,
    eval: async <T>(
      script: string,
      keys: string[],
      args: (string | number)[],
    ) => {
      calls.push({ script, keys, args });
      return (options.answer ?? null) as T | null;
    },
  };
  return { calls, service: service as unknown as RedisService };
}

function configWith(ttl: string | undefined): ConfigService {
  return {
    get: (key: string) =>
      key === 'RESPONSE_CACHE_TTL_MS' ? ttl : undefined,
  } as unknown as ConfigService;
}

describe('ResponseCacheService', () => {
  it('reads the TTL from the config and defaults to 20 s', () => {
    const { service: redis } = redisDouble();

    expect(new ResponseCacheService(redis, configWith(undefined)).ttlMs).toBe(
      RESPONSE_CACHE_DEFAULT_TTL_MS,
    );
    expect(new ResponseCacheService(redis, configWith('5000')).ttlMs).toBe(
      5_000,
    );
    expect(new ResponseCacheService(redis, configWith('0')).enabled).toBe(
      false,
    );
  });

  it('is disabled when Redis is not configured', async () => {
    const { calls, service: redis } = redisDouble({ enabled: false });
    const cache = new ResponseCacheService(redis, configWith(undefined));

    expect(cache.enabled).toBe(false);
    await expect(cache.get('u1', 'ADMIN', '/api/reports/dashboard')).resolves.toBeUndefined();
    await cache.set('u1', 'ADMIN', '/api/reports/dashboard', { a: 1 });
    await cache.invalidate('u1');
    expect(calls).toHaveLength(0);
  });

  it('returns the parsed answer on a hit', async () => {
    const { calls, service: redis } = redisDouble({
      answer: ['3', JSON.stringify({ total: 7 })],
    });
    const cache = new ResponseCacheService(redis, configWith(undefined));

    await expect(
      cache.get('u1', 'ADMIN', '/api/reports/dashboard'),
    ).resolves.toEqual({ total: 7 });

    expect(calls).toHaveLength(1);
    // The version key and the data key share the user's hash tag so both live
    // in the same Redis cluster slot.
    expect(calls[0].keys[0]).toBe('af:rcache:{u1}:ver');
    expect(calls[0].keys[1]).toMatch(/^af:rcache:\{u1\}:ADMIN:/);
    expect(calls[0].keys[1]).not.toContain('{u1}:ver');
  });

  it('scopes entries to the user, role and URL', async () => {
    const { calls, service: redis } = redisDouble({ answer: ['0', null] });
    const cache = new ResponseCacheService(redis, configWith(undefined));

    await cache.get('u1', 'ADMIN', '/api/assets?page=1');
    await cache.get('u1', 'ADMIN', '/api/assets?page=1');
    await cache.get('u1', 'ADMIN', '/api/assets?page=2');
    await cache.get('u1', 'EMPLOYEE', '/api/assets?page=1');
    await cache.get('u2', 'ADMIN', '/api/assets?page=1');

    const dataKeys = calls.map((call) => call.keys[1]);
    expect(dataKeys[0]).toBe(dataKeys[1]);
    expect(dataKeys[1]).not.toBe(dataKeys[2]);
    expect(dataKeys[1]).not.toBe(dataKeys[3]);
    expect(dataKeys[1]).not.toBe(dataKeys[4]);
  });

  it('treats a miss, an unavailable Redis and corrupt JSON as "not cached"', async () => {
    const miss = new ResponseCacheService(
      redisDouble({ answer: ['0', null] }).service,
      configWith(undefined),
    );
    const down = new ResponseCacheService(
      redisDouble({ answer: null }).service,
      configWith(undefined),
    );
    const corrupt = new ResponseCacheService(
      redisDouble({ answer: ['0', '{not json'] }).service,
      configWith(undefined),
    );

    await expect(miss.get('u1', 'ADMIN', '/api/x')).resolves.toBeUndefined();
    await expect(down.get('u1', 'ADMIN', '/api/x')).resolves.toBeUndefined();
    await expect(corrupt.get('u1', 'ADMIN', '/api/x')).resolves.toBeUndefined();
  });

  it('stores the JSON answer with the TTL in milliseconds', async () => {
    const { calls, service: redis } = redisDouble({ answer: '0' });
    const cache = new ResponseCacheService(redis, configWith('15000'));

    await cache.set('u1', 'ADMIN', '/api/assets', [{ id: 1 }]);

    expect(calls).toHaveLength(1);
    expect(calls[0].keys[0]).toBe('af:rcache:{u1}:ver');
    expect(calls[0].args).toEqual([JSON.stringify([{ id: 1 }]), 15_000]);
  });

  it('skips empty and oversized answers', async () => {
    const { calls, service: redis } = redisDouble({ answer: '0' });
    const cache = new ResponseCacheService(redis, configWith(undefined));

    await cache.set('u1', 'ADMIN', '/api/x', undefined);
    await cache.set('u1', 'ADMIN', '/api/x', null);
    await cache.set('u1', 'ADMIN', '/api/x', 'x'.repeat(RESPONSE_CACHE_MAX_BYTES + 1));

    expect(calls).toHaveLength(0);
  });

  it('invalidates by bumping the user version, with an expiry', async () => {
    const { calls, service: redis } = redisDouble({ answer: 1 });
    const cache = new ResponseCacheService(redis, configWith(undefined));

    await cache.invalidate('u1');

    expect(calls).toHaveLength(1);
    expect(calls[0].keys).toEqual(['af:rcache:{u1}:ver']);
    expect(calls[0].args).toEqual([86_400]);
  });
});
