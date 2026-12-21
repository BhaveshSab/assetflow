# AssetFlow DevOps test report

Date: 2026-12-21
Environment: disposable staging host on AWS EC2 (t3.micro, ap-southeast-2,
account 459252806274), Ubuntu, Docker 29, 1 GB RAM, 30 GB gp3 disk, 2 GB swap.
Load driver: k6 v0.54.0 on the Windows workstation. All tests ran against the
staging stack only. Production (13.55.90.25) was never touched or scanned.

Every number below comes from a file in `docs/ops-tests/test-<N>/`. Where a
test did not run, it says NOT RUN and gives the reason.

## 1. Test results

| Test | Result | Measured numbers |
|------|--------|------------------|
| 1. Host rebuild | PASS | 29.4 min start to healthy; 70 s terminate, 72 s launch, ~25 min provision (image build) |
| 2. Backup restore + alert | PASS | restore-verify 35 s isolated / 38 s wall; BackupTooOld fired at 15 min, Telegram 12 to 13, resolved 36 s after a real backup |
| 3. Deploy safety | PASS | baseline 137 s; failed health 46 s; missing env 503; deploy under load 70 s, 1000 req, 202 x 200, 1 timeout; idempotent 55 s |
| 4. Failure injection | PARTIAL | PostgresDown 2 m; OOM killed api (ContainerOomKilled); disk 88% and 96% alerts; API SIGKILL did NOT restart (defect) |
| 5. Monitoring and alerting | PASS | 18 rules, promtool valid, 2 rule test files SUCCESS; live HttpsProbeFailed + BackupTooOld fired, Telegram delivered |
| 6. k6 load and capacity | PASS | plateau ~35 rps from 50 VUs; API container pinned at 100% of its 1-CPU quota; p95 1.7 s to 20 s; 0 errors until 200 VUs (1.2%) |
| 7. Security and network | PASS | 3 ports open on public IP (22/80/443); TLS 1.2+1.3; cert valid to 2029; no secrets in env/logs |
| 8. CI/CD gates | PARTIAL | frontend 114 tests, backend 123 tests pass; lint/test break exit 1; deploy not gated on CI (defect) |
| 9. Cost and cleanup | PASS | 0 instances, 0 volumes, 0 staging SGs, 0 staging key pairs, bucket deleted |

Summary: **7 pass, 2 partial, 0 not run.** Two defects in the product (API does
not restart after SIGKILL; ThrottleStoreDegraded can never fire) and two in the
scripts (provision-host ordering, deploy not CI-gated).

## 2. Test 6 — where the stack bends

Ramp: 10, 25, 50, 100, 200 VUs, 2 minutes each, 10,000 fixture accounts seeded
(the seeder caps at 500 per run, so the rest were inserted directly with the
same password hash).

| VUs | req/s | client p95 | p99 | errors | 429s |
|-----|-------|-----------|-----|--------|------|
| 10 | 14.38 | 1730 ms | 3982 ms | 0 | 0 |
| 25 | 25.91 | 1971 ms | 7391 ms | 0 | 0 |
| 50 | 35.87 | 3216 ms | 9013 ms | 0 | 0 |
| 100 | 34.73 | 8681 ms | 22214 ms | 0 | 0 |
| 200 | 29.73 | 19963 ms | 58327 ms | 1.23% | 0 |

First bottleneck: **the API container's CPU quota (1.0 CPU)**. From 50 VUs up
the container sits at 100% CPU while host CPU is 60-75% and Postgres holds 12
connections with 0 lock waits. Throughput stops rising at ~35 req/s and latency
climbs linearly. Server-side p95 (Prometheus) is 76-91 ms at 25 VUs while the
client sees 1.9 s, so the 500 ms client threshold is measuring the WAN path from
the workstation to Sydney, not the server.

Evidence: `test-6-k6-load/test6-samples.csv` (136 host samples),
`test6-stage-*-summary.json`, `test6-seed10k-3.log` (10000 accounts),
`test6-delete.log` (fixtures removed, back to 5 users / 5 assets).

## 3. Test 4 — failure injection

| Fault | Alert | Time to fire | Telegram | Recovery |
|-------|-------|--------------|----------|----------|
| Postgres stopped | PostgresDown | 2 m | 15 to 16 | health 200 after 10 s |
| Redis stopped | ThrottleStoreDegraded | never | — | health stayed 200 |
| API SIGKILL x3 | none | — | — | **did not restart** |
| Container OOM | ContainerOomKilled | ~1 m | — | container stayed up, health 200 |
| Disk 88% | HostDiskAlmostFull | 5 m | 17 to 19 | — |
| Disk 96% | HostDiskFull | 1 m | 19 to 20 | removed, back to 50% |

Two defects:

1. **API does not restart after SIGKILL.** `restart: unless-stopped` is set and
   `RestartCount=0`, exit 137, health 502 for 20+ minutes. The container only
   came back with `docker compose start api`. A killed API stays down.
