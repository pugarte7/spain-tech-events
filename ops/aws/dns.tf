# The site's DNS zone. No wildcard: a name the site does not use does not exist.
# The CAA records are the ones the zone had at Vercel; ACM needs Amazon's.

resource "aws_route53_zone" "site" {
  name = var.site_host
}

# The bare name and www, over IPv4 and IPv6.
resource "aws_route53_record" "site" {
  for_each = { for p in setproduct([var.site_host, local.www_host], ["A", "AAAA"]) : "${p[0]} ${p[1]}" => p }
  zone_id  = aws_route53_zone.site.zone_id
  name     = each.value[0]
  type     = each.value[1]
  alias {
    name                   = aws_cloudfront_distribution.edge.domain_name
    zone_id                = aws_cloudfront_distribution.edge.hosted_zone_id
    evaluate_target_health = false
  }
}

# ACM renews the certificate only while these answer.
resource "aws_route53_record" "cert" {
  for_each        = { for o in aws_acm_certificate.edge.domain_validation_options : o.domain_name => o }
  zone_id         = aws_route53_zone.site.zone_id
  name            = each.value.resource_record_name
  type            = each.value.resource_record_type
  ttl             = 300
  records         = [each.value.resource_record_value]
  allow_overwrite = true
}

resource "aws_route53_record" "caa" {
  zone_id = aws_route53_zone.site.zone_id
  name    = var.site_host
  type    = "CAA"
  ttl     = 3600
  records = [for ca in ["amazon.com", "letsencrypt.org", "pki.goog", "sectigo.com"] : "0 issue \"${ca}\""]
}

resource "aws_route53_record" "txt" {
  count   = length(var.txt) > 0 ? 1 : 0
  zone_id = aws_route53_zone.site.zone_id
  name    = var.site_host
  type    = "TXT"
  ttl     = 3600
  records = var.txt
}
