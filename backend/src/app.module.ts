import {
  MiddlewareConsumer,
  Module,
  NestModule,
  RequestMethod,
} from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AttachmentsModule } from './attachments/attachments.module';
import { ImportsModule } from './imports/imports.module';
import { TracingInterceptor } from './telemetry/tracing.interceptor';
import { DatabaseExceptionFilter } from './common/filters/database-exception.filter';
import { APP_FILTER, APP_INTERCEPTOR, APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';

import { AppController } from './app.controller';
import { ActivityModule } from './activity/activity.module';
import { JobsModule } from './jobs/jobs.module';
import { MailModule } from './mail/mail.module';
import { AllocationsModule } from './allocations/allocations.module';
import { AssetsModule } from './assets/assets.module';
import { AuditsModule } from './audits/audits.module';
import { AuthModule } from './auth/auth.module';
import { BookingsModule } from './bookings/bookings.module';
import { StartupGuard } from './common/guards/startup.guard';
import { RequestContextMiddleware } from './common/http/request-context.middleware';
import { ResponseCacheInterceptor } from './common/cache/response-cache.interceptor';
import { ResponseCacheModule } from './common/cache/response-cache.module';
import { RedisModule } from './common/redis/redis.module';
import { RedisThrottlerStorage } from './common/rate-limit/redis-throttler.storage';
import { UserThrottlerGuard } from './common/rate-limit/user-throttler.guard';
import { AppService } from './app.service';
import { HealthModule } from './health/health.module';
import { safeValidateEnv } from './config/env.validation';
import { MaintenanceModule } from './maintenance/maintenance.module';
import { MetricsModule } from './metrics/metrics.module';
import { NotificationsModule } from './notifications/notifications.module';
import { OrgModule } from './org/org.module';
import { PrismaModule } from './prisma/prisma.module';
import { ReportsModule } from './reports/reports.module';

@Module({
  imports: [
    // Loads .env, validates it and makes ConfigService available everywhere.
    // The validator never throws: an unusable variable is reported through
    // `startupStatus` (see StartupGuard + GET /api/health) instead of
    // killing the process during import.
    ConfigModule.forRoot({ isGlobal: true, validate: safeValidateEnv }),
    PrismaModule,
    // The optional shared store for the rate-limit counters (Redis).
    RedisModule,
    // Short-lived Redis cache for authenticated GET answers (invalidated on
    // writes) so switching tabs does not re-query the API every time.
    ResponseCacheModule,
    // Prometheus metrics (GET /api/metrics, disabled unless enabled).
    MetricsModule,
    // Global per-IP rate limiting. Configured through the environment so a
    // deployment (or the test-suite) can tune it without a code change.
    ThrottlerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService, RedisThrottlerStorage],
      useFactory: (config: ConfigService, storage: RedisThrottlerStorage) => {
        const ttl = config.get<number>('THROTTLE_TTL') ?? 60_000;
        return {
          throttlers: [
            {
              name: 'default',
              ttl,
              limit: config.get<number>('THROTTLE_LIMIT') ?? 300,
              // `blockDuration` is what actually produces the 429: with `0`
              // the memory store only counts and the Redis script never
              // writes a block key, so the limit is never enforced.
              blockDuration:
                config.get<number>('THROTTLE_BLOCK_MS') ?? ttl ?? 60_000,
            },
          ],
          // The counters are shared through Redis when `REDIS_URL` is set;
          // the storage falls back to the in-process counters when it is not.
          storage,
        };
      },
    }),
    // Cross-cutting, @Global — available to every feature module.
    ActivityModule,
    // Outgoing mail (password reset). Global so AuthService can inject it.
    MailModule,
    NotificationsModule,
    AuthModule,
    // Feature modules.
    OrgModule, // #3 Organization setup
    AttachmentsModule,
    ImportsModule,
    AssetsModule, // #4 Asset registration & directory
    AllocationsModule, // #5 Allocation & transfer
    JobsModule,
    BookingsModule, // #6 Resource booking
    MaintenanceModule, // #7 Maintenance
    AuditsModule, // #8 Audit cycles
    ReportsModule, // #2 + #9 Dashboard & reports
    HealthModule, // public health endpoint (GET /api/health)
  ],
  controllers: [AppController],
  providers: [
    AppService,
    { provide: APP_FILTER, useClass: DatabaseExceptionFilter },
    { provide: APP_INTERCEPTOR, useClass: TracingInterceptor },
    // Serves repeated GETs from Redis and invalidates them after any write.
    { provide: APP_INTERCEPTOR, useClass: ResponseCacheInterceptor },
    // Registered as a global guard so *every* route is rate limited — the
    // per-route JWT/RBAC guards still run afterwards.
    //
    // `UserThrottlerGuard` counts per authenticated user and falls back to the
    // client IP for anonymous requests: behind one NAT (or with a load test)
    // an IP-only bucket is shared by everybody, which is neither fair to users
    // nor measurable.
    { provide: APP_GUARD, useClass: UserThrottlerGuard },
    // …and a second global guard that turns an invalid environment into a
    // readable 503 instead of an unreadable crash.
    { provide: APP_GUARD, useClass: StartupGuard },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    // Every request gets an id, is measured and produces one JSON log line.
    consumer
      .apply(RequestContextMiddleware)
      .exclude({ path: 'health', method: RequestMethod.GET })
      .forRoutes('*');
  }
}
