# Test 3 - Deploy safety

Status: **NOT RUN live** (static review and unit tests only).

## What is missing for the live test

- No SSH private key for the EC2 host, so no deploy can be run against a
  disposable instance.
- No Docker and no staging host, so a health-check failure, bad migration,
  missing environment variable, request loop, and repeat deploy could not be
  exercised end to end.
- Production was not used for these fault injections.

## What was checked from the repo

- `infra/scripts/deploy.sh` records the running image, pulls the image, runs
  `migrate` with stdin closed, starts the new API, requires a literal HTTP 200
  from `/api/health/ready`, and restores the previous image on failure (exit 1).
- `README.md` and `docs/DEPLOY_RECOVERY.md` state a previously measured rollback
  time of 48 s. That number is from an earlier run and is **not** a result of
  this test.

## Raw logs in this folder

- `infra-unit-tests.log`: local Windows run of
  `python -m unittest discover -s infra/tests -p 'test_*.py' -v`
  with Python 3.12. Result: `Ran 507 tests ... FAILED (failures=50, errors=43,
  skipped=2)`. The failures come from the Windows environment (no POSIX
  executable bits, `python3` stub, `/tmp` and `chmod` behaviour, stubbed bash
  scripts). This local run is **not** evidence that the unit tests fail on Linux.
- The Linux CI run `50595267579` for commit `8d1f5ae` passed all jobs. Its
  summary is in `../test-8-cicd-gates/ci-run-50595267579-summary.log`.
- The unit test that checks deploy pinning and rollback logic is in
  `infra/tests/test_deploy_pin.py`, which could not be imported in this Windows
  environment (`ERROR: test_deploy_pin (unittest.loader._FailedTest...)`).

## Measured numbers from this run

None for rollback time, failed-request count, downtime percentage, or
idempotency. No deploy was made.

## How to run it (needs a disposable host with SSH)

1. Deploy a known-good image, then deploy an image whose health check fails.
   Time from start to the previous healthy image serving again.
2. Deploy with a migration that fails, and with a required env var removed.
   Confirm the workflow exits non-zero and the old API stays healthy.
3. Start a request loop (5 requests/s) during a normal deploy and count
   non-2xx/3xx responses and connection errors.
4. Deploy the same commit twice; confirm the second run changes no container
   image ID and no schema state.
