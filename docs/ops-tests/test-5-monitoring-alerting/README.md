# Test 5 - Monitoring and alerting

Status: **PARTIAL** (rule evaluation passed; live firing and Telegram not run).

## Done in this run

- Counted the rules: `alert-rules-list.log` shows **18** alert rules in
  `infra/prometheus/rules/assetflow.yml`.
- Ran `promtool` 2.54.1 (Windows build) from
  `infra/prometheus/tests`:
  - `promtool check config ../prometheus.yml` -> `SUCCESS` (two warnings that
    `/etc/prometheus/targets/*.yml` mounts are absent on Windows only).
  - `promtool test rules alerts.test.yml legacy-alerts.test.yml` -> both files
    `SUCCESS`.
- Raw log: `promtool-rules.log`.
- Also checked in CI: the same `promtool` checks run in the `infra` job, and the
  previous Linux CI run `50595267579` passed.

## What the promtool tests cover

The fixtures drive each rule with synthetic series and assert firing, healthy
boundaries and recovery. They cover all 18 rules, including:

- `HttpsCertificateExpiring` and `TlsCertificateExpiringSoon` (certificate
  expiry, warning and critical thresholds).
- `ContainerOomKilled`, `ContainerRestartLoop`, `ApiRestarting` (container
  health proxies). There is no direct "container down" rule.

## Not run

Live trigger of each alert, real Alertmanager routing, Telegram delivered and
resolved messages, alert firing latency, Grafana dashboard data after restart,
and screenshots. Missing: SSH/HTTPS access to a staging stack, Telegram
credentials, Docker to run Prometheus/Alertmanager/Grafana.

No time-to-fire number in this folder is real; the fixtures assert rule state
at simulated times, not production latency.

## How to run the live part (needs staging host and Telegram test chat)

1. On a disposable host, start the stack with a test Telegram chat.
2. For each rule, inject the condition or use `amtool alert add` for rules whose
   condition is unsafe to create. Record time from condition to Alertmanager
   firing and time to Telegram message.
3. Resolve each alert and confirm a resolved message arrives.
4. Restart Grafana and Prometheus and capture a dashboard screenshot.
