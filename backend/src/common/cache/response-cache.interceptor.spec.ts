import { CallHandler, ExecutionContext } from '@nestjs/common';
import { lastValueFrom, of, throwError } from 'rxjs';

import { ResponseCacheInterceptor } from './response-cache.interceptor';
import { ResponseCacheService } from './response-cache.service';

type FakeRequest = {
  method: string;
  url: string;
  originalUrl?: string;
  user?: { id: string; role: string };
};

function contextFor(req: FakeRequest) {
  const headers = new Map<string, string>();
  const res = {
    setHeader: (name: string, value: string) => headers.set(name, value),
  };
  const ctx = {
    getType: () => 'http',
    switchToHttp: () => ({
      getRequest: () => req,
      getResponse: () => res,
    }),
  } as unknown as ExecutionContext;
  return { ctx, headers };
}

function cacheDouble(options: { enabled?: boolean; hit?: unknown } = {}) {
  const calls = { get: 0, set: [] as unknown[][], invalidate: [] as string[] };
  const service = {
    enabled: options.enabled ?? true,
    get: async () => {
      calls.get += 1;
      return options.hit;
    },
    set: async (...args: unknown[]) => {
      calls.set.push(args);
    },
    invalidate: async (userId: string) => {
      calls.invalidate.push(userId);
    },
  };
  return { calls, service: service as unknown as ResponseCacheService };
}

const ADMIN = { id: 'u1', role: 'ADMIN' };

describe('ResponseCacheInterceptor', () => {
  it('serves a cached GET without calling the controller', async () => {
    const { calls, service } = cacheDouble({ hit: { total: 3 } });
    const interceptor = new ResponseCacheInterceptor(service);
    const { ctx, headers } = contextFor({
      method: 'GET',
      url: '/api/reports/dashboard',
      user: ADMIN,
    });
    const next: CallHandler = {
      handle: () => {
        throw new Error('the controller must not run on a hit');
      },
    };

    const result = await lastValueFrom(interceptor.intercept(ctx, next));

    expect(result).toEqual({ total: 3 });
    expect(headers.get('x-cache')).toBe('HIT');
    expect(calls.get).toBe(1);
    expect(calls.set).toHaveLength(0);
  });

  it('calls the controller on a miss, marks it MISS and stores the answer', async () => {
    const { calls, service } = cacheDouble({ hit: undefined });
    const interceptor = new ResponseCacheInterceptor(service);
    const { ctx, headers } = contextFor({
      method: 'GET',
      url: '/api/assets?page=1',
      user: ADMIN,
    });
    const next: CallHandler = { handle: () => of({ items: [1, 2] }) };

    const result = await lastValueFrom(interceptor.intercept(ctx, next));

    expect(result).toEqual({ items: [1, 2] });
    expect(headers.get('x-cache')).toBe('MISS');
    expect(calls.set).toEqual([['u1', 'ADMIN', '/api/assets?page=1', { items: [1, 2] }]]);
  });

  it('does not store an empty (undefined) answer', async () => {
    const { calls, service } = cacheDouble({ hit: undefined });
    const interceptor = new ResponseCacheInterceptor(service);
    const { ctx } = contextFor({
      method: 'GET',
      url: '/api/assets',
      user: ADMIN,
    });

    await lastValueFrom(
      interceptor.intercept(ctx, { handle: () => of(undefined) }),
    );

    expect(calls.set).toHaveLength(0);
  });

  it('never caches public or excluded routes', async () => {
    for (const [req, label] of [
      [{ method: 'GET', url: '/api/assets' }, 'no user'],
      [
        { method: 'GET', url: '/api/health/ready', user: ADMIN },
        'health',
      ],
      [
        { method: 'GET', url: '/api/auth/me', user: ADMIN },
        'auth',
      ],
      [
        { method: 'GET', url: '/api/reports/export/assets.csv', user: ADMIN },
        'csv export',
      ],
    ] as [FakeRequest, string][]) {
      const { calls, service } = cacheDouble({ hit: { old: true } });
      const interceptor = new ResponseCacheInterceptor(service);
      const { ctx, headers } = contextFor(req);

      const result = await lastValueFrom(
        interceptor.intercept(ctx, { handle: () => of({ fresh: true }) }),
      );

      expect({ label, result }).toEqual({ label, result: { fresh: true } });
      expect(calls.get).toBe(0);
      expect(calls.set).toHaveLength(0);
      expect(headers.get('x-cache')).toBeUndefined();
    }
  });

  it('invalidates the user cache after a successful write', async () => {
    const { calls, service } = cacheDouble();
    const interceptor = new ResponseCacheInterceptor(service);
    const { ctx } = contextFor({
      method: 'POST',
      url: '/api/allocations',
      user: ADMIN,
    });

    const result = await lastValueFrom(
      interceptor.intercept(ctx, { handle: () => of({ id: 'a1' }) }),
    );

    expect(result).toEqual({ id: 'a1' });
    expect(calls.invalidate).toEqual(['u1']);
    expect(calls.get).toBe(0);
  });

  it('leaves the cache alone when a write fails', async () => {
    const { calls, service } = cacheDouble();
    const interceptor = new ResponseCacheInterceptor(service);
    const { ctx } = contextFor({
      method: 'PATCH',
      url: '/api/allocations/a1',
      user: ADMIN,
    });

    await expect(
      lastValueFrom(
        interceptor.intercept(ctx, {
          handle: () => throwError(() => new Error('nope')),
        }),
      ),
    ).rejects.toThrow('nope');
    expect(calls.invalidate).toHaveLength(0);
  });

  it('passes everything through when the cache is disabled', async () => {
    const { calls, service } = cacheDouble({ enabled: false, hit: { old: true } });
    const interceptor = new ResponseCacheInterceptor(service);
    const { ctx } = contextFor({
      method: 'GET',
      url: '/api/assets',
      user: ADMIN,
    });

    const result = await lastValueFrom(
      interceptor.intercept(ctx, { handle: () => of({ fresh: true }) }),
    );

    expect(result).toEqual({ fresh: true });
    expect(calls.get).toBe(0);
  });
});
