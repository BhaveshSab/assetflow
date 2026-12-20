# AssetFlow DevOps test report

Date: 2026-12-20
Environment: Windows workstation, Git Bash, Node 26, Python 3.12 (from the
audit-copilot venv). No Docker, no AWS CLI or credentials, no SSH private key,
no k6, no nmap. The only live host is production and was not changed or
scanned. No push was made.

This report separates what was measured in this run from what was not. Any
test that could not run is listed as NOT RUN with the missing requirement.

## 1. Test results

| Test | What was done | Result | Measured numbers | Pass/Fail |
|------|---------------|--------|------------------|-----------|
| 1. Host rebuild | Nothing; no AWS or SSH access | NOT RUN | none | Not run |
| 2. Backup restore + alert | Nothing; no Docker, S3 or Telegram access | NOT RUN | none | Not run |
| 3. Deploy safety | Reviewed `deploy.sh` rollback path; ran local Python unit tests on Windows | NOT RUN live; local unit run failed from Windows environment | local: 507 tests, 50 failures, 43 errors, 2 skipped | Not run |
| 4. Failure injection | Static review of restart policies and alert rules | NOT RUN | none | Not run |
| 5. Monitoring and alerting | Counted rules; ran promtool 2.54.1 check config and test rules | PARTIAL: rule evaluation passed; live alerts not run | 18 rules; config valid; 2 rule test files SUCCESS | Partial |
| 6. k6 load and capacity | Nothing; no k6 or staging host | NOT RUN | none | Not run |
| 7. Security and network | Compose port parse, Nginx config review, secret scan, Trivy fs scan; added Trivy image scan job to CI | PARTIAL: static scans done; live scan not run | 5 published ports; 43 backend + 11 frontend package findings; 1 Dockerfile misconfig | Partial |
| 8. CI/CD gates | Local lint, typecheck, unit tests; broke lint and a test on purpose; checked workflow triggers | PARTIAL; found Deploy is not gated by CI | frontend 114 tests pass, backend 123 tests pass; lint break exit 1; test break exit 1 | Partial (gate defect) |
| 9. Cost and cleanup | Static review of cleanup scripts only | NOT RUN | none | Not run |

Summary: **0 tests passed fully, 0 failed on live behaviour, 3 partial, 6 not
run.** The two partial tests with a clear failure signal are Test 8 (Deploy is
not blocked by CI) and Test 7 (open HIGH/CRITICAL dependency findings and a
root Nginx image).

## 2. Bottlenecks, defects and fixes

1. **Real database credential in working tree (`infra/.env.example`)**.
   Finding: the uncommitted file contains a real Neon URL and non-placeholder
   Telegram and JWT values. It is not in git history for the Neon host
   (`test-7-security-network/secret-scan-git-history.log`). This was not
   changed in this run; the working tree was left as found.
   Fix: restore the placeholder text from `HEAD`, rotate the Neon password,
   then update the EC2 `infra/.env` and the Vercel `DATABASE_URL`.
2. **Deploy is not gated on CI**. `deploy.yml` triggers directly on `push` to
   `main` in parallel with `ci.yml`; it has no `needs:` or `workflow_run`
   dependency. A red lint/test on `main` does not block deployment.
   Fix (not applied): either trigger Deploy with `workflow_run` on a successful
   CI conclusion, or make CI checks required branch-protection checks before
   merge to `main`.
3. **Vulnerable dependencies reported by Trivy**. 43 findings in the backend
   lockfile (1 CRITICAL: `proxy-addr` CVE-2026-90711; 16 HIGH) and 11 in the
   frontend lockfile (5 HIGH). Fix applied: added a `security` job to `ci.yml`
   that builds the API image and runs Trivy (HIGH/CRITICAL, report only).
   Fix next: update the listed packages and base images, then set `exit-code: 1`.
4. **Nginx image runs as root**. Trivy DS-0002 (HIGH) on
   `infra/docker/Dockerfile.nginx`. Fix next: use the non-root Nginx image or
   add a `USER` line and move the certificate/port setup to a supported
   non-root configuration.
5. **No direct container-down alert**. Alert rules cover container OOM,
   restart loop, API restart, API probe failure and certificate expiry, but no
   rule watches a stopped container for every service. Fix next: add a rule
   for container state/running count if the stack must detect a single stopped
   service.
