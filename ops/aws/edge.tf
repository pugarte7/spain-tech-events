# CloudFront before the bucket and the function: the site's one door.
#
#   /mcp, /api/mcp, /api/stars  the function, asked every time unless its answer
#                               says how long to keep it (/api/stars does)
#   the rest                    the bucket, kept a day at the edge and thrown out
#                               by each deploy; a name it does not have goes to
#                               the function, which answers 404
#
# Browsers are told to ask again each time (the files' own Cache-Control, set at
# upload), so a deploy shows at once. Nothing is logged at CloudFront.
#
# No custom error page: it would also replace the MCP's own error answers.

resource "aws_acm_certificate" "edge" {
  region                    = "us-east-1" # the only one CloudFront reads
  domain_name               = var.site_host
  subject_alternative_names = [local.www_host]
  validation_method         = "DNS"
  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_cloudfront_function" "viewer" {
  name    = "ste-viewer-request"
  runtime = "cloudfront-js-2.0"
  comment = "www, exploit probes, short addresses and index.html"
  publish = true
  code    = replace(file("${path.module}/viewer-request.js"), "$${site_host}", var.site_host)
}

# Query strings are left out of the key: ?lang and ?event are read by the page.
resource "aws_cloudfront_cache_policy" "site" {
  name        = "ste-site"
  min_ttl     = 86400
  default_ttl = 86400
  max_ttl     = 86400
  parameters_in_cache_key_and_forwarded_to_origin {
    enable_accept_encoding_brotli = true
    enable_accept_encoding_gzip   = true
    cookies_config {
      cookie_behavior = "none"
    }
    headers_config {
      header_behavior = "none"
    }
    query_strings_config {
      query_string_behavior = "none"
    }
  }
}

# The function's answers: only as long as each one says (s-maxage).
resource "aws_cloudfront_cache_policy" "function" {
  name        = "ste-function"
  min_ttl     = 0
  default_ttl = 0
  max_ttl     = 86400
  parameters_in_cache_key_and_forwarded_to_origin {
    enable_accept_encoding_brotli = true
    enable_accept_encoding_gzip   = true
    cookies_config {
      cookie_behavior = "none"
    }
    headers_config {
      header_behavior = "none"
    }
    query_strings_config {
      query_string_behavior = "none"
    }
  }
}

# What the function reads of a request. Never Host: a function URL answers only
# to its own name. Ten headers is CloudFront's limit for a policy.
resource "aws_cloudfront_origin_request_policy" "function" {
  name = "ste-function"
  cookies_config {
    cookie_behavior = "none"
  }
  headers_config {
    header_behavior = "whitelist"
    headers {
      items = [
        "CloudFront-Viewer-Country", "Content-Type", "Mcp-Method", "Mcp-Name", "Mcp-Protocol-Version",
        "Mcp-Session-Id", "User-Agent", "X-Anthropic-Client", "X-Ste-Host", "X-Ste-Internal",
      ]
    }
  }
  query_strings_config {
    query_string_behavior = "all"
  }
}

# The JSON and the pages are for anyone to read from any page. Two years of
# HTTPS only.
resource "aws_cloudfront_response_headers_policy" "site" {
  name = "ste-site"
  cors_config {
    access_control_allow_credentials = false
    origin_override                  = true
    access_control_allow_origins {
      items = ["*"]
    }
    access_control_allow_methods {
      items = ["GET", "HEAD"]
    }
    access_control_allow_headers {
      items = ["*"]
    }
  }
  security_headers_config {
    strict_transport_security {
      access_control_max_age_sec = 63072000
      override                   = true
    }
  }
}

# The function writes its own CORS headers.
resource "aws_cloudfront_response_headers_policy" "function" {
  name = "ste-function"
  security_headers_config {
    strict_transport_security {
      access_control_max_age_sec = 63072000
      override                   = true
    }
  }
}

resource "aws_cloudfront_distribution" "edge" {
  enabled         = true
  comment         = var.site_host
  aliases         = var.live ? [var.site_host, local.www_host] : []
  is_ipv6_enabled = true
  http_version    = "http2and3"
  price_class     = "PriceClass_All" # agents call from everywhere

  origin {
    origin_id                = "site"
    domain_name              = aws_s3_bucket.site.bucket_regional_domain_name
    origin_access_control_id = aws_cloudfront_origin_access_control.site.id
  }

  origin {
    origin_id   = "function"
    domain_name = trimsuffix(trimprefix(aws_lambda_function_url.web.function_url, "https://"), "/")
    custom_origin_config {
      http_port              = 80
      https_port             = 443
      origin_protocol_policy = "https-only"
      origin_ssl_protocols   = ["TLSv1.2"]
      origin_read_timeout    = 60
    }
    custom_header {
      name  = "x-origin-secret"
      value = random_password.origin.result
    }
  }

  origin_group {
    origin_id = "site-or-function"
    failover_criteria {
      status_codes = [403, 404]
    }
    member {
      origin_id = "site"
    }
    member {
      origin_id = "function"
    }
  }

  dynamic "ordered_cache_behavior" {
    for_each = ["/mcp", "/mcp/", "/api/mcp", "/api/events", "/api/stars"]
    content {
      path_pattern               = ordered_cache_behavior.value
      target_origin_id           = "function"
      viewer_protocol_policy     = "redirect-to-https"
      allowed_methods            = ["GET", "HEAD", "OPTIONS", "PUT", "POST", "PATCH", "DELETE"]
      cached_methods             = ["GET", "HEAD"]
      cache_policy_id            = aws_cloudfront_cache_policy.function.id
      origin_request_policy_id   = aws_cloudfront_origin_request_policy.function.id
      response_headers_policy_id = aws_cloudfront_response_headers_policy.function.id
      compress                   = true
      function_association {
        event_type   = "viewer-request"
        function_arn = aws_cloudfront_function.viewer.arn
      }
    }
  }

  default_cache_behavior {
    target_origin_id           = "site-or-function"
    viewer_protocol_policy     = "redirect-to-https"
    allowed_methods            = ["GET", "HEAD"]
    cached_methods             = ["GET", "HEAD"]
    cache_policy_id            = aws_cloudfront_cache_policy.site.id
    response_headers_policy_id = aws_cloudfront_response_headers_policy.site.id
    compress                   = true
    function_association {
      event_type   = "viewer-request"
      function_arn = aws_cloudfront_function.viewer.arn
    }
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  viewer_certificate {
    cloudfront_default_certificate = !var.live
    acm_certificate_arn            = var.live ? aws_acm_certificate.edge.arn : null
    ssl_support_method             = var.live ? "sni-only" : null
    minimum_protocol_version       = var.live ? "TLSv1.2_2021" : "TLSv1"
  }
}
