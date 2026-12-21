# Disposable staging host checklist

Use this checklist to run Tests 1, 2, 3, 4, 6 and 9 on a throwaway AWS EC2
instance. Do not use the production host (`13.55.90.25`), the production
database, or the production backup bucket.

Save every raw log and screenshot under `docs/ops-tests/test-<N>/`. Put no
password, token or key in a commit or in a chat message.

## Before you start

1. Revert `infra/.env.example` and rotate the leaked Neon password (see
   `REPORT.md` defect 1). The template contains a real database URL. Do not
   copy that URL to staging.
2. Read these limits in the code. They change how the tests run:
   - `infra/scripts/rebuild-drill.sh` refuses `teardown` and `rebuild` unless
     `--dry-run` is given. Test 1 needs the manual steps below, or a reviewed
     code change first.
   - `infra/scripts/load-test.sh` stops after `--dry-run` and refuses to run.
     Test 6 uses `k6` directly.
   - `infra/scripts/k6-load.js` uses `constant-vus`, not
     `ramping-arrival-rate`. The Test 6 commands below run constant VUs and
     record the measured requests per second.
   - `infra/scripts/restore-verify.sh` needs a preloaded migration image whose
     tag is the full 40-character SHA of the checkout (`HEAD`). It never pulls
     images. Preload `postgres:16.4-alpine` too.
   - `infra/scripts/deploy.sh` always runs `docker pull` for `IMAGE` and
     `MIGRATE_IMAGE`. Test 3 needs images that exist in GHCR, and a
     `docker login ghcr.io` on the host.
3. Install or check these tools on the workstation: AWS CLI v2, `jq`, `ssh`,
   `scp`, `curl`, `tar`, and `k6` v0.54.0 (Test 6). Confirm with:
   ```bash
   aws --version && jq --version && ssh -V && k6 version
   ```
4. Set your staging AWS profile and region:
   ```bash
   export AWS_PROFILE=staging
   export AWS_REGION=ap-southeast-2
   aws sts get-caller-identity
   ```
   Use a role or user for staging only. Keep the production deploy policy
   detached from it. Create the user with the policy in
   `docs/ops-tests/staging-iam-policy.json` (user name
   `assetflow-staging-runner`). The policy limits resources by the
   `assetflow-staging` name and the `assetflow-staging-*` bucket prefix, and
   fixes the region to `ap-southeast-2`. Change the region in the policy if
   your staging region is different.
5. Make a work folder for evidence on the workstation:
   ```bash
   mkdir -p ~/assetflow-staging-evidence
   ```
   Copy files from it into `docs/ops-tests/test-*` after the run.

## A. AWS steps

### A1. Create a staging key pair

```bash
aws ec2 create-key-pair --key-name assetflow-staging \
  --query 'KeyMaterial' --output text > ~/.ssh/assetflow-staging.pem
chmod 400 ~/.ssh/assetflow-staging.pem
export STAGING_KEY=~/.ssh/assetflow-staging.pem
```

### A2. Create a staging security group

```bash
VPC_ID=$(aws ec2 describe-vpcs --filters Name=isDefault,Values=true \
  --query 'Vpcs[0].VpcId' --output text)
STAGING_RUN_ID="staging-$(date -u +%Y%m%dT%H%M%SZ)"
SG_ID=$(aws ec2 create-security-group --group-name assetflow-staging \
  --description "AssetFlow disposable staging tests" --vpc-id "$VPC_ID" \
  --query GroupId --output text)
aws ec2 create-tags --resources "$SG_ID" \
  --tags "Key=Name,Value=assetflow-staging" "Key=RunId,Value=$STAGING_RUN_ID"

MY_IP=$(curl -s https://checkip.amazonaws.com)
aws ec2 authorize-security-group-ingress --group-id "$SG_ID" \
  --protocol tcp --port 22 --cidr "$MY_IP/32"
aws ec2 authorize-security-group-ingress --group-id "$SG_ID" \
  --protocol tcp --port 80 --cidr 0.0.0.0/0
aws ec2 authorize-security-group-ingress --group-id "$SG_ID" \
  --protocol tcp --port 443 --cidr 0.0.0.0/0
```

The rules open only 22 (your IP), 80 and 443. Do not open 5432, 3001, 9090 or
9093.

### A3. Create a staging backup bucket and instance role

Use a new bucket. Do not use `assetflow-backups-bhavesh-2026`.

```bash
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
export STAGING_BUCKET="assetflow-staging-${ACCOUNT_ID}"
aws s3api create-bucket --bucket "$STAGING_BUCKET" --region "$AWS_REGION" \
  --create-bucket-configuration LocationConstraint="$AWS_REGION"
aws s3api put-public-access-block --bucket "$STAGING_BUCKET" \
  --public-access-block-configuration \
  BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
aws s3api put-bucket-encryption --bucket "$STAGING_BUCKET" \
  --server-side-encryption-configuration \
  '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"}}]}'
```

Do not enable versioning on this bucket. It makes teardown harder.

Create the instance role so the host needs no access key:

```bash
aws iam create-role --role-name assetflow-staging-server \
  --assume-role-policy-document \
  '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"ec2.amazonaws.com"},"Action":"sts:AssumeRole"}]}'
aws iam put-role-policy --role-name assetflow-staging-server \
  --policy-name staging-backup-bucket --policy-document \
  "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Action\":[\"s3:PutObject\",\"s3:GetObject\",\"s3:ListBucket\",\"s3:DeleteObject\"],\"Resource\":[\"arn:aws:s3:::$STAGING_BUCKET\",\"arn:aws:s3:::$STAGING_BUCKET/*\"]}]}"
aws iam create-instance-profile --instance-profile-name assetflow-staging-server
aws iam add-role-to-instance-profile \
  --instance-profile-name assetflow-staging-server \
  --role-name assetflow-staging-server
```

Wait about 10 seconds after this before the instance launch.

### A4. Launch one staging instance

Use the same shape as production (`t3.micro`, Ubuntu 24.04, 30 GB gp3) so the
tests measure the real stack. The bootstrap script adds 2 GB swap.

