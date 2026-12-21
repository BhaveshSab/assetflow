# Handoff: AssetFlow DevOps tests 1-9 on disposable staging

Read this first, then read the whole `assetflow` project (README, `infra/`,
`docs/ops-tests/`, especially `STAGING-CHECKLIST.md` and `REPORT.md`) before
you run anything. GitHub repo: https://github.com/BhaveshSab/assetflow.git
(branch `main`, tested commit `bf36ec6702ca1b27110192414b85a79ef574b7ee`).

## 0. Hard rules
- Do not touch production data. Production host `13.55.90.25` /
  `i-0ff4690ec52d0dc01`, prod bucket `assetflow-backups-bhavesh-2026`. Do not
  scan or change them.
- Do not push. Do not leave cloud resources running when done (run Test 9
  teardown).
- If a test cannot run (missing access, credentials, memory), stop that test,
  say what is missing, continue with the next one.
- Keep secrets out of commits and chat. Commit only evidence.
- Use simple English (ASD-STE100).

## 1. Where things are saved (local workstation, Windows Git Bash)

Workspace root:
`C:/Users/bhave/.config/freebuff-desktop/local-projects/89c90064-82e7-47d8-be08-dded8dc038a2`
Repo: `.../assetflow` (git root). Temp tools: `/tmp/staging-tools`
(`C:/Users/bhave/AppData/Local/Temp/staging-tools`).

### PEM / SSH keys
- `/tmp/staging-tools/assetflow-staging.pem` — the working staging SSH private
  key (chmod 600). Matches AWS key pair `assetflow-staging`. USE THIS.
- `/tmp/staging-tools/known_hosts` — has the staging host entry.
- User's `Downloads/assetflow-key2.pem` does NOT match AWS. Do not use it.
- AWS key pair name in account: `assetflow-staging` (still exists until
  teardown).
- SSH: `ssh -o StrictHostKeyChecking=no -o UserKnownHostsFile=/tmp/staging-tools/known_hosts -o ConnectTimeout=15 -i /tmp/staging-tools/assetflow-staging.pem ubuntu@13.236.91.151`

### Environment files
- `C:/Users/bhave/.config/assetflow-staging.env` (chmod 644, 8 lines, no
  trailing newline). Contains AWS keys, region, pem path, prod bucket name,
  Telegram bot token + chat id `1846336118`, GHCR token. Structure:
  1. `AWS_REGION=...`
  2. `AWS_ACCESS_KEY_ID=...`
  3. `AWS_SECRET_ACCESS_KEY=...`
  4. `.pem-path=<path>` (literal key name ".pem-path")
  5. `assetflow-backups-bhavesh-2026` (bare prod bucket name, no `=`)
  6. `TELEGRAM_BOT_TOKEN=...`
  7. `TELEGRAM_CHAT_ID=1846336118`
  8. `ghp_...` (bare GHCR token, no `=`, read packages, user `BhaveshSab`)
  Load with `/tmp/staging-tools/env.sh` (defines `getv`, exports vars, sources
  state.env). GHCR token is read by `sed -n '8p'`.
- `/tmp/staging-tools/staging-infra.env` (chmod 600) — the host's
  `infra/.env`: Postgres user/password/db, DATABASE_URL, Redis password,
  JWT secret, CORS origins, S3 bucket/prefix, AWS region, Telegram bot
  token/chat id, Grafana admin, ports, jobs/attachments/OTEL. Copy to host as
  `/opt/assetflow/infra/.env`. Do not commit.
- `/tmp/staging-tools/state.env` — staging run id, SG ids, account, bucket,
  AMI, instance id, IP. Source this.
- `/tmp/staging-tools/env.tmpl` — template used to build staging-infra.env.
- On host: `/opt/assetflow/infra/.env` (live staging env, secrets).
- `assetflow/infra/.env.example` — WARNING: contains a real Neon credential
  and non-placeholder Telegram/JWT values in the working tree. Do NOT copy to
  staging. Restore placeholder text from HEAD, rotate the Neon password.
- `assetflow/.env.local` — frontend, `VITE_COPILOT_ENABLED=true`.
- `assetflow/.env.example` — frontend template.

### Tools
- AWS CLI v2: `C:/Users/bhave/AppData/Local/Programs/Amazon/AWSCLIV2/aws.exe`
  (v2.44.5). Or via `/tmp/staging-tools/aws/`.
- k6 v0.54.0: `/tmp/staging-tools/k6/k6-v0.54.0-windows-amd64/k6.exe`
- k6 zip: `/tmp/staging-tools/k6.zip`.
- `/tmp/staging-tools/assetflow.tgz` — tarball of the repo (used to copy to
  host). 4.3 MB.
- `/tmp/staging-tools/test2b.sh`, `test2c.sh`, `test3.sh`, `test3b.sh` —
  remote test scripts already run (keep for reference).
