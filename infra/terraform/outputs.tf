output "instance_id" {
  description = "The EC2 instance id"
  value       = aws_instance.host.id
}

output "public_ip" {
  description = "The Elastic IP of the host (use this as DEPLOY_HOST)"
  value       = aws_eip.host.public_ip
}

output "security_group_id" {
  description = "The security group that opens 22, 80 and 443"
  value       = aws_security_group.host.id
}

output "backup_bucket" {
  description = "The private backup bucket (use this as S3_BUCKET)"
  value       = aws_s3_bucket.backups.bucket
}

output "instance_role" {
  description = "The instance profile the host assumes for S3 access"
  value       = aws_iam_instance_profile.server.name
}