```bash
AMI_ID=$(aws ec2 describe-images --owners 099720109477 \
  --filters "Name=name,Values=ubuntu/images/hvm-ssd-gp3/ubuntu-noble-24.04-amd64-server-*" \
            "Name=state,Values=available" \
  --query 'sort_by(Images,&CreationDate)[-1].ImageId' --output text)

INSTANCE_ID=$(aws ec2 run-instances --image-id "$AMI_ID" \
  --instance-type t3.micro --key-name assetflow-staging \
  --security-group-ids "$SG_ID" \
  --iam-instance-profile Name=assetflow-staging-server \
  --block-device-mappings 'DeviceName=/dev/sda1,Ebs={VolumeSize=30,VolumeType=gp3,DeleteOnTermination=true}' \
  --instance-initiated-shutdown-behavior terminate \
  --tag-specifications \
    "ResourceType=instance,Tags=[{Key=Name,Value=assetflow-staging},{Key=RunId,Value=$STAGING_RUN_ID}]" \
    "ResourceType=volume,Tags=[{Key=Name,Value=assetflow-staging},{Key=RunId,Value=$STAGING_RUN_ID}]" \
    "ResourceType=network-interface,Tags=[{Key=Name,Value=assetflow-staging},{Key=RunId,Value=$STAGING_RUN_ID}]" \
  --query 'Instances[0].InstanceId' --output text)

aws ec2 wait instance-running --instance-ids "$INSTANCE_ID"
export STAGING_IP=$(aws ec2 describe-instances --instance-ids "$INSTANCE_ID" \
  --query 'Reservations[0].Instances[0].PublicIpAddress' --output text)
echo "$STAGING_IP"
```

Record `STAGING_RUN_ID`, `INSTANCE_ID`, `SG_ID`, `STAGING_BUCKET` and
`STAGING_IP` in `~/assetflow-staging-evidence/staging-vars.txt`. Do not record
the key or passwords.

### A5. Record the baseline inventory (Test 9)

```bash
{
  aws ec2 describe-instances --filters "Name=tag:RunId,Values=$STAGING_RUN_ID" \
    --query 'Reservations[].Instances[].[InstanceId,State.Name,InstanceType]' --output table
  aws ec2 describe-volumes --filters "Name=tag:RunId,Values=$STAGING_RUN_ID" \
    --query 'Volumes[].[VolumeId,State,Size]' --output table
  aws ec2 describe-security-groups --filters "Name=tag:RunId,Values=$STAGING_RUN_ID" \
    --query 'SecurityGroups[].[GroupId,GroupName]' --output table
  aws ec2 describe-addresses \
    --query 'Addresses[].[AllocationId,PublicIp,AssociationId]' --output table
  aws s3 ls "s3://$STAGING_BUCKET" --recursive --summarize || true
} | tee ~/assetflow-staging-evidence/test9-inventory-before.log
```

## B. SSH and host setup steps

### B1. Connect and copy the repository

```bash
ssh -i "$STAGING_KEY" -o StrictHostKeyChecking=accept-new ubuntu@"$STAGING_IP"
```

On the host, put the tested code at `/opt/assetflow`.

Option 1 (if the commit is pushed):

```bash
sudo mkdir -p /opt/assetflow && sudo chown ubuntu:ubuntu /opt/assetflow
git clone https://github.com/BhaveshSab/assetflow.git /opt/assetflow
cd /opt/assetflow
git checkout <TESTED_FULL_SHA>
```

Option 2 (if the commit is local only, no push allowed):

```bash
# on the workstation, from the parent folder of the repo
tar -C assetflow --exclude node_modules --exclude dist \
    --exclude infra/.env -czf /tmp/assetflow.tgz .
scp -i "$STAGING_KEY" /tmp/assetflow.tgz ubuntu@"$STAGING_IP":/tmp/
ssh -i "$STAGING_KEY" ubuntu@"$STAGING_IP" \
  'sudo mkdir -p /opt/assetflow && sudo chown ubuntu:ubuntu /opt/assetflow && tar -xzf /tmp/assetflow.tgz -C /opt/assetflow'
```

Keep the `.git` folder in the copy. `restore-verify.sh` compares the checkout
`HEAD` with the migration image tag.

Check on the host:

```bash
cd /opt/assetflow
git status --short          # must be clean, and no real .env
git rev-parse HEAD          # save this as FULL_SHA
```

### B2. Bootstrap the host

```bash
cd /opt/assetflow
bash infra/scripts/bootstrap-host.sh
```

This installs Docker, Compose, AWS CLI, k6 v0.54.0, certbot and 2 GB swap.
Close the SSH session and connect again so the `docker` group applies.

```bash
ssh -i "$STAGING_KEY" ubuntu@"$STAGING_IP"
```

### B3. Create the staging environment file

```bash
cd /opt/assetflow
cp infra/.env.example infra/.env
chmod 600 infra/.env
```

Edit `infra/.env` and set these values. Use `openssl rand -base64 32` for each
secret. Keep them out of chat.

| Variable | Staging value |
|----------|---------------|
| `POSTGRES_PASSWORD` | a new random password |
| `DATABASE_URL` | `postgresql://assetflow:<same POSTGRES_PASSWORD>@postgres:5432/assetflow` |
| `REDIS_PASSWORD` | a new random password |
| `JWT_SECRET` | a new random value, at least 32 characters |
| `GRAFANA_ADMIN_PASSWORD` | a new random password |
| `S3_BUCKET` | `$STAGING_BUCKET` |
| `S3_PREFIX` | `staging/backups` |
| `BACKUP_DIR` | `/home/ubuntu/backups` |
| `TELEGRAM_BOT_TOKEN` | the test bot token (see section C) |
| `TELEGRAM_CHAT_ID` | the test chat id (see section C) |
| `CORS_ORIGINS` | `https://<STAGING_IP>` |
| `HTTP_PORT` | `80` |
| `HTTPS_PORT` | `443` |
| `GOOGLE_CLIENT_ID` | empty |

