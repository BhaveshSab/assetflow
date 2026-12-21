# AssetFlow — the AWS resources behind the self-hosted deployment.
#
# What this manages (and what it deliberately does not):
#
#   * one EC2 instance (t3.micro, Ubuntu, 20 GB gp3) with an Elastic IP
#   * one security group: 22, 80, 443 in; everything else closed
#   * one private S3 bucket for the nightly pg_dump: versioned, SSE-S3,
#     public access blocked, TLS-only policy, lifecycle to Glacier IR
#   * the instance role and instance profile the host uses for S3 (no keys)
#
# It does NOT manage the application itself: Docker, the compose stack, the
# certificate and the database are provisioned by infra/scripts/provision-host.sh
# on the host. Terraform stops at the AWS account boundary.
#
# The values below are the ones the live deployment actually uses (read back
# from the account on 2026-12-21): t3.micro in ap-southeast-2, a 20 GB gp3
# volume, the default VPC, and the three inbound ports.

terraform {
  required_version = ">= 1.5"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }
}

provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Project   = "assetflow"
      ManagedBy = "terraform"
    }
  }
}

# The default VPC and one of its public subnets. The live instance sits in
# subnet-01f25dc99e013aa6a (ap-southeast-2b); leaving the subnet unset lets
# AWS pick a default subnet, which is what the console flow does.
data "aws_vpc" "default" {
  default = true
}

data "aws_subnets" "default" {
  filter {
    name   = "vpc-id"
    values = [data.aws_vpc.default.id]
  }
}
