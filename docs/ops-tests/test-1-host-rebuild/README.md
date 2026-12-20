# Test 1 - Full host rebuild (disaster recovery)

Status: **NOT RUN**.

## What is missing

- No AWS CLI and no AWS credentials on this machine.
- No SSH private key for EC2 (`DEPLOY_SSH_KEY` lives only in GitHub secrets).
- No permission to create or destroy an EC2 instance, and no access to the S3
  backup bucket.
- No staging host. Production (`13.55.90.25`) must not be destroyed or used.

## What exists in the repo

- `infra/scripts/rebuild-drill.sh` (teardown, rebuild, report phases).
- `infra/scripts/provision-host.sh` (idempotent host setup).
- `infra/scripts/restore-verify.sh` (restore check).
- `docs/DR_DRILL.md` and `docs/REBUILD_DRILL.md`.

## Measured numbers from this run

None. No rebuild was started, no cloud resource was created, and no number in
this folder is a rebuild time.

## How to run it (needs AWS credentials and a disposable host)

1. Run `infra/scripts/rebuild-drill.sh --phase teardown --allow-instance-id <id>`
   on the disposable host.
2. On a laptop with AWS access, run `infra/scripts/rebuild-drill.sh --phase rebuild --run <stamp>`.
3. Record: total wall time, each manual step, each failure and its fix.
4. Verify `/api/health/ready`, login, row counts against the pre-teardown counts,
   and Prometheus targets.
5. Clean up: confirm the drill instance is terminated and no volume or Elastic IP
   remains, then file any manual step into the runbook.
