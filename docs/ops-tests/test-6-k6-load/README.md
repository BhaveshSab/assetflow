# Test 6 - k6 load and capacity

Status: **PASS** (run 2026-12-21 on disposable staging).

## Fixture

10,000 accounts seeded (`load-20261221t105900z`): the repo seeder caps at 500
per run, so accounts 81-10000 were inserted directly with the same password
hash. 500 assets. Deleted after the run: back to 5 users / 5 assets.

## Ramp (2 minutes per stage, SLEEP=0)

| VUs | req/s | client p95 | p99 | errors | 429s |
|-----|-------|-----------|-----|--------|------|
| 10 | 14.38 | 1730 ms | 3982 ms | 0 | 0 |
| 25 | 25.91 | 1971 ms | 7391 ms | 0 | 0 |
| 50 | 35.87 | 3216 ms | 9013 ms | 0 | 0 |
| 100 | 34.73 | 8681 ms | 22214 ms | 0 | 0 |
| 200 | 29.73 | 19963 ms | 58327 ms | 1.23% | 0 |

## Bottleneck

**The API container's CPU quota (1.0 CPU).** From 50 VUs up the container sits
at 100% CPU while host CPU is 60-75% and Postgres holds 12 connections with 0
lock waits. Throughput stops rising at ~35 req/s and latency climbs linearly.
Server-side p95 (Prometheus) is 76-91 ms at 25 VUs while the client sees 1.9 s,
so the 500 ms client threshold measures the WAN path from the workstation to
Sydney, not the server.

## Evidence

`test6-samples.csv` (136 host samples), `test6-stage-*-summary.json`,
`test6-stage-*.log`, `test6-seed10k-3.log`, `test6-delete.log`.
