# Test 2 - Backup restore and backup-failure alert

Status: **NOT RUN**.

## What is missing

- No Docker on this machine, so the throwaway PostgreSQL container in
  `infra/scripts/restore-verify.sh` cannot start.
- No AWS credentials to list or download the S3 backups.
- No Telegram bot token or chat ID to confirm a delivered alert.
- No staging host to run `backup.sh` with a wrong bucket or credentials.

## What exists in the repo

- `infra/scripts/backup.sh`: dump, SHA-256, upload, byte-for-byte remote check,
  metric only after a verified upload.
- `infra/scripts/restore-verify.sh`: isolated restore into an owned throwaway
  database, integrity, table presence and row counts, migrations, invariants.
- Alert rule `BackupTooOld` in `infra/prometheus/rules/assetflow.yml`.
- `infra/scripts/trigger-alerts.sh backup`: synthetic delivery test to Telegram.

## Measured numbers from this run

None. No restore was executed. No database size, restore time, row count or
alert delivery time was measured.

## How to run it (needs Docker, S3 access and Telegram test credentials)

1. Run `infra/scripts/restore-verify.sh --from-s3-latest` on the staging host.
   Keep its raw log and the elapsed line it prints.
2. Compare before/after row counts for `User`, `Asset`, `Booking`, `Allocation`
   and spot-check a few known records.
3. Run `S3_BUCKET=assetflow-backups-does-not-exist infra/scripts/backup.sh`
   (or wrong credentials). Confirm exit is non-zero, the local copies stay,
   and a Telegram alert arrives. Record the time from failure to message.
4. Restore the correct `S3_BUCKET` value and run the backup again.