Replace the Neon `DATABASE_URL` from the template. Do not keep it.

### B4. Harden, certificate, stack, schema

```bash
cd /opt/assetflow
sudo bash infra/scripts/harden-server.sh

# harden-server.sh disables swap. Test 6 needs swap, so turn it back on:
sudo swapon /swapfile
grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
free -m

sudo bash infra/scripts/issue-cert.sh --self-signed
```

Use a self-signed certificate on staging. It avoids Let's Encrypt rate limits.
Use `-k` with `curl` and `--insecure-skip-tls-verify` with k6.

Build tagged images that the restore and deploy scripts can check:

```bash
cd /opt/assetflow
export FULL_SHA=$(git rev-parse HEAD)
docker build -f infra/docker/Dockerfile.api --target runtime \
  -t "ghcr.io/bhaveshsab/assetflow-api:$FULL_SHA" .
docker build -f infra/docker/Dockerfile.api --target migrate \
  -t "ghcr.io/bhaveshsab/assetflow-migrate:$FULL_SHA" .
docker build -f infra/docker/Dockerfile.nginx --build-arg VITE_API_BASE_URL=/api \
  -t "ghcr.io/bhaveshsab/assetflow-web:$FULL_SHA" .
docker pull postgres:16.4-alpine
```

Start the stack and the schema:

```bash
export API_IMAGE="ghcr.io/bhaveshsab/assetflow-api:$FULL_SHA"
export MIGRATE_IMAGE="ghcr.io/bhaveshsab/assetflow-migrate:$FULL_SHA"
export WEB_IMAGE="ghcr.io/bhaveshsab/assetflow-web:$FULL_SHA"
docker compose --project-directory infra -f infra/docker-compose.yml up -d --no-build
docker compose --project-directory infra -f infra/docker-compose.yml run --rm -T migrate
docker compose --project-directory infra -f infra/docker-compose.yml run --rm -T migrate npm run seed
curl -ksS https://127.0.0.1/api/health/ready
```

The health answer must show `"status":"ok"` and the database up.

From now on, this compose prefix means the same command on the host:

```bash
alias afc='docker compose --project-directory /opt/assetflow/infra -f /opt/assetflow/infra/docker-compose.yml'
```

### B5. Open SSH tunnels from the workstation

```bash
ssh -i "$STAGING_KEY" -N \
  -L 3001:127.0.0.1:3001 \
  -L 9090:127.0.0.1:9090 \
  -L 9093:127.0.0.1:9093 \
  ubuntu@"$STAGING_IP"
```

Then use Grafana at `http://127.0.0.1:3001`, Prometheus at
`http://127.0.0.1:9090` and Alertmanager at `http://127.0.0.1:9093`. Keep this
tunnel open for Tests 2, 3, 4 and 6.

## C. Telegram steps

1. In Telegram, open `@BotFather` and send `/newbot`. Save the token in a
   password manager. This is a test bot, not the production bot.
2. Create a private test group or channel. Add the test bot to it.
3. Send one test message in the group. Then run on the host:
   ```bash
   set -a; . /opt/assetflow/infra/.env; set +a
   curl -sS "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getMe"
   curl -sS "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getUpdates"
   ```
   Read `result[].message.chat.id` from the output. For a group it is a
   negative number. Put it in `TELEGRAM_CHAT_ID` in `infra/.env`.
4. Recreate Alertmanager so it reads the new values:
   ```bash
   cd /opt/assetflow
   afc up -d --force-recreate alertmanager
   ```
   Then confirm the rendered config has no placeholder:
   ```bash
   afc exec alertmanager sh -c 'grep -c "bot_token" /etc/alertmanager/alertmanager.yml'
   ```
   Do not print the file. It contains the token.
5. Test the delivery path from the host:
   ```bash
   cd /opt/assetflow
   TIME_BEFORE=$(date +%s)
   infra/scripts/trigger-alerts.sh backup | tee ~/test-telegram-synthetic.log
   echo "start=$TIME_BEFORE end=$(date +%s)" >> ~/test-telegram-synthetic.log
   ```
   Confirm two Telegram messages arrive: the firing alert and the resolved
   alert. Record the time from the command start to the message.
6. To check delivery for a specific alert later:
   ```bash
   infra/scripts/trigger-alerts.sh api   # or disk, backup, all
   ```
   Save the command output and the Telegram message time.

## D. Docker commands used by several tests

Always load the environment on the host before a script:

```bash
cd /opt/assetflow
set -a; . infra/.env; set +a
FULL_SHA=$(git rev-parse HEAD)
```

Useful checks:

```bash
afc ps
afc logs --tail 50 api
docker inspect --format '{{.State.Status}} {{.RestartCount}} {{.Image}}' \
  "$(afc ps -q api)"
afc exec -T -e PGPASSWORD="$POSTGRES_PASSWORD" postgres \
  psql -U "${POSTGRES_USER:-assetflow}" -d "${POSTGRES_DB:-assetflow}" \
  -tAc 'select count(*) from "User"'
```

Stop a service and start it again:

```bash
afc stop postgres        # or redis, api, nginx
afc start postgres
```

Restart one service:

```bash
afc restart api
```

Do not run `docker compose down -v` before you save the restore evidence. It
deletes the database volume.

## E. Test-by-test steps

### Test 1 - Host rebuild (disaster recovery)

Status of the script: `rebuild-drill.sh` only plans with `--dry-run`. A real
teardown and rebuild needs a reviewed code change to remove the guard. To run
Test 1 now, do the manual sequence below on the disposable host. Record every
timestamp in UTC.

1. Prove the backup exists on the staging host:
   ```bash
   cd /opt/assetflow
   set -a; . infra/.env; set +a
   S3_BUCKET="$STAGING_BUCKET" S3_PREFIX=staging/backups \
     BACKUP_DIR=/home/ubuntu/backups infra/scripts/backup.sh \
     2>&1 | tee ~/test1-backup.log
   aws s3 ls "s3://$STAGING_BUCKET/staging/backups/" --human-readable
   ```
   Save the name of the newest `.dump` and its `.sha256`.