6. **S3 test-object cleanup not found in capacity-run scripts**. Fix next:
   confirm whether the capacity test writes to S3 and, if so, delete those
   objects after the run.
7. **Local Windows unit test failures are not a product result**. The Python
   suite depends on POSIX file modes, `/tmp`, shell stubs and `python3`; on
   this Windows machine 93 tests failed or errored. The same suite passed in
   the Linux CI run `50595267579` for commit `8d1f5ae` (summary log in
   `test-8-cicd-gates/`).

## 3. Tests that could not run and why

- Test 1: no AWS CLI or credentials, no EC2 SSH key, no disposable instance.
- Test 2: no Docker, no S3 access, no Telegram test credentials.
- Test 3: no disposable host or SSH key; no Docker for migration/health fault
  injection; production not used.
- Test 4: no staging host, Docker, or monitoring access; no safe disk to fill.
- Test 5 (live part): no staging stack, Telegram test chat, or Grafana access.
- Test 6: no k6, no staging host, no separate load machine, no swap/dmesg
  access; production not load tested.
- Test 7 (live part): no nmap; live TLS/certificate and image-layer scans need
  a staging host and Docker.
- Test 8 (remote part): no push allowed, so no GitHub Actions run was created
  for failure gates, clean cache or a pull request branch.
- Test 9: no AWS access to list resources before and after, and no billing
  view.

No test created any cloud resource, so there is nothing to clean up from this
run. Temporary tools (`promtool.exe`, `trivy.exe`, zip files) were downloaded
to the system temp folder and are removed at the end of the work.

## 4. Safe resume claims

Only claims with a proof file from this run:

| Measured claim | Proof file |
|----------------|------------|
| The alert rules file has 18 rules. | `test-5-monitoring-alerting/alert-rules-list.log` |
| `promtool check config` reports the Prometheus config is valid. | `test-5-monitoring-alerting/promtool-rules.log` |
| `promtool test rules` reports SUCCESS for both rule test files. | `test-5-monitoring-alerting/promtool-rules.log` |
| Compose publishes 5 ports: nginx 80/443 public, prometheus/alertmanager/grafana on 127.0.0.1; postgres and redis publish none; backend network is internal. | `test-7-security-network/published-ports.log` |
| Trivy 0.77.0 filesystem scan found 43 backend and 11 frontend package findings and 1 Dockerfile misconfiguration. | `test-7-security-network/trivy-fs-scan.log` |
| Frontend lint, typecheck and 114 unit tests pass locally. | `test-8-cicd-gates/local-frontend-gates.log` |
| Backend lint and 123 unit tests pass locally. | `test-8-cicd-gates/local-backend-gates.log` |
| A lint error and a failing test each make the local gate exit 1. | `test-8-cicd-gates/local-gate-break-probes.log` |
| Deploy workflow has no CI dependency and triggers on push to main. | `test-8-cicd-gates/deploy-ci-gate-static.log` |
| Linux CI run 50595267579 for commit 8d1f5ae passed all jobs. | `test-8-cicd-gates/ci-run-50595267579-summary.log` |
| The working tree contains a credential-shaped Neon connection string in `infra/.env.example`; it is not committed. | `test-7-security-network/secret-scan-working-tree.log`, `secret-scan-git-history.log` |

## 5. Must NOT be claimed

Do not claim any of these, because they were not measured in this run:

- Host rebuild time, manual step count, or DR recovery time.
- Backup restore time, database size, row counts, or that a backup restores
  correctly.
- That a failed backup sends a Telegram alert, or any alert delivery/resolve
  message.
- Rollback time, downtime percentage, failed-request count during deploy, or
  that a second deploy is idempotent.
- That containers restart by themselves, health recovery time, API
  degradation when Redis is down, reboot recovery, or that the disk alert
  fires.
- Live firing of any of the 18 rules, time to fire, or Grafana data/screenshots.
- Any k6 requests/s, p95 latency, error rate, capacity limit or first
  bottleneck.
- Open ports on the live public IP, live TLS/certificate status, certificate
  renewal success, no secrets in image layers, environment dumps or logs.
- That CI blocks Deploy on failure, that a clean-cache pipeline ran, or that a
  pull-request pipeline ran.
- That AWS cleanup removed every test resource, or that nothing is billing.
