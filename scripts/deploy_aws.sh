#!/usr/bin/env bash
# Publishes the built _site/public and the function's code to AWS (ops/aws): what
# daily.yml runs with the role of ops/aws/deploy.tf, and what the owner can run
# by hand with their own session.
#   AWS_SITE_BUCKET=... AWS_DISTRIBUTION=... scripts/deploy_aws.sh
#
# In this order on purpose. The files first. Then the edge's copies are thrown
# out and that is waited for. The function last: a new instance reads the index
# from the site, so it must find the new one.
set -euo pipefail
: "${AWS_SITE_BUCKET:?the bucket of ops/aws output site_bucket}"
: "${AWS_DISTRIBUTION:?the distribution of ops/aws output edge_id}"
cd "$(dirname "$0")/.."
site=_site/public

# A build that stopped half way is not published over a working site.
for built in index.html app.js style.css api/v1/events.json .well-known/skills/index.json; do
  test -s "$site/$built" || { echo "::error::$built is missing: not deploying"; exit 1; }
done

upload() {
  aws s3 sync "$site" "s3://$AWS_SITE_BUCKET" --only-show-errors \
    --cache-control "public, max-age=0, must-revalidate" "$@"
}
# By type, so that text carries its charset. The rest (images, fonts) as its
# name says, and what this build no longer has is removed.
upload --exclude "*" --include "*.html" --content-type "text/html; charset=utf-8"
upload --exclude "*" --include "*.json" --content-type "application/json; charset=utf-8"
upload --exclude "*" --include "*.txt" --content-type "text/plain; charset=utf-8"
upload --exclude "*" --include "*.xml" --content-type "application/xml; charset=utf-8"
upload --exclude "*" --include "*.md" --content-type "text/markdown; charset=utf-8"
upload --exclude "*" --include "*.js" --content-type "text/javascript; charset=utf-8"
upload --exclude "*" --include "*.css" --content-type "text/css; charset=utf-8"
upload --exclude "*" --include "*.webmanifest" --content-type "application/manifest+json"
upload --delete

invalidation=$(aws cloudfront create-invalidation --distribution-id "$AWS_DISTRIBUTION" --paths "/*" \
  --query Invalidation.Id --output text)
aws cloudfront wait invalidation-completed --distribution-id "$AWS_DISTRIBUTION" --id "$invalidation"

# The keys that count users live only in the function's package (api/_callers.js),
# so they go from the one in use to the next. The first time there are none. If
# the package cannot be read the deploy stops here, with the function and its
# keys as they were. The log is public: nothing here may print a key.
keys=$(mktemp -d)
trap 'rm -rf "$keys" "${zip:-}"' EXIT
package=$(aws lambda get-function --function-name ste-web --query Code.Location --output text)
curl -fsS --retry 3 -o "$keys/in-use.zip" "$package"
unzip -tqq "$keys/in-use.zip" > /dev/null
unzip -p "$keys/in-use.zip" caller-keys.json > "$keys/in-use.json" 2> /dev/null || test ! -s "$keys/in-use.json"
node scripts/caller-keys.mjs "$keys/in-use.json" > "$keys/caller-keys.json"

# The files as they are in the repository, so handler.mjs finds api/ where it
# imports it from. package.json says they are modules.
zip="${RUNNER_TEMP:-${TMPDIR:-/tmp}}/ste-function.zip"
rm -f "$zip"
zip -qr "$zip" api web/fonts web/calendar.js web/code.js web/icon-128.png data/municipalities.json data/places.json ops/aws/handler.mjs package.json
zip -qj "$zip" "$keys/caller-keys.json"
aws lambda update-function-code --function-name ste-web --zip-file "fileb://$zip" --query CodeSha256 --output text > /dev/null
aws lambda wait function-updated-v2 --function-name ste-web
echo "Deployed: site uploaded, edge invalidated, function updated."
