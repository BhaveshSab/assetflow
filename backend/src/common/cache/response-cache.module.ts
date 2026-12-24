import { Global, Module } from '@nestjs/common';

import { ResponseCacheInterceptor } from './response-cache.interceptor';
import { ResponseCacheService } from './response-cache.service';

/**
 * The Redis-backed GET response cache.
 *
 * `@Global` so the interceptor (registered in `AppModule`) and the health
 * endpoint can inject the service without importing this module explicitly.
 */
@Global()
@Module({
  providers: [ResponseCacheService, ResponseCacheInterceptor],
  exports: [ResponseCacheService, ResponseCacheInterceptor],
})
export class ResponseCacheModule {}