2. Copy the host environment file off the host. Save it outside the repository:
   ```bash
   # on the workstation
   scp -i "$STAGING_KEY" ubuntu@"$STAGING_IP":/opt/assetflow/infra/.env \
     ~/assetflow-staging-evidence/staging-infra.env
   chmod 600 ~/assetflow-staging-evidence/staging-infra.env
   ```
3. Record the launch configuration and the start clock:
   ```bash
   # on the workstation
   aws ec2 describe-instances --instance-ids "$INSTANCE_ID" \
     --output json > ~/assetflow-staging-evidence/test1-old-instance.json
   date -u +%s | tee ~/assetflow-staging-evidence/test1-start-epoch.txt
   ```
4. Terminate the staging instance:
   ```bash
   aws ec2 terminate-instances --instance-ids "$INSTANCE_ID"
   aws ec2 wait instance-terminated --instance-ids "$INSTANCE_ID"
   date -u +%s | tee ~/assetflow-staging-evidence/test1-terminated-epoch.txt
   ```
5. Launch a new staging instance from the same AMI, type, security group and
   key. Use a new `RunId`:
   ```bash
   NEW_RUN_ID="staging-rebuild-$(date -u +%Y%m%dT%H%M%SZ)"
   NEW_INSTANCE_ID=$(aws ec2 run-instances --image-id "$AMI_ID" \
     --instance-type t3.micro --key-name assetflow-staging \
     --security-group-ids "$SG_ID" \
     --iam-instance-profile Name=assetflow-staging-server \
     --block-device-mappings 'DeviceName=/dev/sda1,Ebs={VolumeSize=30,VolumeType=gp3,DeleteOnTermination=true}' \
     --instance-initiated-shutdown-behavior terminate \
     --tag-specifications \
       "ResourceType=instance,Tags=[{Key=Name,Value=assetflow-staging},{Key=RunId,Value=$NEW_RUN_ID}]" \
       "ResourceType=volume,Tags=[{Key=Name,Value=assetflow-staging},{Key=RunId,Value=$NEW_RUN_ID}]" \
       "ResourceType=network-interface,Tags=[{Key=Name,Value=assetflow-staging},{Key=RunId,Value=$NEW_RUN_ID}]" \
     --query 'Instances[0].InstanceId' --output text)
   aws ec2 wait instance-running --instance-ids "$NEW_INSTANCE_ID"
   NEW_IP=$(aws ec2 describe-instances --instance-ids "$NEW_INSTANCE_ID" \
     --query 'Reservations[0].Instances[0].PublicIpAddress' --output text)
   echo "$NEW_IP"
   ```
   If you want the address to stay the same, allocate an Elastic IP before
   step 4 and associate it with the new instance. Test 1 does not require one.
6. Wait for SSH, then provision the host:
   ```bash
   # on the workstation: copy the repo and the saved environment file
   scp -i "$STAGING_KEY" /tmp/assetflow.tgz ubuntu@"$NEW_IP":/tmp/
   scp -i "$STAGING_KEY" ~/assetflow-staging-evidence/staging-infra.env \
     ubuntu@"$NEW_IP":/home/ubuntu/staging-infra.env
   ssh -i "$STAGING_KEY" ubuntu@"$NEW_IP" \
     'sudo mkdir -p /opt/assetflow && sudo chown ubuntu:ubuntu /opt/assetflow && tar -xzf /tmp/assetflow.tgz -C /opt/assetflow && chmod +x /opt/assetflow/infra/scripts/*.sh'
   ssh -i "$STAGING_KEY" ubuntu@"$NEW_IP" \
     'cd /opt/assetflow && bash infra/scripts/provision-host.sh --secrets-file /home/ubuntu/staging-infra.env --self-signed --skip-harden --deploy-path /opt/assetflow'
   ```
   `provision-host.sh` installs Docker, the stack, the schema and the
   certificate, then waits for readiness. Record when it finishes.
7. Restore the dump on the new host:
   ```bash
   ssh -i "$STAGING_KEY" ubuntu@"$NEW_IP"
   cd /opt/assetflow
   set -a; . infra/.env; set +a
   FULL_SHA=$(git rev-parse HEAD)
   docker build -f infra/docker/Dockerfile.api --target migrate \
     -t "ghcr.io/bhaveshsab/assetflow-migrate:$FULL_SHA" .
   docker pull postgres:16.4-alpine
   mkdir -p ~/backups
   aws s3 cp "s3://$STAGING_BUCKET/staging/backups/" ~/backups/ --recursive
   DUMP=$(ls -1t ~/backups/assetflow-*.dump | head -1)
   RESTORE_MIGRATE_IMAGE="ghcr.io/bhaveshsab/assetflow-migrate:$FULL_SHA" \
     RESTORE_POSTGRES_IMAGE=postgres:16.4-alpine \
     BACKUP_DIR=/home/ubuntu/backups \
     infra/scripts/restore-verify.sh --from "$DUMP" 2>&1 | tee ~/test1-restore-verify.log
   ```
   `restore-verify.sh` checks the checksum, tables, migrations and invariants
   in a throwaway database. It prints an elapsed time. That time is the restore
   check, not the RTO.
8. Restore the data for real and check health:
   ```bash
   cd /opt/assetflow
   set -a; . infra/.env; set +a
   afc cp "$DUMP" postgres:/tmp/restore.dump
   afc exec -T -e PGPASSWORD="$POSTGRES_PASSWORD" postgres \
     pg_restore --clean --if-exists --no-owner --no-privileges \
     -U "${POSTGRES_USER:-assetflow}" -d "${POSTGRES_DB:-assetflow}" /tmp/restore.dump
   afc restart api
   until curl -kfsS -m 5 https://127.0.0.1/api/health/ready; do sleep 2; done
   ```
   Record the UTC end time when health returns 200.