- `/tmp/staging-tools/provision-a.sh`, `userdata.sh`, `userdata2.sh`.
- `/tmp/staging-tools/install-aws.ps1`, `keyerr.txt`.
- On host: python3 available; node NOT on PATH.

### Evidence (raw)
- Local: `/tmp/staging-tools/evidence/` — bootstrap.log, provision-a.log,
  seed-and-counts.log, setup-stack.log, test2-part*.log, test3-run.log,
  test9-inventory-before.log.
- Host: `/home/ubuntu/evidence/` — test2-*.log, test3-*.log (full list in
  section 5).

## 2. Staging host state (live right now)
- Instance `i-0e31125e5b8d8fe49`, public IP `13.236.91.151`, AMI
  `ami-0dd60a46ecc6eac16` (ubuntu 26.04), security group `sg-088b1c3707a9eb215`
  (shared with prod, read-only; new SG `sg-009520c4cabda2876` exists but is
  unused and must be deleted in teardown), run id
  `staging-20261221T064526Z`, bucket `assetflow-staging-459252806274`,
  IAM role/profile `assetflow-staging-server`, key pair `assetflow-staging`,
  account `459252806274`, region `ap-southeast-2`.
- Stack healthy at `/opt/assetflow`, HEAD `bf36ec6...`, ubuntu 26.04, Docker 29,
  swap on, self-signed cert. Containers: api, nginx, grafana, postgres, prometheus,
  alertmanager, redis, blackbox, node-exporter, cadvisor, postgres-exporter — all
  Up/healthy.
- Seed: 5 users, 5 assets, 0 bookings, 0 allocations, 12 migrations. Admin login
  `admin@assetflow.com` / `password123`. Seed needed
  `SEED_ALLOW_PRODUCTION=1`.
- Fallback seed error logged in `setup-stack.log`.
- SSH works (key above). Host time UTC.
- AWS CLI on host: instance role gives S3 access to staging bucket only.
- Telegram: bot `AssetFlowAlertBot`, chat id `1846336118` (private chat with
  user). Direct sendMessage HTTP 200 confirmed. Alertmanager notified 12 times
  total (telegram integration).

### Useful aliases/commands on host
- `afc` = `docker compose --project-directory /opt/assetflow/infra -f /opt/assetflow/infra/docker-compose.yml`
- Health: `https://127.0.0.1/api/health/ready` (HTTP 80 also 200)
- Prometheus `http://127.0.0.1:9090`, Alertmanager `http://127.0.0.1:9093`,
  Grafana `http://127.0.0.1:3001`.
- SSH tunnels for browser access if needed.

### Known defects found (record in REPORT)
1. `infra/scripts/lib/common.sh` `init_script` re-sources `infra/.env`, so an
   inline env override like `S3_BUCKET=wrong backup.sh` is ignored. Wrong-bucket
   run exits 1, local dump + sha256 kept in `/home/ubuntu/backups-fail`.
2. Missing `infra/.env`: deploy pulls and starts API without env; API returns
   503 `JWT_SECRET must be set...`; deploy exits 1; rollback also runs without
   `.env`; health stays 503 until `.env` restored; heal deploy exit 0 in 61s.
3. Stale HTTPS probe target `https://3.107.83.86.sslip.io/api/health/ready` in
   `infra/prometheus/targets/https.yml` (default). Causes `HttpsProbeFailed`
   alert constantly.
4. Backup metric file `assetflow_backup_last_success_timestamp_seconds.prom` is
   malformed: value line is just `1797740194` with no metric name (test wrote
   only the number). Real `backup.sh` writes it correctly. So the BackupTooOld
   alert could not be exercised; the metric shows empty in Prometheus.
   Restore metric files are mode 600 (node-exporter may not read them) but the
   restore metric appeared; backup metric file is mode 664 but malformed.
5. `infra/.env.example` has a real Neon credential in the working tree (not
   committed). Rotate password, restore placeholders.
6. Deploy is not gated on CI (`deploy.yml` triggers on push to main in
   parallel with `ci.yml`, no `needs`).

## 3. Tests already done (with measured values)

### Test 3 — Deploy safety (DONE, all steps)
- Baseline deploy: exit 0, 137 s, image
  `sha256:613ddb1b6ca00d4e8574570e07f58beb063a18a1a3ecffcbec866afc3454a7ca`
  for `ghcr.io/bhaveshsab/assetflow-{api,migrate}:8d1f5aee...`.
- Failed health deploy: exit 1, 46 s, same image, health 200 (rollback target
  same image).
- Missing migration image: exit 1, health 200.
- Missing `.env`: exit 1, API 503, rollback no env, heal deploy 61 s health 200.
- Deploy under request loop: exit 0, 70 s, 1000 requests, 202 HTTP 200, 1
  curl timeout.
