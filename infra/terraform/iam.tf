# The instance role: the host writes backups with it, no access key on disk.
# It may touch one bucket and one prefix, and nothing else.

data "aws_iam_policy_document" "ec2_assume" {
  statement {
    effect  = "Allow"
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["ec2.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "server" {
  name               = "AssetFlowEC2Role"
  assume_role_policy = data.aws_iam_policy_document.ec2_assume.json

  tags = merge(var.tags, { Name = "${var.project}-server" })
}

data "aws_iam_policy_document" "backup_bucket_only" {
  statement {
    sid    = "BackupBucketOnly"
    effect = "Allow"

    actions = [
      "s3:PutObject",
      "s3:GetObject",
      "s3:DeleteObject",
      "s3:ListBucket",
    ]

    resources = [
      aws_s3_bucket.backups.arn,
      "${aws_s3_bucket.backups.arn}/assetflow/*",
    ]
  }
}

resource "aws_iam_role_policy" "backup_bucket_only" {
  name   = "assetflow-backup-bucket"
  role   = aws_iam_role.server.id
  policy = data.aws_iam_policy_document.backup_bucket_only.json
}

resource "aws_iam_instance_profile" "server" {
  name = "AssetFlowEC2Role"
  role = aws_iam_role.server.name
}
