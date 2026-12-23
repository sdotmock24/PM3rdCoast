variable "region" {
  description = "Primary region for the app."
  type        = string
  default     = "us-west-2"
}

variable "domain_name" {
  description = "Hostname the app is served on."
  type        = string
  default     = "pm.sdotmock.com"
}

variable "hosted_zone_name" {
  description = "Existing Route 53 public hosted zone."
  type        = string
  default     = "sdotmock.com"
}

variable "github_repo" {
  description = "owner/repo, used for tags."
  type        = string
}