- Idempotency: second deploy exit 0, 55 s, image id same, migrations 12/12.
- Proof files on host: `test3-baseline-deploy.log`,
  `test3-failed-deploy.log`, `test3-missing-migration-image.log`,
  `test3-missing-env.log`, `test3-heal-after-missing-env.log`,
  `test3-deploy-under-load.log`, `test3-request-loop-summary.txt`,
  `test3-idempotency-summary.log`, `test3-second-deploy.log`,
  `test3b-run.log`.

### Test 2 — Backup restore + alert (MOSTLY DONE)
- Backup 1 & 2 uploaded and verified to S3 staging bucket.
- `restore-verify.sh --from-s3-latest`: exit 0, isolated 35 s (wall 38 s), all
  tables/invariants passed. Row counts 5/5/0/0 before and after. Spot-check
  emails same.
- Defect: inline `S3_BUCKET=... backup.sh` ignored (common.sh re-sources
  `.env`). Real failure test: wrong bucket exit 1, local dump+sha256 kept in
  `/home/ubuntu/backups-fail`; success metric unchanged.
- Telegram direct sendMessage HTTP 200. Alertmanager telegram notifications
  total 12, failed 0 (as of last check).
- Synthetic alert `trigger-alerts.sh backup` run at 07:15:43.
- BackupTooOld metric issue unresolved (malformed .prom from test artifact).
- Proof files: `test2-backup-1.log`, `test2-backup-2.log`,
  `test2-s3-listing.log`, `test2-counts-before/after.log`,
  `test2-spotcheck-before/after.log`, `test2-restore-verify.log`,
  `test2-failed-backup.log`, `test2-failed-backup-env.log`,
  `test2-trigger-synthetic.log`, `test2-rule-start.txt`,
  `test2-rule-start-epoch.txt`.

### Test 5 — Monitoring (PARTIAL, local only)
- `promtool check config` valid, 18 rules, 2 rule test files SUCCESS (proof in
  `docs/ops-tests/test-5-monitoring-alerting/`).
- Live: `HttpsProbeFailed` alert firing (stale target). BackupTooOld not
  testable due to malformed metric. Telegram delivery confirmed (counter 12).

### Test 7 — Security (PARTIAL, local only)
- Static: 5 published ports, Trivy fs scan 43 backend + 11 frontend + 1
  Dockerfile misconfig (proof in `docs/ops-tests/test-7-security-network/`).
- Live ports/TLS/secret scan on host: NOT done.

### Test 8 — CI/CD gates (PARTIAL, local only)
- Frontend 114 tests pass, backend 123 tests pass, lint breaks exit 1.
- CI run 50595267579 passed all jobs.
- Deploy not gated on CI (defect).

## 4. Tests still to do
1. Test 1 — Host rebuild (disaster recovery). NOT started. Manual sequence in
   STAGING-CHECKLIST.md section E Test 1. Needs: backup exists (yes), save
   `.env` off host, record start epoch, terminate instance, launch new tagged
   instance (AMI `ami-0dd60a46ecc6eac16`, subnet default, SG
   `sg-088b1c3707a9eb215`, key `assetflow-staging`, profile
   `assetflow-staging-server`), provision-host with secrets file
   `--self-signed --skip-harden`, restore verify, pg_restore into live DB,
   health, compute elapsed. Note `provision-host.sh` clones from GitHub; repo
   not pushed to a private match — use the tarball approach (Option 2) or
   push is not allowed. Untracked docs are not on host; copy tarball.
   `rebuild-drill.sh` refuses real run (needs `--dry-run`).
2. Test 4 — Failure injection. NOT started. Postgres down 2m, Redis down 5m,
   API SIGKILL x3, OOM, disk 85%/96% fallocate, optional reboot. Capture
   Prometheus rules, Alertmanager alerts, Telegram notification counters/logs.
   Rules: `PostgresDown` 2m, `ThrottleStoreDegraded` 5m,
   `HostDiskAlmostFull` 5m, `HostDiskFull` 1m. API container mem limit 512M.
3. Test 6 — k6 load. NOT started. Needs `seed:loadtest` 80 users/500 assets
   via migrate container with `LOADTEST_RUN_ID` (8-48 lowercase/digits/hyphens)
   and `LOADTEST_PASSWORD`; smoke 1m/2 VUs then stages 10/20/40/80 VUs 2m each;
   soak 30m at 60% highest passing; spike 5x 1m + base 1m; delete fixtures.
   Target `https://13.236.91.151` with `--insecure-skip-tls-verify`. Run from
   repo root with `infra/scripts/k6-load.js` and `--summary-export`. k6 binary
   path above.
4. Test 7 live — NOT started. Ports on live public IP, TLS/cert expiry,
   Trivy image scan (trivy may not be installed on host), secret scan of
   env/logs. Static part done.
