# Test 9 - Cost and cleanup

Status: **PASS** (run 2026-12-21; all staging resources deleted).

## Deleted

- Instances `i-0e31125e5b8d8fe49` and `i-03364f374e39984a2` (terminated).
- Volume `vol-05f9b3a27d7b25a20` (30 GB, gone with the instance).
- Staging bucket `assetflow-staging-459252806274` and its 10 objects.
- Security group `sg-009520c4cabda2876` (the unused staging SG).
- Key pair `assetflow-staging`.
- IAM role, instance profile and policy `assetflow-staging-server`.

## Final inventory

0 running staging instances, 0 volumes, no staging security group, no staging
key pair, bucket does not exist. Production SG `sg-088b1c3707a9eb215` and EIP
13.55.90.25 were not touched.

## Evidence

`test9-inventory-before.log`, `test9-inventory-after.log`.
