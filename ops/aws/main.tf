# The site and the MCP server on AWS, in Spain (eu-south-2). Nothing of the
# account is written in these files: its number comes from whoever applies them.
#
#   main.tf            what the owner sets (terraform.tfvars, kept out of git)
#   site.tf            the bucket _site/public is uploaded to, read only by the distribution
#   function.tf        the function that answers /mcp and /api/stars (handler.mjs)
#   edge.tf            CloudFront before both, and the certificate
#   viewer-request.js  www, exploit probes, short addresses and index.html, at the edge
#   dns.tf             the DNS zone
#   deploy.tf          the role GitHub Actions takes to publish (daily.yml, scripts/deploy_aws.sh)
#
# The state is in the account's own private bucket, under this project's key:
#   terraform init -backend-config="bucket=STATE_BUCKET" -backend-config="key=ste/terraform.tfstate" \
#     -backend-config="region=eu-south-2" -backend-config="use_lockfile=true"
#
# In order: apply, with the certificate's records (output cert_records) in the
# DNS that answers at the time; deploy; check the site at output edge_domain;
# live = true and apply; then the registrar gets output nameservers.

terraform {
  required_version = ">= 1.11"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
    archive = {
      source  = "hashicorp/archive"
      version = "~> 2.0"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.0"
    }
  }
  backend "s3" {}
}

provider "aws" {
  region = "eu-south-2"
  default_tags {
    tags = { project = "ste" }
  }
}

variable "site_host" {
  description = "The site's bare name. www goes to it."
  type        = string
  default     = "spaintechevents.com"
}

variable "live" {
  description = "true: the distribution answers the site's name and www with the certificate, which must be issued. false: only its own cloudfront.net name."
  type        = bool
  default     = false
}

variable "txt" {
  description = "TXT records of the bare name, such as the one that proves the domain to a search console."
  type        = list(string)
  default     = []
}

variable "boundary" {
  description = "The name of the permissions boundary every role in the account carries, if it has one. Empty: none."
  type        = string
  default     = ""
}

variable "github_subject" {
  description = "The repository whose main branch may publish, as GitHub's token names it: the sub_claim_prefix of `gh api repos/OWNER/NAME/actions/oidc/customization/sub`. With ids, so a repository that takes the name later is not it."
  type        = string
  default     = "repo:pugarte7@99680272/spain-tech-events@1460001250"
}

variable "max_concurrency" {
  description = "The most copies of the function that run at once, which bounds what a flood can cost. -1: the account's own limit."
  type        = number
  default     = 50
}

variable "posthog_project_token" {
  description = "The PostHog project the function sends its MCP events to (public by design). Empty: it sends none."
  type        = string
  default     = ""
}

data "aws_caller_identity" "this" {}

locals {
  account  = data.aws_caller_identity.this.account_id
  boundary = var.boundary == "" ? null : "arn:aws:iam::${local.account}:policy/${var.boundary}"
  www_host = "www.${var.site_host}"
}

output "cert_records" {
  description = "The CNAME records ACM needs to issue the certificate (name -> value)."
  value       = { for o in aws_acm_certificate.edge.domain_validation_options : o.resource_record_name => o.resource_record_value }
}

output "edge_domain" {
  description = "Where the site answers before its own name points here."
  value       = aws_cloudfront_distribution.edge.domain_name
}

output "nameservers" {
  description = "The nameservers the domain's registrar is given."
  value       = aws_route53_zone.site.name_servers
}

output "edge_id" {
  description = "Repository secret AWS_DISTRIBUTION."
  value       = aws_cloudfront_distribution.edge.id
}

output "site_bucket" {
  description = "Repository secret AWS_SITE_BUCKET."
  value       = aws_s3_bucket.site.bucket
}

output "deploy_role" {
  description = "Repository secret AWS_DEPLOY_ROLE."
  value       = aws_iam_role.deploy.arn
}