9. Check sign-in and row counts, then compute the elapsed time:
   ```bash
   # on the workstation
   echo $(( $(date -u +%s) - $(cat ~/assetflow-staging-evidence/test1-start-epoch.txt) ))
   ```
   Save the logs, the start/end stamps, the row counts and the list of manual
   steps you had to do. If you only ran the `--dry-run` plan, write
   **NOT RUN** and quote no time.

### Test 2 - Backup restore and backup-failure alert

Run on the staging host in `/opt/assetflow`:

1. Create a new backup to the staging bucket:
   ```bash
   set -a; . infra/.env; set +a
   S3_BUCKET="$STAGING_BUCKET" S3_PREFIX=staging/backups \
     BACKUP_DIR=/home/ubuntu/backups infra/scripts/backup.sh \
     2>&1 | tee ~/test2-backup.log
   ```
   Confirm the dump and `.sha256` are in S3 and the local files remain.
2. Verify the restore from the newest S3 object:
   ```bash
   FULL_SHA=$(git rev-parse HEAD)
   RESTORE_MIGRATE_IMAGE="ghcr.io/bhaveshsab/assetflow-migrate:$FULL_SHA" \
     RESTORE_POSTGRES_IMAGE=postgres:16.4-alpine \
     S3_BUCKET="$STAGING_BUCKET" S3_PREFIX=staging/backups \
     BACKUP_DIR=/home/ubuntu/backups \
     infra/scripts/restore-verify.sh --from-s3-latest \
     2>&1 | tee ~/test2-restore-verify.log
   ```
   Save the elapsed line and the row counts for all tables.
3. Record live row counts before and after a second backup, for the core
   tables (`User`, `Asset`, `Booking`, `Allocation`) and spot-check one record.
4. Inject a failed backup with a wrong bucket:
   ```bash
   S3_BUCKET=assetflow-backups-does-not-exist S3_PREFIX=staging/backups \
     BACKUP_DIR=/home/ubuntu/backups-fail infra/scripts/backup.sh \
     2>&1 | tee ~/test2-failed-backup.log
   echo "exit=$?" | tee -a ~/test2-failed-backup.log
   ls -l /home/ubuntu/backups-fail
   cat infra/textfile/assetflow_backup_last_success_timestamp_seconds.prom
   ```
   Confirm the exit code is non-zero, the local dump and checksum stay in
   `/home/ubuntu/backups-fail`, and the success metric timestamp did not
   change.
   `backup.sh` does not send a Telegram message by itself. The alert is the
   `BackupTooOld` rule. Test the delivery path with
   `infra/scripts/trigger-alerts.sh backup` (section C5). To test the real
   rule fast, write an old timestamp and wait for the 15-minute `for:` time:
   ```bash
   OLD=$(( $(date +%s) - 27*3600 ))
   printf '# HELP assetflow_backup_last_success_timestamp_seconds old test value\n# TYPE assetflow_backup_last_success_timestamp_seconds gauge\n%s\n' \
     "$OLD" > infra/textfile/assetflow_backup_last_success_timestamp_seconds.prom
   date -u +%FT%TZ | tee ~/test2-rule-start.txt
   ```
   Watch Telegram and Prometheus (`http://127.0.0.1:9090/alerts`). Record the
   time until the message arrives. Then run the backup again with the correct
   bucket to restore the metric and wait for the resolved message.
5. Restore `S3_BUCKET` to the staging bucket and run the backup again.
   Record all logs and message times.

### Test 3 - Deploy safety

Prerequisite: the images for the deploy commit exist in GHCR and the host is
logged in:

```bash
docker login ghcr.io -u <github-user>   # token needs read:packages
```

Set the deploy images. Use a commit SHA whose images are in GHCR:

```bash
cd /opt/assetflow
set -a; . infra/.env; set +a
export DEPLOY_SHA=<FULL_SHA_IN_GHCR>
export IMAGE="ghcr.io/bhaveshsab/assetflow-api:$DEPLOY_SHA"
export MIGRATE_IMAGE="ghcr.io/bhaveshsab/assetflow-migrate:$DEPLOY_SHA"
```

1. Record the baseline:
   ```bash
   afc ps -q api | xargs docker inspect --format '{{.Image}}' \
     | tee ~/test3-image-before.txt
   IMAGE="$IMAGE" MIGRATE_IMAGE="$MIGRATE_IMAGE" \
     infra/scripts/deploy.sh 2>&1 | tee ~/test3-baseline-deploy.log
   afc ps -q api | xargs docker inspect --format '{{.Image}}' \
     | tee ~/test3-image-baseline.txt
   ```
2. Failed health check and rollback. Point the health check at a closed port:
   ```bash
   START=$(date +%s)
   HEALTH_URL=http://127.0.0.1:9/api/health/ready HEALTH_RETRIES=2 \
     IMAGE="$IMAGE" MIGRATE_IMAGE="$MIGRATE_IMAGE" \
     infra/scripts/deploy.sh 2>&1 | tee ~/test3-failed-deploy.log
   echo "exit=$? seconds=$(( $(date +%s) - START ))" \
     | tee -a ~/test3-failed-deploy.log
   afc ps -q api | xargs docker inspect --format '{{.Image}}' \
     | tee ~/test3-image-after-rollback.txt
   curl -kfsS https://127.0.0.1/api/health/ready
   ```
   Confirm the exit code is 1, the image ID equals
   `test3-image-baseline.txt`, and the API is healthy. The seconds value is
   the measured rollback time for this injection. Label it as your number.
3. Missing migration image:
   ```bash
   IMAGE="$IMAGE" \
   MIGRATE_IMAGE="ghcr.io/bhaveshsab/assetflow-migrate:0000000000000000000000000000000000000000" \
     infra/scripts/deploy.sh 2>&1 | tee ~/test3-missing-migration-image.log
   echo "exit=$?" | tee -a ~/test3-missing-migration-image.log
   ```
   Confirm non-zero exit and the old API stays healthy. This tests a failed
   pull, not a bad SQL migration. A real bad migration needs a test image
   built from a branch with a failing migration; record which one you used.
