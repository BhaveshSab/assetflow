# Test 9 - Cost and cleanup

Status: **NOT RUN** (no AWS access).

## What is missing

- No AWS CLI and no AWS credentials in this session.
- No access to the AWS console or billing view.
- No test resources were created by this run, so there is nothing to list
  before or after.

## Static review of cleanup code

- `infra/capacity-run/launch-instance.sh`: root volume
  `DeleteOnTermination=true`; tags instance, volume and network interface with
  the run id.
- `infra/capacity-run/launch-once.sh`: root volume `DeleteOnTermination=true`.
- `infra/capacity-run/deadline-guard.sh`: on deadline or invalid deadline it
  calls `/sbin/shutdown -h now`; the instance is launched with
  `InstanceInitiatedShutdownBehavior=terminate`, so the instance and root volume
  are removed.
- `infra/capacity-run/operator-watchdog.sh` and `supervise-run.sh`: terminate
  the run instance by id; the watchdog re-checks the run id before acting.
- `infra/capacity-run/inventory-sweep.sh`: counts instances, volumes, security
  groups and addresses tagged with the run id; fails loudly on an AWS error.
- `infra/capacity-run/ingress.sh`: adds one security-group rule and revokes it
  by rule id.
- Tests for these behaviours exist under `infra/tests/` (for example
  `test_capacity_run_bootstrap_contracts.py`, `test_capacity_orchestration.py`).
  In the local Windows run many of these tests failed or errored from the
  Windows environment (see Test 3 log); the Linux CI run `50595267579` passed.

## Not verified

- No before/after AWS resource listing.
- No check that S3 test objects are deleted (cleanup code in
  `capacity-run` was not found to delete S3 objects).
- No billing check. No claim can be made that no test resource is running.
