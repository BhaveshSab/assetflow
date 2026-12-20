# Test 4 - Failure injection

Status: **NOT RUN**.

## What is missing

- No staging host and no SSH key.
- No Docker on this machine, so containers cannot be stopped or killed.
- No Prometheus/Grafana/Alertmanager access to read alerts or screenshots.
- No safe test volume to fill and no access to the host disk.

## Static facts checked

- `infra/docker-compose.yml` sets `restart: unless-stopped` for api, postgres,
  redis, jobs-redis, worker, nginx, prometheus, alertmanager, grafana,
  node-exporter, cadvisor, blackbox and postgres-exporter.
- `migrate` has `restart: "no"` (one-shot job).
- `infra/prometheus/rules/assetflow.yml` has rules for API down, Postgres down,
  container OOM, container restart loop, API restarts, disk 85%/95%, and
  rate-limit store degraded. There is no alert that watches a single container
  state directly (for example "redis container stopped"); see the report.
- API code logs and falls back to a local sign-in limiter when Redis is
  unavailable (`backend/src/auth/auth-throttle.store.ts` and its unit tests).
  This was seen only in unit-test log output, not on a live stack.

## Measured numbers from this run

None. No restart time, health recovery time, alert time or user-visible error
was measured.
