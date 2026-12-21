# Terraform — the AWS resources

The AWS half of the self-hosted deployment, in code. It creates the host, the
security group, the Elastic IP, the backup bucket and the instance role. It
does **not** install Docker or the application: that is
`infra/scripts/provision-host.sh` on the host.

## What it creates

| Resource | Why |
|---|---|
| `aws_instance.host` | one `t3.micro` (Ubuntu 24.04, 20 GB gp3, IMDSv2 only) |
| `aws_eip.host` | a stable public address, so a rebuild keeps the same IP |
| `aws_security_group.host` | 22, 80, 443 in; everything else closed |
| `aws_s3_bucket.backups` | private, versioned, SSE-S3, TLS-only, Glacier IR after 30 days, expire after 365 |
| `aws_iam_role.server` + profile | the host writes backups with it — no access key on disk |
| `aws_iam_role_policy.backup_bucket_only` | one bucket, one prefix, four S3 actions |

The defaults are the values the live deployment uses (read back from the
account on 2026-12-21): `ap-southeast-2`, `t3.micro`, 20 GB gp3, the default
VPC, and the three inbound ports.

## Before you run it

1. **AWS credentials** in the environment (`AWS_PROFILE` or the two keys).
2. **An EC2 key pair** with the name in `key_name` (default `assetflow-key`).
3. **Narrow SSH**: set `allowed_ssh_cidr` to your own address
   (`curl ifconfig.me` → `x.x.x.x/32`). The default is `0.0.0.0/0`, which is
   what the console flow produces and what the live host has — it is a
   deliberate convenience, not a recommendation.
4. **The bucket name is globally unique** — change `backup_bucket_name` if it
   is taken.

## Run it

```bash
cd infra/terraform
terraform init
terraform plan  -out tfplan
terraform apply tfplan
```

Then point the host at the outputs:

```bash
terraform output public_ip        # → DEPLOY_HOST
terraform output backup_bucket    # → S3_BUCKET in infra/.env
```

## What it does not do

- It does not create the key pair (that is an account-level secret you keep).
- It does not run `provision-host.sh`, `issue-cert.sh` or the compose stack.
- It does not create the deploy user or the GitHub secrets — see
  `docs/AWS_SETUP.md` §1 and §6.
- It does not manage the budget alarm; that is a Billing console step
  (`docs/AWS_SETUP.md` §0).

## State

State is local and ignored by git (`.gitignore` covers `.terraform/`,
`*.tfstate`, `*.tfplan`, `*.tfvars`). For a team, move it to an S3 backend with
a lock table; for one host it is fine on disk.

## Verified

`terraform fmt -check` clean, `terraform validate` → *The configuration is
valid*, and `terraform plan` against the account → **16 to add, 0 to change,
0 to destroy** (2026-12-21). The plan was not applied: the live host and
bucket already exist and were created by hand, so the first `apply` would
create a second, parallel set. To adopt the existing resources instead, use
`terraform import` for each one before applying.
