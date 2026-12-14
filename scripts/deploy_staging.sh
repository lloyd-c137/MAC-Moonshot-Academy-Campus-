#!/usr/bin/env bash
set -euo pipefail

if [[ "${MAC_DEPLOY_TARGET:-}" != "staging" ]]; then
  echo "Refusing deploy. Set MAC_DEPLOY_TARGET=staging explicitly." >&2
  exit 2
fi
config="${MAC_STAGING_WRANGLER_CONFIG:-wrangler.staging.toml}"
if [[ ! -f "$config" ]]; then
  echo "Missing local staging config: $config (copy wrangler.staging.toml.example and supply a separate Staging D1 ID)." >&2
  exit 2
fi
if rg -q 'REPLACE_WITH_|database_id\s*=\s*""' "$config"; then
  echo "Staging config still contains placeholder resource IDs." >&2
  exit 2
fi
if ! rg -q '^name\s*=\s*"mac-mvp-staging"' "$config" || ! rg -q '^MAC_ENV\s*=\s*"staging"' "$config"; then
  echo "Config must target only mac-mvp-staging with MAC_ENV=staging." >&2
  exit 2
fi
if ! rg -q '^database_name\s*=\s*"mac-mvp-staging"' "$config"; then
  echo "Staging deployment must bind its dedicated D1; Production general is forbidden." >&2
  exit 2
fi
python3 scripts/validate_staging_config.py "$config"
if ! command -v npx >/dev/null || ! command -v rg >/dev/null; then
  echo "Requires npx and ripgrep." >&2
  exit 2
fi

echo "Checking the isolated private staging bucket and remote database binding..."
npx wrangler r2 bucket info mac-mvp-staging >/dev/null
npx wrangler d1 list --json | node -e '
  let s=""; process.stdin.on("data",d=>s+=d).on("end",()=>{
    const items=JSON.parse(s); const found=Array.isArray(items) && items.some(x=>x.name==="mac-mvp-staging");
    if(!found){ console.error("Dedicated mac-mvp-staging D1 is not present. No migration or deployment was run."); process.exit(2); }
  });'

echo "Applying migrations to the dedicated staging D1..."
npx wrangler d1 migrations apply mac-mvp-staging --remote --config "$config"
npm run build
echo "Deploying only the isolated mac-mvp-staging Pages project..."
if [[ -e wrangler.toml ]]; then
  echo "Refusing to replace existing root wrangler.toml; Pages requires its config at the project root." >&2
  exit 2
fi
cp "$config" wrangler.toml
trap 'rm -f wrangler.toml' EXIT
npx wrangler pages deploy dist --project-name mac-mvp-staging --branch staging
