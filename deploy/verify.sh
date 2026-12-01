#!/usr/bin/env bash
# Smoke the public path prefix and confirm /mark-six/ still answers.
set -euo pipefail

BASE="${BASE_URL:-http://127.0.0.1}"
fail=0

check() {
  local label="$1" url="$2" expect="$3"
  local code
  code="$(curl -sS -o /tmp/snk-onchain-verify.body -w "%{http_code}" -m 15 "$url" || true)"
  if [[ "$code" != "$expect" ]]; then
    echo "FAIL $label $url -> $code (expected $expect)" >&2
    fail=1
  else
    echo "OK   $label $url -> $code"
  fi
}

check "root index" "$BASE/" 200
if ! grep -q "/mark-six/" /tmp/snk-onchain-verify.body; then
  echo "FAIL root index no longer lists /mark-six/" >&2
  fail=1
fi
if ! grep -q "/snk-onchain-agent/" /tmp/snk-onchain-verify.body; then
  echo "FAIL root index does not list /snk-onchain-agent/" >&2
  fail=1
fi

# mark-six should not become 404/502 after the hook.
mark_code="$(curl -sS -o /dev/null -w "%{http_code}" -m 15 "$BASE/mark-six/" || true)"
if [[ "$mark_code" == "404" || "$mark_code" == "000" || "$mark_code" == "502" || "$mark_code" == "503" ]]; then
  echo "FAIL /mark-six/ returned $mark_code" >&2
  fail=1
else
  echo "OK   /mark-six/ -> $mark_code"
fi

check "ui" "$BASE/snk-onchain-agent/" 200
check "legacy mobile redirect" "$BASE/snk-onchain-agent/mobile" 308
check "legacy mobile slash redirect" "$BASE/snk-onchain-agent/mobile/" 308
check "health" "$BASE/snk-onchain-agent/api/v1/health" 200

echo "note: HTTP 200 is not product acceptance or a publish approval"
exit "$fail"
