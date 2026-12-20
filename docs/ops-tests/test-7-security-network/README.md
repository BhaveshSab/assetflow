# Test 7 - Security and network

Status: **PARTIAL** (static and repository scans run; live host scan not run).

## Done in this run

- `check-ports.mjs` -> `published-ports.log`: parses `infra/docker-compose.yml`.
  It finds 5 published port entries: nginx `80` and `443` (public bind),
  prometheus `127.0.0.1:9090`, alertmanager `127.0.0.1:9093`, grafana
  `127.0.0.1:3001` (loopback only). api, postgres, redis, jobs-redis, worker,
  migrate, node-exporter, cadvisor, blackbox and postgres-exporter publish no
  ports. `networks.backend.internal = true`.
- `secret-scan.sh` -> `secret-scan-working-tree.log` and
  `secret-scan-git-history.log`.
  - Finding: `infra/.env.example` in the working tree contains a real Neon
    PostgreSQL connection string (owner credential) and non-placeholder
    Telegram/JWT values. The value is not copied into these logs.
  - The Neon host string is **not** in any commit in this clone (`git log -S`
    returned no commit for the Neon host name).
  - Other matches are placeholders or test connection strings in README,
    CI files and unit tests; they were not treated as leaked secrets.
- `trivy-fs-scan.log`: Trivy 0.77.0 filesystem scan for vulnerabilities,
  misconfigurations and secrets, excluding `node_modules`, `dist`, `.git`.
  - `backend/package-lock.json`: 43 findings (1 CRITICAL, 16 HIGH, 24 MEDIUM,
    2 LOW). Examples: `proxy-addr` CVE-2026-90711 CRITICAL, `nodemailer`
    CVE-2026-82659 HIGH, `ws` CVE-2026-140009 HIGH.
  - `package-lock.json` (frontend): 11 findings (5 HIGH, 6 MEDIUM).
  - `infra/docker/Dockerfile.api`: 0 misconfigurations.
  - `infra/docker/Dockerfile.nginx`: 1 HIGH misconfiguration, DS-0002 -
    no `USER` line, the runtime container runs as root.
  - Secret scanner: no finding (it did not flag the Neon string; the working
    tree finding above comes from `secret-scan.sh`).
- Reviewed `infra/nginx/conf.d/assetflow.conf`: TLS 1.2 and 1.3 only,
  HSTS, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`,
  `Permissions-Policy`, `Content-Security-Policy`, `server_tokens off`.
  Certificate paths are `/etc/letsencrypt/live/assetflow/`.
- CI change: added a `security` job to `.github/workflows/ci.yml`. It builds
  the API runtime image and runs `aquasecurity/trivy-action@v0.36.0` with
  severity HIGH,CRITICAL, `exit-code: '0'` (records findings, does not block
  yet). The job has not run on GitHub because no push was made.

## Not run

- `nmap` of the public IP (no nmap here; the only live host is production, which
  must not be scanned).
- Live TLS handshake, certificate expiry and renewal check (no staging host).
- Image layer scan and image vulnerability scan with Docker (no Docker here).
- Environment dump and live log secret scan (no host access).

## Measured numbers from this run

5 published port entries; 43 backend and 11 frontend package findings;
1 Dockerfile misconfiguration. No open-port count on the live IP was measured.
