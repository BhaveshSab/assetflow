# Test 6 - k6 load and capacity

Status: **NOT RUN**.

## What is missing

- No k6 on this machine.
- No disposable staging host. Production (`13.55.90.25`) was not load tested.
- No separate load-generator machine.
- No way to add swap or read `dmesg` on the target host.
- No live Prometheus/Grafana access for resource screenshots.

## What exists in the repo

- `infra/scripts/k6-load.js` and `infra/scripts/k6-test.sh` (existing load test).
- `.github/workflows/perf.yml` (manual k6 workflow on a disposable runner with
  throwaway PostgreSQL and Redis; one account per virtual user).
- CI job `API load regression (k6, isolated database)` in `ci.yml`; the previous
  run `50595267579` passed it.

## Measured numbers from this run

None. No requests/s, p95 latency, error rate, bottleneck or capacity number was
measured. Values in `docs/results` and `README.md` were produced earlier and are
not part of this test run.

## How to run it (needs staging host + separate k6 machine)

1. Before the run, add swap if needed, record `free -m`, and check `dmesg` for
   OOM kills.
2. Delete the production 300 req/minute limit from the test environment or seed
   many test accounts (state which method was used in the report).
3. Write the traffic mix (mostly reads, some bookings and allocations) with the
   `ramping-arrival-rate` executor: 10, 20, 40, 80 requests/s, 2 minutes each.
4. Run smoke (1-2 users, 1 minute), the ramp, a 30-minute soak at 60% of the
   highest passing rate, and a spike (5x for 1 minute, then back).
5. Pass: error rate under 1%, p95 under 500 ms.
6. Save raw output with `k6 run --out json=...`, keep Grafana screenshots, and
   report the first resource to run out. Do not count the executor's pacing as
   capacity.