4. Missing required variable. Move the env file for one command and always
   restore it:
   ```bash
   ( mv infra/.env infra/.env.test3-bak
     trap 'mv infra/.env.test3-bak infra/.env' EXIT
     set +e
     IMAGE="$IMAGE" MIGRATE_IMAGE="$MIGRATE_IMAGE" infra/scripts/deploy.sh
     echo "exit=$?"
     exit 0
   ) 2>&1 | tee ~/test3-missing-env.log
   ls -l infra/.env
   ```
   Confirm non-zero exit and the old API stays healthy.
5. Requests during a normal deploy. Start a loop at 5 requests per second:
   ```bash
   ( while true; do
       curl -ksS -o /dev/null -w '%{http_code}\n' --max-time 2 \
         https://127.0.0.1/api/health/ready
       sleep 0.2
     done ) > ~/test3-request-loop.log 2>&1 &
   LOOP_PID=$!
   IMAGE="$IMAGE" MIGRATE_IMAGE="$MIGRATE_IMAGE" \
     infra/scripts/deploy.sh 2>&1 | tee ~/test3-deploy-under-load.log
   kill "$LOOP_PID"
   sort ~/test3-request-loop.log | uniq -c
   ```
   Count responses that are not 2xx or 3xx, and connection errors.
6. Idempotency. Deploy the same image a second time:
   ```bash
   afc ps -q api | xargs docker inspect --format '{{.Image}}' > ~/test3-idem-before.txt
   afc exec -T -e PGPASSWORD="$POSTGRES_PASSWORD" postgres \
     psql -U "${POSTGRES_USER:-assetflow}" -d "${POSTGRES_DB:-assetflow}" \
     -tAc 'select count(*) from _prisma_migrations' > ~/test3-migrations-before.txt
   IMAGE="$IMAGE" MIGRATE_IMAGE="$MIGRATE_IMAGE" \
     infra/scripts/deploy.sh 2>&1 | tee ~/test3-second-deploy.log
   afc ps -q api | xargs docker inspect --format '{{.Image}}' > ~/test3-idem-after.txt
   afc exec -T -e PGPASSWORD="$POSTGRES_PASSWORD" postgres \
     psql -U "${POSTGRES_USER:-assetflow}" -d "${POSTGRES_DB:-assetflow}" \
     -tAc 'select count(*) from _prisma_migrations' > ~/test3-migrations-after.txt
   diff ~/test3-idem-before.txt ~/test3-idem-after.txt
   diff ~/test3-migrations-before.txt ~/test3-migrations-after.txt
   ```
   Save all logs.

### Test 4 - Failure injection

Use the SSH tunnel for Prometheus and Alertmanager. Start a stopwatch in UTC
for each fault. For each step, save the inject time, the Telegram message time
and the recovery time.

1. PostgreSQL down:
   ```bash
   date -u +%FT%TZ | tee ~/test4-postgres-down-start.txt
   afc stop postgres
   # watch http://127.0.0.1:9090/alerts and Telegram
   # record the API response while the database is down
   curl -ksS -o /dev/null -w '%{http_code}\n' https://127.0.0.1/api/health/ready
   ```
   Wait for `PostgresDown` (condition `for: 2m`, then group wait 30 s). Run
   `afc start postgres`, wait for recovery and the resolved message, and record
   both times.
2. Redis down:
   ```bash
   date -u +%FT%TZ | tee ~/test4-redis-down-start.txt
   afc stop redis
   ```
   Check that sign-in and the asset list still work and that the API logs show
   the local limiter fallback. Wait for `ThrottleStoreDegraded` (`for: 5m`).
   Run `afc start redis`; record recovery and resolved message.
3. API killed three times in 15 minutes:
   ```bash
   for i in 1 2 3; do
     docker kill -s SIGKILL "$(afc ps -q api)"
     date -u +%FT%TZ >> ~/test4-api-kill-times.txt
     sleep 20
   done
   ```
   Record when the API is healthy again, the container restart count, and the
   `ApiRestarting` / `ContainerRestartLoop` alerts.
4. Container OOM event:
   ```bash
   date -u +%FT%TZ | tee ~/test4-oom-start.txt
   afc exec -T api node -e \
     'const a=[];for(;;)a.push(Buffer.alloc(10*1024*1024))' || true
   ```
   The API container has a 512 MB limit. Record the restart time, cadvisor
   metric evidence and the `ContainerOomKilled` alert. Confirm health returns.
5. Disk full warnings. Fill a file on `/` in steps and delete it after:
   ```bash
   AVAIL_KB=$(df --output=avail / | tail -1)
   TOTAL_KB=$(df --output=size / | tail -1)
   USED_KB=$(( TOTAL_KB - AVAIL_KB ))
   FILL_KB=$(( TOTAL_KB * 88 / 100 - USED_KB ))
   date -u +%FT%TZ | tee ~/test4-disk85-start.txt
   sudo fallocate -l "${FILL_KB}K" /diskfill.bin
   df -h /
   ```
   Wait for `HostDiskAlmostFull` (`for: 5m`, then 30 s group wait). Then grow
   the file to 96 %:
   ```bash
   AVAIL_KB=$(df --output=avail / | tail -1)
   USED_KB=$(( TOTAL_KB - AVAIL_KB ))
   FILL_KB=$(( TOTAL_KB * 96 / 100 - USED_KB ))
   CURRENT_KB=$(( $(stat -c %s /diskfill.bin) / 1024 ))
   NEW_KB=$(( CURRENT_KB + FILL_KB ))
   date -u +%FT%TZ | tee ~/test4-disk95-start.txt
   sudo fallocate -l "${NEW_KB}K" /diskfill.bin
   df -h /
   ```
   Wait for `HostDiskFull` (`for: 1m`). Then remove the file and wait for the
   resolved messages:
   ```bash
   sudo rm -f /diskfill.bin
   df -h /
   ```
   Stop if the disk reaches 98 % before the alert fires. Delete the file at
   once.
