import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { defer, from, mergeMap, Observable, of, switchMap, tap } from 'rxjs';

import type { AuthUser } from '../../auth/jwt.strategy';
import { ResponseCacheService } from './response-cache.service';

/**
 * Routes that must never be served from the cache:
 *  - health/metrics are probes and are scraped live,
 *  - auth answers depend on the credential, not on a cached body,
 *  - CSV exports and attachment URLs are one-off / short-lived.
 */
const NEVER_CACHE = [
  '/api/health',
  '/api/metrics',
  '/api/auth',
  '/api/reports/export',
  '/api/attachments',
];

type CachedRequest = Request & { user?: AuthUser };

/**
 * Serves repeated GETs from {@link ResponseCacheService} and invalidates the
 * user's cache after any successful write.
 *
 * Only authenticated GETs are cached; public routes and excluded prefixes
 * pass straight through. Responses carry `x-cache: HIT|MISS` so a cache hit
 * is visible from the browser's network tab.
 */
@Injectable()
export class ResponseCacheInterceptor implements NestInterceptor {
  constructor(private readonly cache: ResponseCacheService) {}

  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<unknown> {
    if (context.getType() !== 'http' || !this.cache.enabled) {
      return next.handle();
    }

    const http = context.switchToHttp();
    const req = http.getRequest<CachedRequest>();
    const res = http.getResponse<Response>();
    const user = req.user;
    // Public routes have no user and nothing user-specific to protect.
    if (!user?.id) return next.handle();

    const method = req.method.toUpperCase();
    const url = req.originalUrl || req.url;

    if (method === 'GET') {
      if (NEVER_CACHE.some((prefix) => url.startsWith(prefix))) {
        return next.handle();
      }

      return defer(() => from(this.cache.get(user.id, user.role, url))).pipe(
        switchMap((cached) => {
          if (cached !== undefined) {
            res.setHeader('x-cache', 'HIT');
            return of(cached);
          }
          return next.handle().pipe(
            tap((data) => {
              res.setHeader('x-cache', 'MISS');
              if (data !== undefined) {
                void this.cache
                  .set(user.id, user.role, url, data)
                  .catch(() => undefined);
              }
            }),
          );
        }),
      );
    }

    // A write that succeeds invalidates the user's cached reads *before* the
    // response is sent, so an immediate re-fetch can never see the old answer.
    // A failed write throws past `mergeMap` and leaves the cache untouched.
    return next.handle().pipe(
      mergeMap(async (data) => {
        await this.cache.invalidate(user.id).catch(() => undefined);
        return data;
      }),
    );
  }
}
