# Test 8 - CI/CD gates

Status: **PARTIAL** (local gates run; pipeline runs not possible).

## Done in this run (local, on Windows with Node 26)

- `local-frontend-gates.log`:
  - `npm run lint` -> exit 0
  - `npm run typecheck` -> exit 0
  - `npm test` -> 19 test files, 114 tests passed, exit 0
- `local-backend-gates.log`:
  - `eslint "{src,apps,libs,test}/**/*.ts"` (no fix) -> exit 0
  - `npm run test:unit` -> 18 suites, 123 tests passed, exit 0
- `local-gate-break-probes.log`: broke the gates on purpose with temporary
  probe files, then deleted them:
  - lint probe with `any` -> lint exit 1 (20 problems: 1 error, 19 warnings)
  - failing spec `expect(1).toBe(2)` -> vitest exit 1 (1 failed)
  - probe files are not present after the run.
- `deploy-ci-gate-static.log`: `deploy.yml` triggers on its own `push` to
  `main` and on `workflow_dispatch`. It has no `needs:` and does not wait for
  `ci.yml`. So a red CI run on `main` does not block the Deploy workflow.
- `ci-run-50595267579-summary.log`: earlier Linux CI run for commit `8d1f5ae`
  passed all jobs (11 success, 1 skipped publish job). This is a previous run,
  not a run created by this test.

## Not run

- A real CI failure blocking the Deploy job on GitHub: no push is allowed, and
  the workflow design above shows no such gate exists.
- Failing migration gate: needs a disposable PostgreSQL/Docker; not available.
  CI job `capacity-stack` has a step that asserts a failing migration exits
  non-zero, but it was not run here.
- Pipeline from a clean cache and from a pull request branch: needs a push.

## Defect found

The Deploy workflow is not gated by CI. A broken test or lint error on `main`
triggers Deploy at the same time as CI. Only the deploy-time checks (build,
health check, migration) stop a bad release, and a failed migration relies on
`deploy.sh` rollback.
