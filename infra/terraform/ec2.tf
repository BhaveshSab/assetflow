# The host: one t3.micro, 20 GB gp3, behind a security group that opens only
# 22, 80 and 443. The Elastic IP keeps the address stable across a rebuild.

resource "aws_security_group" "host" {
  name        = "${var.project}-host"
  description = "AssetFlow host: SSH, HTTP and HTTPS only"
  vpc_id      = data.aws_vpc.default.id

  tags = merge(var.tags, { Name = "${var.project}-host" })
}

resource "aws_vpc_security_group_ingress_rule" "ssh" {
  security_group_id = aws_security_group.host.id
  description       = "SSH administration"
  cidr_ipv4         = var.allowed_ssh_cidr
  from_port         = 22
  to_port           = 22
  ip_protocol       = "tcp"
}

resource "aws_vpc_security_group_ingress_rule" "http" {
  security_group_id = aws_security_group.host.id
  description       = "HTTP: redirect to HTTPS and the ACME challenge"
  cidr_ipv4         = "0.0.0.0/0"
  from_port         = 80
  to_port           = 80
  ip_protocol       = "tcp"
}

resource "aws_vpc_security_group_ingress_rule" "https" {
  security_group_id = aws_security_group.host.id
  description       = "HTTPS: the application"
  cidr_ipv4         = "0.0.0.0/0"
  from_port         = 443
  to_port           = 443
  ip_protocol       = "tcp"
}

resource "aws_vpc_security_group_egress_rule" "all" {
  security_group_id = aws_security_group.host.id
  description       = "Outbound: package installs, image pulls, S3"
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "-1"
}

resource "aws_instance" "host" {
  ami                    = var.ami_id
  instance_type          = var.instance_type
  key_name               = var.key_name
  vpc_security_group_ids = [aws_security_group.host.id]
  subnet_id              = data.aws_subnets.default.ids[0]
  iam_instance_profile   = aws_iam_instance_profile.server.name

  root_block_device {
    volume_size = var.root_volume_size
    volume_type = "gp3"
  }

  # The instance is disposable: terminate it and rebuild from the backup.
  instance_initiated_shutdown_behavior = "terminate"

  metadata_options {
    http_tokens = "required" # IMDSv2 only
  }

  tags = merge(var.tags, { Name = "${var.project}-production-server" })
}

resource "aws_eip" "host" {
  domain   = "vpc"
  instance = aws_instance.host.id

  tags = merge(var.tags, { Name = "${var.project}-host" })
}