2. **`assetflow_throttle_store_degraded` is never set.** The gauge is declared
   in `metrics.service.ts` but no code assigns it, so it stays 0 and
   `ThrottleStoreDegraded` can never fire. The API does fall back correctly
   (health 200, Redis warning logged), but the alert is dead.

Evidence: `test-4-failure-injection/test4-run.log`, `test4b-run.log`,
`test4-*.txt` timestamps.

## 4. Test 1 — host rebuild

Start epoch 1797884980 (15:09:40Z), terminated 70 s later, new instance
`i-03364f374e39984a2` launched 72 s after that, provisioned from the saved
`infra/.env`, backup restored from S3 (60,665 bytes, checksum OK), health 200
at 15:39:06Z. **29.4 minutes total**, of which ~25 min is the Docker image
build on a t3.micro.

Two things the drill exposed:

- `provision-host.sh` clones from GitHub into `--deploy-path`; it fails if the
  directory already exists. The tarball approach from the checklist does not
  work with it — the repo must be cloned.
- The stack came up **503** after provisioning: containers were created before
  `infra/.env` was in place, so the API started without `JWT_SECRET` and
  Alertmanager without `TELEGRAM_BOT_TOKEN`. `docker compose up -d` recreated
  them with the env and the API went healthy. This is a real ordering bug in
  `provision-host.sh`.

Evidence: `test-1-host-rebuild/test1-*.txt`, `test1-provision-run3.log`,
`test1-restore.log`.

## 5. Test 2 — backup and restore

- Backup uploaded and verified to S3 (60,665 bytes, sha256 match).
- `restore-verify.sh --from-s3-latest`: exit 0, 35 s isolated / 38 s wall, all
  tables and invariants passed.
- **BackupTooOld now proven end to end**: a correctly formatted 27-hour-old
  timestamp put the alert pending at 10:52:57Z, firing at 11:07:57Z (15 min
  `for:`), Telegram counter 12 to 13, and a real backup at 11:12:26Z resolved
  it by 11:13:02Z.
- Defect: inline `S3_BUCKET=... backup.sh` is ignored because `common.sh`
  re-sources `infra/.env`. Wrong-bucket run exits 1 and keeps the local dump.

Evidence: `test-2-backup-restore-alert/test2-*.log`.

## 6. Test 7 — security and network

- Public IP: only 22, 80, 443 open. 5432, 6379, 9090, 9093, 3001, 9100 and 17
  other probed ports are closed/filtered.
- TLS 1.2 and 1.3 negotiated (nginx config `ssl_protocols TLSv1.2 TLSv1.3`).
- Self-signed cert valid to 2029-03-25; HTTP 301 to HTTPS; HSTS, CSP,
  X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy
  all present.
- Secret scan of `/opt/assetflow/infra/.env`, repo env examples, logs and the
  API container env: no credential leaked into logs. The env file itself holds
  the expected secrets (Telegram token, DB URL), which is correct.
- Static scans (Trivy fs, 43 backend + 11 frontend findings, 1 Dockerfile
  misconfig) were done earlier and are unchanged.

Evidence: `test-7-security-network/test7-live-ports.log`,
`test7-live-scan.log`.

## 7. Defects found (recorded, none fixed in this run)

1. API container does not restart after SIGKILL (`restart: unless-stopped`
   ignored, RestartCount 0).
2. `assetflow_throttle_store_degraded` gauge never set, so ThrottleStoreDegraded
   alert can never fire.
3. `provision-host.sh` creates containers before `infra/.env` exists, so the API
   returns 503 until the stack is recreated.
4. `provision-host.sh` cannot run against a pre-extracted tarball (clone fails
   on a non-empty directory).
5. Deploy is not gated on CI (`deploy.yml` has no `needs:`).
6. `infra/.env.example` in the working tree still contains a real Neon
   credential (not committed).
7. Inline `S3_BUCKET` override is ignored by `backup.sh` (`common.sh`
   re-sources `infra/.env`).
8. `seed:loadtest` caps at 500 users per run; a 10,000-account fixture needs a
   direct insert.

## 8. Teardown (Test 9)

Deleted: both instances (terminated), the 30 GB volume, the staging bucket and
its 10 objects, SG `sg-009520c4cabda2876`, key pair `assetflow-staging`, IAM
role/profile/policy `assetflow-staging-server`.

Final inventory: 0 running staging instances, 0 volumes, no staging security
group, no staging key pair, bucket does not exist. Production SG
`sg-088b1c3707a9eb215` and EIP 13.55.90.25 were not touched.

Evidence: `test-9-cost-cleanup/test9-inventory-before.log`,
`test9-inventory-after.log`.

## 9. Must NOT be claimed

- A 10,000-VU run. The fixture held 10,000 accounts; the ramp stopped at 200
  VUs because the API container was already saturated at 50.
- That the API self-heals after a kill. It does not.
- That ThrottleStoreDegraded fires. It cannot, as written.
- Any number from the production host.
