# The function behind /mcp and /api/stars (handler.mjs), on ARM. Terraform makes
# it with a placeholder that answers 503; a deploy puts the code in
# (scripts/deploy_aws.sh) and Terraform leaves that code alone afterwards.
#
# It is reached through its function URL, which is public: CloudFront cannot
# sign a POST's body for one, so the distribution sends a header only the two
# know and handler.mjs refuses a request without it. That value is made here,
# so whoever can read the state or the distribution can read it.

locals {
  function_name = "ste-web"
}

data "archive_file" "placeholder" {
  type        = "zip"
  output_path = "${path.module}/.terraform/placeholder.zip"
  source {
    filename = "ops/aws/handler.mjs"
    content  = "export const handler = async () => ({ statusCode: 503, body: \"Not deployed yet\\n\" });\n"
  }
}

resource "random_password" "origin" {
  length  = 48
  special = false
}

# Errors and each call's duration, no address.
resource "aws_cloudwatch_log_group" "web" {
  name              = "/aws/lambda/${local.function_name}"
  retention_in_days = 30
}

data "aws_iam_policy_document" "lambda" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

data "aws_iam_policy_document" "web" {
  statement {
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.web.arn}:*"]
  }
}

resource "aws_iam_role" "web" {
  name                 = local.function_name
  permissions_boundary = local.boundary
  assume_role_policy   = data.aws_iam_policy_document.lambda.json
}

resource "aws_iam_role_policy" "web" {
  name   = "run"
  role   = aws_iam_role.web.id
  policy = data.aws_iam_policy_document.web.json
}

resource "aws_lambda_function" "web" {
  function_name = local.function_name
  role          = aws_iam_role.web.arn
  runtime       = "nodejs24.x"
  architectures = ["arm64"]
  handler       = "ops/aws/handler.handler"
  memory_size   = 1769 # a whole processor, for the cold start
  timeout       = 60

  reserved_concurrent_executions = var.max_concurrency
  filename                       = data.archive_file.placeholder.output_path
  source_code_hash               = data.archive_file.placeholder.output_base64sha256
  environment {
    variables = {
      STE_ENV               = "production"
      SITE_HOST             = var.site_host
      ORIGIN_SECRET         = random_password.origin.result
      POSTHOG_PROJECT_TOKEN = var.posthog_project_token
    }
  }
  depends_on = [aws_cloudwatch_log_group.web, aws_iam_role_policy.web]
  lifecycle {
    ignore_changes = [filename, source_code_hash] # the code is a deploy's
  }
}

resource "aws_lambda_function_url" "web" {
  function_name      = aws_lambda_function.web.function_name
  authorization_type = "NONE"
}

# A public function URL needs both: the right to call the URL and the right to
# invoke the function through it.
resource "aws_lambda_permission" "url" {
  statement_id           = "FunctionUrl"
  action                 = "lambda:InvokeFunctionUrl"
  function_name          = aws_lambda_function.web.function_name
  principal              = "*"
  function_url_auth_type = "NONE"
}

resource "aws_lambda_permission" "invoke" {
  statement_id             = "FunctionUrlInvoke"
  action                   = "lambda:InvokeFunction"
  function_name            = aws_lambda_function.web.function_name
  principal                = "*"
  invoked_via_function_url = true
}
