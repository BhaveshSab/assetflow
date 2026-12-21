variable "aws_region" {
  description = "AWS region for the host and the bucket"
  type        = string
  default     = "ap-southeast-2"
}

variable "project" {
  description = "Name prefix for the resources"
  type        = string
  default     = "assetflow"
}

variable "instance_type" {
  description = "EC2 instance type. t3.micro is what the load ramp measured; t3.small if the ramp says so"
  type        = string
  default     = "t3.micro"
}

variable "ami_id" {
  description = "AMI for the host (Ubuntu 24.04 LTS x86-64 in ap-southeast-2)"
  type        = string
  default     = "ami-0dd60a46ecc6eac16"
}

variable "key_name" {
  description = "Existing EC2 key pair for SSH (create it in the console or with aws ec2 create-key-pair)"
  type        = string
  default     = "assetflow-key"
}

variable "allowed_ssh_cidr" {
  description = "Who may reach port 22. Narrow this to your own IP (curl ifconfig.me/32)"
  type        = string
  default     = "0.0.0.0/0"
}

variable "root_volume_size" {
  description = "Root volume size in GB (gp3)"
  type        = number
  default     = 20
}

variable "backup_bucket_name" {
  description = "Globally unique name for the backup bucket"
  type        = string
  default     = "assetflow-backups-bhavesh-2026"
}

variable "backup_retention_days" {
  description = "Days before a backup object expires"
  type        = number
  default     = 365
}

variable "backup_glacier_days" {
  description = "Days before a backup object moves to Glacier Instant Retrieval"
  type        = number
  default     = 30
}

variable "tags" {
  description = "Extra tags applied to every resource"
  type        = map(string)
  default     = {}
}