5. Test 9 — Cost & cleanup / teardown. NOT started. Must delete all staging
   AWS resources: bucket objects + bucket, tagged instances, leftover SG
   `sg-009520c4cabda2876` (not prod SG), key pair, IAM role/profile/policy,
   verify inventory, capture before/after. Then update REPORT and copy
   evidence into repo; delete `.staging-remote*.sh` from repo; delete temp
   secrets/tools. This is the LAST step.
6. Resolve BackupTooOld metric test (optional, part of Test 2/5): write a
   correctly formatted old timestamp to the .prom file (with metric name) or
   wait 15m, then verify the alert fires and Telegram notifies and resolves.
7. Update `REPORT.md` with all measured values + proof files + not-run items,
   and per-test READMEs (currently say NOT RUN).

## 5. Evidence locations
- Host `/home/ubuntu/evidence/` (list as of last run):
  test2-alertmanager-synthetic.log, test2-am-config-check.log,
  test2-backup-1.log, test2-backup-2.log, test2-counts-after.log,
  test2-counts-before.log, test2-failed-backup-env.log, test2-failed-backup.log,
  test2-restore-verify.log, test2-rule-start-epoch.txt, test2-rule-start.txt,
  test2-s3-listing.log, test2-spotcheck-after.log, test2-spotcheck-before.log,
  test2-trigger-synthetic.log, test3-baseline-deploy.log,
  test3-deploy-under-load.log, test3-failed-deploy.log,
  test3-heal-after-missing-env.log, test3-idem-after.txt,
  test3-idem-before.txt, test3-idempotency-summary.log,
  test3-image-after-rollback.txt, test3-image-baseline.txt,
  test3-images-after.txt, test3-images-before.txt, test3-migrations-after.txt,
  test3-migrations-before.txt, test3-missing-env.log,
  test3-missing-migration-image.log, test3-request-loop-summary.txt,
  test3-request-loop.log, test3-second-deploy.log, test3b-run.log,
  test9-inventory-before.log.
- Local `/tmp/staging-tools/evidence/`: bootstrap.log, provision-a.log,
  seed-and-counts.log, setup-stack.log, test2-part1/2/3.log, test3-run.log,
  test9-inventory-before.log.
- Repo evidence dirs: `docs/ops-tests/test-{1..9}/` (READMEs mostly say NOT
  RUN; `test-3-deploy-safety/` has infra-unit-tests.log; `test-5` has
  alert-rules-list.log, promtool-rules.log; `test-7` has check-ports.mjs,
  published-ports.log, secret-scan*.log, trivy-fs-scan.log, secret-scan.sh;
  `test-8` has ci-run summary, deploy-ci-gate-static.log, local gate logs,
  local-gate-break-probes.log).

## 6. Important operational notes
- Tool command timeouts ~295 s even if larger set; use `nohup` remote scripts
  or background/poll for long runs.
- Remote privileged/test scripts: scp the script file, then
  `ssh 'bash /home/ubuntu/x.sh </dev/null'`. Heredoc over ssh loses lines when
  the child reads stdin.
- Seed requires `SEED_ALLOW_PRODUCTION=1` on host.
- `provision-host.sh` requires clone from GitHub; repo not pushed matching, so
  use tarball (`/tmp/assetflow.tgz`) via Option 2 in checklist B1.
- `restore-verify.sh` needs a preloaded migration image tagged with full 40-char
  SHA; never pulls. Preload `postgres:16.4-alpine` too.
- `deploy.sh` always pulls IMAGE and MIGRATE_IMAGE; needs GHCR login.
- `load-test.sh` stops after `--dry-run` and refuses to run; Test 6 uses k6
  directly.
- `rebuild-drill.sh` refuses teardown/rebuild unless `--dry-run`.
- `k6-load.js` uses constant-vus, not ramping-arrival-rate.
- Do not open ports 5432, 3001, 9090, 9093 to the public.
- Do not commit `.env`, tokens, passwords, keys. Commit only evidence.
- Delete temp files `.staging-remote-extract.sh`, `.staging-remote-setup.sh`
  from repo root before commit.
- `assetflow/infra/.env.example` has a real Neon credential in working tree;
  restore placeholders, rotate password.

## 7. How to verify current state quickly
```
SSHO="-o StrictHostKeyChecking=no -o UserKnownHostsFile=/tmp/staging-tools/known_hosts -o ConnectTimeout=15 -i /tmp/staging-tools/assetflow-staging.pem"
ssh $SSHO ubuntu@13.236.91.151 'docker ps --format "table {{.Names}}\t{{.Status}}"; echo "---"; git -C /opt/assetflow rev-parse HEAD'
```
Source env first on host: `set -a; . /opt/assetflow/infra/.env; set +a`.