6. Reboot recovery (optional, costs a few minutes):
   ```bash
   date -u +%FT%TZ | tee ~/test4-reboot-start.txt
   sudo reboot
   ```
   Reconnect after a few minutes. Check `afc ps`, health, and the time until
   ready.
7. Known gap to record: there is no direct alert for a stopped single service
   other than Postgres and the API. Redis down shows only
   `ThrottleStoreDegraded` after 5 minutes. Note this in the report.

### Test 6 - k6 load and capacity

Needs a separate load machine (the workstation) and the staging host. Never
target production or any `.sslip.io` name.

1. On the staging host, record the starting state:
   ```bash
   free -m | tee ~/test6-free-before.txt
   swapon --show | tee -a ~/test6-free-before.txt
   sudo dmesg -T | grep -iE 'oom|killed process' | tail -20 || true
   ```
2. Seed 80 load-test accounts on the host. Generate the run id and password on
   the workstation, then keep the password only in a 0600 file:
   ```bash
   export LOADTEST_RUN_ID="load-$(date -u +%Y%m%dT%H%M%SZ | tr '[:upper:]' '[:lower:]')"
   export LOADTEST_PASSWORD="$(openssl rand -hex 12)"
   umask 077
   printf 'LOADTEST_RUN_ID=%s\nLOADTEST_PASSWORD=%s\n' \
     "$LOADTEST_RUN_ID" "$LOADTEST_PASSWORD" > ~/assetflow-staging-evidence/test6-fixture.env
   cat ~/assetflow-staging-evidence/test6-fixture.env
   ```
   On the host (load the same two values into the shell, then run):
   ```bash
   cd /opt/assetflow
   set -a; . infra/.env; set +a
   LOADTEST_RUN_ID="<value>" LOADTEST_PASSWORD="<value>" \
     afc run --rm -T -e LOADTEST_RUN_ID -e LOADTEST_PASSWORD migrate \
     npm run seed:loadtest -- --run-id "$LOADTEST_RUN_ID" --users 80 --assets 500 \
     2>&1 | tee ~/test6-seed.log
   ```
   The run id must be 8-48 lowercase letters, digits or hyphens.
3. Install k6 v0.54.0 on the load machine:
   ```bash
   # Linux or macOS
   curl -fsSL https://github.com/grafana/k6/releases/download/v0.54.0/k6-v0.54.0-linux-amd64.tar.gz \
     | tar xz
   sudo install -m 0755 k6-v0.54.0-linux-amd64/k6 /usr/local/bin/k6
   # Windows (Git Bash): download the windows-amd64 zip, unpack it, run k6.exe
   k6 version
   ```
4. Check the target from the load machine:
   ```bash
   curl -kfsS "https://$STAGING_IP/api/health/ready"
   ```
5. Smoke run (1 minute, 2 VUs):
   ```bash
   set -a; . ~/assetflow-staging-evidence/test6-fixture.env; set +a
   k6 run --insecure-skip-tls-verify \
     -e BASE_URL="https://$STAGING_IP" \
     -e LOADTEST_USERS=80 -e LOADTEST_RUN_ID="$LOADTEST_RUN_ID" \
     -e LOADTEST_PASSWORD="$LOADTEST_PASSWORD" \
     -e VUS=2 -e DURATION=1m -e SLEEP=0 -e TAG=smoke \
     -e P95_THRESHOLD_MS=500 -e ERROR_RATE_THRESHOLD=0.01 \
     --summary-export ~/assetflow-staging-evidence/test6-smoke-summary.json \
     infra/scripts/k6-load.js 2>&1 | tee ~/assetflow-staging-evidence/test6-smoke.log
   ```
   Run this from the `assetflow` repo root on the load machine.
6. Ramp. The repo script supports constant VUs only. Run one stage at a time
   with the same command and change the VUs and tag:
   `VUS=10`, `VUS=20`, `VUS=40`, `VUS=80`, each `DURATION=2m`, `TAG=stage-10`
   and so on. Save one summary and one log per stage. Record the measured
   `http_reqs` rate (requests per second) and p95 from each summary. Stop if
   the error rate is above 1 % or p95 is above 500 ms. That stage is the
   first bend.
7. Soak. Use 60 % of the highest passing VUs for 30 minutes:
   ```bash
   k6 run --insecure-skip-tls-verify \
     -e BASE_URL="https://$STAGING_IP" \
     -e LOADTEST_USERS=80 -e LOADTEST_RUN_ID="$LOADTEST_RUN_ID" \
     -e LOADTEST_PASSWORD="$LOADTEST_PASSWORD" \
     -e VUS=<SOAK_VUS> -e DURATION=30m -e SLEEP=0 -e TAG=soak \
     -e P95_THRESHOLD_MS=500 -e ERROR_RATE_THRESHOLD=0.01 \
     --summary-export ~/assetflow-staging-evidence/test6-soak-summary.json \
     infra/scripts/k6-load.js 2>&1 | tee ~/assetflow-staging-evidence/test6-soak.log
   ```
8. Spike. Run 5 times the base VUs for 1 minute, then the base level for
   1 minute as a second run:
   ```bash
   # spike
   k6 run --insecure-skip-tls-verify -e BASE_URL="https://$STAGING_IP" \
     -e LOADTEST_USERS=80 -e LOADTEST_RUN_ID="$LOADTEST_RUN_ID" \
     -e LOADTEST_PASSWORD="$LOADTEST_PASSWORD" \
     -e VUS=<5x_BASE_VUS> -e DURATION=1m -e SLEEP=0 -e TAG=spike \
     -e P95_THRESHOLD_MS=500 -e ERROR_RATE_THRESHOLD=0.01 \
     infra/scripts/k6-load.js 2>&1 | tee ~/assetflow-staging-evidence/test6-spike.log
   # back to base
   k6 run --insecure-skip-tls-verify -e BASE_URL="https://$STAGING_IP" \
     -e LOADTEST_USERS=80 -e LOADTEST_RUN_ID="$LOADTEST_RUN_ID" \
     -e LOADTEST_PASSWORD="$LOADTEST_PASSWORD" \
     -e VUS=<BASE_VUS> -e DURATION=1m -e SLEEP=0 -e TAG=after-spike \
     infra/scripts/k6-load.js 2>&1 | tee ~/assetflow-staging-evidence/test6-after-spike.log
   ```
