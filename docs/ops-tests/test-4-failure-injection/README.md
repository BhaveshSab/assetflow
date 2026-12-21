# Test 4 - Failure injection

Status: **PARTIAL** (run 2026-12-21 on disposable staging; reboot step skipped).

## Measured

| Fault | Alert | Time to fire | Telegram | Recovery |
|-------|-------|--------------|----------|----------|
| Postgres stopped 2 m | PostgresDown | 2 m | 15 to 16 | health 200 after 10 s |
| Redis stopped 5 m | ThrottleStoreDegraded | never | — | health stayed 200 |
| API SIGKILL x3 | none | — | — | did not restart |
| Container OOM | ContainerOomKilled | ~1 m | — | container stayed up, health 200 |
| Disk 88% | HostDiskAlmostFull | 5 m | 17 to 19 | — |
| Disk 96% | HostDiskFull | 1 m | 19 to 20 | file removed, back to 50% |

## Defects found

1. **API does not restart after SIGKILL.** `restart: unless-stopped` is set and
   `RestartCount=0`, exit 137, health 502 for 20+ minutes. Only
   `docker compose start api` brought it back.
2. **`assetflow_throttle_store_degraded` is never set.** The gauge is declared
   in `metrics.service.ts` but no code assigns it, so it stays 0 and
   `ThrottleStoreDegraded` can never fire. The API does fall back correctly
   (health 200, Redis warning logged), but the alert is dead.

## Evidence

`test4-run.log`, `test4b-run.log`, `test4b-end.txt`, `test4-*.txt` timestamps.
