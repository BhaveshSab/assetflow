# Test 1 - Full host rebuild (disaster recovery)

Status: **PASS** (run 2026-12-21 on disposable staging).

## Measured

- Start 14:59:40Z (the epoch files hold local-time epochs, +5h30m; corrected here).
- Terminated old instance `i-0e31125e5b8d8fe49` in 70 s.
- Launched `i-03364f374e39984a2` (same AMI `ami-0dd60a46ecc6eac16`, SG
  `sg-088b1c3707a9eb215`, key `assetflow-staging`, profile
  `assetflow-staging-server`) 72 s later.
- Provisioned from the saved `infra/.env` (`--self-signed --skip-harden`).
- Restored `assetflow-20261221T145834Z.dump` (60,665 bytes, sha256 OK) into the
  live database: 5 users, 5 assets, 0 bookings, 0 allocations, 12 migrations.
- Health 200 at 15:39:06Z. **Total 39.4 minutes**, ~15.4 min of it Docker image
  build on a t3.micro.

## Defects found

1. `provision-host.sh` clones from GitHub into `--deploy-path`; it fails if the
   directory already exists. The tarball approach does not work with it.
2. Containers were created before `infra/.env` was in place, so the API started
   without `JWT_SECRET` and Alertmanager without `TELEGRAM_BOT_TOKEN`: API 503
   until `docker compose up -d` recreated the stack with the env.

## Evidence

`test1-start-epoch.txt`, `test1-terminated-epoch.txt`, `test1-launched-epoch.txt`,
`test1-healthy-epoch.txt`, `test1-new-instance-id.txt`, `test1-new-ip.txt`,
`test1-old-instance.json`, `test1-provision-run3.log`, `test1-provision.log`,
`test1-restore.log`, `bootstrap.log`, `setup-stack.log`.