9. During the runs, watch the host and save Grafana screenshots. After the
   runs, check the host:
   ```bash
   free -m | tee ~/test6-free-after.txt
   sudo dmesg -T | grep -iE 'oom|killed process' | tail -20 || true
   afc stats --no-stream | tee ~/test6-container-stats.txt
   ```
   Report the first resource that runs out: CPU, memory, swap, database
   connections or disk. Do not count the VU pacing as capacity.
10. Delete the fixture accounts on the host:
    ```bash
    cd /opt/assetflow
    set -a; . infra/.env; set +a
    LOADTEST_RUN_ID="<value>" LOADTEST_PASSWORD="<value>" \
      afc run --rm -T -e LOADTEST_RUN_ID -e LOADTEST_PASSWORD migrate \
      npm run seed:loadtest -- --run-id "$LOADTEST_RUN_ID" --delete \
      2>&1 | tee ~/test6-delete.log
    ```
    Delete `test6-fixture.env` from the workstation after you save the logs.

### Test 9 - Cost and cleanup

1. Before teardown, save the after-test inventory:
   ```bash
   # on the workstation
   {
     aws ec2 describe-instances --filters "Name=tag:RunId,Values=$STAGING_RUN_ID" \
       --query 'Reservations[].Instances[].[InstanceId,State.Name,InstanceType]' --output table
     aws ec2 describe-volumes --filters "Name=tag:RunId,Values=$STAGING_RUN_ID" \
       --query 'Volumes[].[VolumeId,State,Size]' --output table
     aws ec2 describe-security-groups --filters "Name=tag:RunId,Values=$STAGING_RUN_ID" \
       --query 'SecurityGroups[].[GroupId,GroupName]' --output table
     aws ec2 describe-addresses \
       --query 'Addresses[].[AllocationId,PublicIp,AssociationId]' --output table
     aws s3 ls "s3://$STAGING_BUCKET" --recursive --summarize
   } | tee ~/assetflow-staging-evidence/test9-inventory-changed.log
   ```
   Save one screenshot of AWS Budgets and Cost Explorer. Resource tag cost
   data can take up to 24 hours; do not claim an exact cost from an empty tag
   view.
2. Delete the test S3 objects, then the staging bucket:
   ```bash
   aws s3 rm "s3://$STAGING_BUCKET" --recursive
   aws s3 rb "s3://$STAGING_BUCKET"
   ```
3. Terminate every instance tagged with the run id, then wait:
   ```bash
   IDS=$(aws ec2 describe-instances \
     --filters "Name=tag:RunId,Values=$STAGING_RUN_ID" \
               "Name=instance-state-name,Values=pending,running,stopping,stopped" \
     --query 'Reservations[].Instances[].InstanceId' --output text)
   [ -n "$IDS" ] && aws ec2 terminate-instances --instance-ids $IDS
   [ -n "$IDS" ] && aws ec2 wait instance-terminated --instance-ids $IDS
   ```
   If Test 1 created a second `RunId`, repeat this for that id.
4. Check and remove anything that is left:
   ```bash
   # volumes
   aws ec2 describe-volumes --filters "Name=tag:RunId,Values=$STAGING_RUN_ID" \
     --query 'Volumes[].[VolumeId,State]' --output table
   # delete any leftover volume id you own (not in use)
   # AWS_PROFILE=staging aws ec2 delete-volume --volume-id <VOLUME_ID>
   # public IPv4 addresses: release any you allocated
   aws ec2 describe-addresses --query 'Addresses[].[AllocationId,PublicIp,AssociationId]' --output table
   # AWS_PROFILE=staging aws ec2 release-address --allocation-id <ALLOCATION_ID>
   # security group (only after the instance is terminated)
   aws ec2 delete-security-group --group-id "$SG_ID"
   # key pair
   aws ec2 delete-key-pair --key-name assetflow-staging
   rm -f "$STAGING_KEY"
   ```
5. Remove the staging IAM role and instance profile:
   ```bash
   aws iam remove-role-from-instance-profile \
     --instance-profile-name assetflow-staging-server \
     --role-name assetflow-staging-server
   aws iam delete-instance-profile --instance-profile-name assetflow-staging-server
   aws iam delete-role-policy --role-name assetflow-staging-server \
     --policy-name staging-backup-bucket
   aws iam delete-role --role-name assetflow-staging-server
   ```
6. Run the final inventory. Expect active instances 0, volumes 0, security
   groups 0 and no staging addresses:
   ```bash
   AWS_PROFILE=staging AWS_REGION=ap-southeast-2 \
     RUN_ID="$STAGING_RUN_ID" \
     bash infra/capacity-run/inventory-sweep.sh \
     2>&1 | tee ~/assetflow-staging-evidence/test9-inventory-after.log
   aws ec2 describe-instances \
     --filters "Name=tag:RunId,Values=$STAGING_RUN_ID" \
     --query 'Reservations[].Instances[].[InstanceId,State.Name]' --output table
   ```
   Terminated instances can stay listed for a short time. They are not billed
   for compute. Re-check after 15 minutes if any are still shown.
7. Update AWS Budgets / Cost Explorer and save the screenshot. Record the
   actual teardown time and any resource that needed manual removal.

## F. Always before you close the work

- Copy all logs, JSON summaries and screenshots from
  `~/assetflow-staging-evidence` and the host into
  `docs/ops-tests/test-<N>/`.
- Delete the temporary `infra/.env` copies, `staging-infra.env`,
  `test6-fixture.env` and the `.pem` file from the workstation and the host.
- Do not commit a real `.env`, token, password or key. Commit only evidence
  files and notes.
- Update `REPORT.md` with the measured values and the proof file for each one.
  Keep "NOT RUN" for any step you did not finish.
- Confirm no staging resource is still running (section E Test 9 step 6).
