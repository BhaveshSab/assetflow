import { EventEmitter } from 'node:events';

import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

import { RedisService } from './redis.service';

jest.mock('ioredis', () => {
  const { EventEmitter: Emitter } = jest.requireActual('node:events') as {
    EventEmitter: typeof EventEmitter;
  };
  return {
    __esModule: true,
    default: jest.fn().mockImplementation(() => {
      const client = new Emitter() as EventEmitter & {
        status: string;
        connect: jest.Mock;
        eval: jest.Mock;
        del: jest.Mock;
        quit: jest.Mock;
        disconnect: jest.Mock;
      };
      client.status = 'wait';
      client.connect = jest.fn(() => {
        client.status = 'connecting';
        return Promise.resolve();
      });
      client.eval = jest.fn(async () => ['1', '{"a":1}']);
      client.del = jest.fn(async () => 1);
      client.quit = jest.fn(async () => 'OK');
      client.disconnect = jest.fn();
      return client;
    }),
  };
});

type FakeClient = EventEmitter & {
  status: string;
  connect: jest.Mock;
  eval: jest.Mock;
  del: jest.Mock;
};

function configWith(url: string | undefined): ConfigService {
  return { get: () => url } as unknown as ConfigService;
}

function createdClient(): FakeClient {
  const mock = Redis as unknown as jest.Mock;
  return mock.mock.results[mock.mock.results.length - 1].value as FakeClient;
}

describe('RedisService', () => {
  beforeEach(() => {
    (Redis as unknown as jest.Mock).mockClear();
  });

  it('stays inert without REDIS_URL', async () => {
    const redis = new RedisService(configWith(undefined));

    expect(redis.enabled).toBe(false);
    await expect(redis.eval('return 1', [], [])).resolves.toBeNull();
    await expect(redis.del('k')).resolves.toBe(false);
    expect(Redis).not.toHaveBeenCalled();
  });

  it('starts connecting as soon as the client is created', () => {
    const redis = new RedisService(configWith('redis://localhost:6379'));

    redis.getClient();

    expect(createdClient().connect).toHaveBeenCalledTimes(1);
  });

  it('waits for a connecting client instead of failing the first command', async () => {
    const redis = new RedisService(configWith('redis://localhost:6379'));

    const pending = redis.eval('return 1', [], []);
    const client = createdClient();
    expect(client.eval).not.toHaveBeenCalled();

    client.status = 'ready';
    client.emit('ready');

    await expect(pending).resolves.toEqual(['1', '{"a":1}']);
    expect(redis.degraded).toBe(false);
  });

  it('returns null and reports degraded when the connection fails', async () => {
    const redis = new RedisService(configWith('redis://localhost:6379'));

    const pending = redis.eval('return 1', [], []);
    const client = createdClient();
    client.emit('error', new Error('connect ECONNREFUSED'));

    await expect(pending).resolves.toBeNull();
    expect(redis.degraded).toBe(true);
    expect(redis.error).toBe('connect ECONNREFUSED');
  });

  it('does not wait again while Redis is known to be down', async () => {
    const redis = new RedisService(configWith('redis://localhost:6379'));

    const first = redis.eval('return 1', [], []);
    const client = createdClient();
    client.emit('error', new Error('down'));
    await first;

    client.status = 'reconnecting';
    client.eval.mockRejectedValueOnce(new Error('Stream isn\'t writeable'));

    const started = Date.now();
    await expect(redis.eval('return 1', [], [])).resolves.toBeNull();
    expect(Date.now() - started).toBeLessThan(150);
  });

  it('clears the degraded state once Redis is ready again', async () => {
    const redis = new RedisService(configWith('redis://localhost:6379'));

    const first = redis.eval('return 1', [], []);
    const client = createdClient();
    client.emit('error', new Error('down'));
    await first;
    expect(redis.degraded).toBe(true);

    client.status = 'ready';
    client.emit('ready');
    expect(redis.degraded).toBe(false);
  });
});
