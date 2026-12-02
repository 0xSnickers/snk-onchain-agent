#!/usr/bin/env bash
# Smoke the public path prefix, confirm pre-existing shared-gateway locations
# still answer, and guard against host-runtime regressions (TradingView JS,
# native-prices RPC, API CLIs).
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
REPO="${REPO:-$(cd "$here/.." && pwd)}"
ENV_FILE="${ENV_FILE:-$REPO/deploy/.env}"
EXISTING_ENV_FILE="${EXISTING_ENV_FILE:-}"

read_env_key() {
  local file="$1" key="$2"
  [[ -n "$file" && -f "$file" ]] || return 0
  python3 - "$file" "$key" <<'END_READ_KEY_PY'
from pathlib import Path
import sys
path, key = Path(sys.argv[1]), sys.argv[2]
val = ""
for raw in path.read_text(encoding="utf-8").splitlines():
    s = raw.strip()
    if not s or s.startswith("#") or "=" not in s:
        continue
    k, v = s.split("=", 1)
    if k.strip() == key:
        val = v.strip().strip('"').strip("'")
print(val, end="")
END_READ_KEY_PY
}

resolve_setting() {
  local key="$1" default_val="${2:-}" val=""
  val="${!key:-}"
  if [[ -z "$val" && -f "$ENV_FILE" ]]; then
    val="$(read_env_key "$ENV_FILE" "$key")"
  fi
  if [[ -z "$val" && -n "$EXISTING_ENV_FILE" && -f "$EXISTING_ENV_FILE" ]]; then
    val="$(read_env_key "$EXISTING_ENV_FILE" "$key")"
  fi
  if [[ -z "$val" ]]; then
    val="$default_val"
  fi
  printf '%s' "$val"
}

BASE="${BASE_URL:-http://127.0.0.1}"
COMPOSE_PROJECT_NAME="$(resolve_setting COMPOSE_PROJECT_NAME "snk-onchain-agent")"
GATEWAY_PROTECTED_PATHS="$(resolve_setting GATEWAY_PROTECTED_PATHS "")"
fail=0

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT
BODY_FILE="$TMP_DIR/body"

check() {
  local label="$1" url="$2" expect="$3"
  local code
  code="$(curl -sS -o "$BODY_FILE" -w "%{http_code}" -m 15 "$url" || true)"
  if [[ "$code" != "$expect" ]]; then
    echo "FAIL $label $url -> $code (expected $expect)" >&2
    fail=1
  else
    echo "OK   $label $url -> $code"
  fi
}

check_tradingview_js() {
  local url="$BASE/snk-onchain-agent/tradingview/charting_library/charting_library.standalone.js"
  local meta code content_type
  meta="$(curl -sS -o "$BODY_FILE" -w "%{http_code}\t%{content_type}" -m 15 "$url" || true)"
  code="${meta%%$'\t'*}"
  content_type="${meta#*$'\t'}"
  if [[ "$meta" != *$'\t'* ]]; then
    content_type=""
  fi
  if [[ "$code" != "200" ]]; then
    echo "FAIL tradingview js $url -> $code (expected 200)" >&2
    fail=1
    return
  fi
  local ct_lower
  ct_lower="$(printf '%s' "$content_type" | tr '[:upper:]' '[:lower:]')"
  if [[ "$ct_lower" != *javascript* ]]; then
    echo "FAIL tradingview js $url -> Content-Type '$content_type' is not JavaScript (SPA HTML fallback?)" >&2
    fail=1
    return
  fi
  if ! python3 - "$BODY_FILE" <<'END_TV_CHECK_PY'
from pathlib import Path
import sys
raw = Path(sys.argv[1]).read_bytes()
head = raw[:512].lstrip().lower()
if not head:
    sys.exit("empty response body")
if head.startswith((b"<!doctype", b"<html", b"<head", b"<")):
    sys.exit("response body looks like HTML instead of JavaScript")
END_TV_CHECK_PY
  then
    echo "FAIL tradingview js $url -> body is empty or HTML instead of JavaScript" >&2
    fail=1
    return
  fi
  echo "OK   tradingview js $url -> 200 ($content_type)"
}

check_native_prices() {
  local url="$BASE/snk-onchain-agent/api/v1/market/native-prices"
  local code summary
  code="$(curl -sS -o "$BODY_FILE" -w "%{http_code}" -m 20 "$url" || true)"
  if grep -q "TOKEN_RPC_UNSET" "$BODY_FILE" 2>/dev/null; then
    echo "FAIL native-prices $url -> $code (TOKEN_RPC_UNSET; check BSC_RPC_URL in deploy/.env or RPC_ENV_FILE)" >&2
    fail=1
    return
  fi
  if [[ "$code" != "200" ]]; then
    local err_code
    err_code="$(python3 - "$BODY_FILE" <<'END_ERR_CODE_PY' 2>/dev/null || true
import json, sys
from pathlib import Path
try:
    obj = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    if isinstance(obj, dict) and "code" in obj:
        print(obj["code"], end="")
except Exception:
    pass
END_ERR_CODE_PY
)"
    echo "FAIL native-prices $url -> $code (expected 200${err_code:+, code=$err_code})" >&2
    fail=1
    return
  fi
  if ! summary="$(python3 - "$BODY_FILE" <<'END_PRICES_PY'
import json, re, sys
from decimal import Decimal
from pathlib import Path

PRICE_RE = re.compile(r"^\d+(?:\.\d+)?$")

raw = Path(sys.argv[1]).read_text(encoding="utf-8")
if "TOKEN_RPC_UNSET" in raw:
    sys.stderr.write("response mentions TOKEN_RPC_UNSET\n")
    sys.exit(1)
obj = json.loads(raw)
if not isinstance(obj, dict):
    sys.stderr.write("response is not a JSON object\n")
    sys.exit(1)
if obj.get("code") == "TOKEN_RPC_UNSET":
    sys.stderr.write("error code TOKEN_RPC_UNSET\n")
    sys.exit(1)
payload = obj.get("data") if isinstance(obj.get("data"), dict) else obj
source = payload.get("source")
if "bnbPriceUsd" not in payload or "solPriceUsd" not in payload:
    sys.stderr.write("missing bnbPriceUsd/solPriceUsd fields\n")
    sys.exit(1)
bnb = payload["bnbPriceUsd"]
sol = payload["solPriceUsd"]
def is_price_str(v):
    return isinstance(v, str) and bool(PRICE_RE.match(v)) and Decimal(v) > 0
def is_valid_leg(v):
    return v is None or is_price_str(v)
if (
    source != "CHAINLINK"
    or not (is_valid_leg(bnb) and is_valid_leg(sol))
    or not (is_price_str(bnb) or is_price_str(sol))
):
    sys.stderr.write(f"unexpected payload shape (source={source})\n")
    sys.exit(1)
fmt = lambda v: "null" if v is None else v
print(f"source={source} bnb={fmt(bnb)} sol={fmt(sol)}")
END_PRICES_PY
)"; then
    echo "FAIL native-prices $url -> invalid JSON or missing CHAINLINK quote" >&2
    fail=1
    return
  fi
  echo "OK   native-prices $url -> 200 ($summary)"
}

discover_api_container() {
  if [[ -n "${API_CONTAINER:-}" ]]; then
    printf '%s' "$API_CONTAINER"
    return 0
  fi
  local cid=""
  cid="$(docker ps -q \
    --filter "label=com.docker.compose.project=${COMPOSE_PROJECT_NAME}" \
    --filter "label=com.docker.compose.service=api" \
    --filter "status=running" 2>/dev/null | head -n 1 || true)"
  if [[ -z "$cid" ]]; then
    cid="$(docker ps -q \
      --filter "label=com.docker.compose.service=api" \
      --filter "name=${COMPOSE_PROJECT_NAME}" \
      --filter "status=running" 2>/dev/null | head -n 1 || true)"
  fi
  printf '%s' "$cid"
}

check_api_cli_mounts() {
  if ! command -v docker >/dev/null 2>&1; then
    echo "FAIL api cli mounts -> docker command not found" >&2
    fail=1
    return
  fi
  local cid
  cid="$(discover_api_container)"
  if [[ -z "$cid" ]]; then
    echo "FAIL api cli mounts -> no running api container found for compose project '$COMPOSE_PROJECT_NAME'" >&2
    fail=1
    return
  fi
  local mounts
  mounts="$(docker inspect --format '{{range .Mounts}}{{.Destination}}{{println}}{{end}}' "$cid" 2>/dev/null || true)"
  local mount_missing=0 dest
  for dest in /opt/snk-clis /var/lib/snk-cli-state/baw /root/.config/gmgn; do
    if ! printf '%s\n' "$mounts" | grep -Fxq "$dest"; then
      echo "FAIL api cli mounts -> container $cid is missing mount destination $dest" >&2
      mount_missing=1
    fi
  done
  if [[ "$mount_missing" -ne 0 ]]; then
    fail=1
    return
  fi
  if ! docker exec "$cid" sh -c \
    'test -x /opt/snk-clis/bin/baw && test -x /opt/snk-clis/bin/gmgn-cli && test -d /var/lib/snk-cli-state/baw && test -d /root/.config/gmgn' \
    >/dev/null 2>&1; then
    echo "FAIL api cli mounts -> container $cid missing executable /opt/snk-clis/bin/{baw,gmgn-cli} or state dirs" >&2
    fail=1
    return
  fi
  echo "OK   api cli mounts -> container $cid has /opt/snk-clis/bin/{baw,gmgn-cli} and state dirs"
}

probe_protected_path() {
  local raw_path="$1"
  local path="$raw_path"
  [[ "$path" == /* ]] || path="/$path"
  local code
  code="$(curl -sS -o /dev/null -w "%{http_code}" -m 15 "${BASE%/}${path}" || true)"
  if [[ "$code" == "404" || "$code" == "000" || "$code" == "502" || "$code" == "503" ]]; then
    echo "FAIL $path returned $code" >&2
    fail=1
  else
    echo "OK   $path -> $code"
  fi
}

check_shared_gateway_coexistence() {
  if ! grep -Fq "/snk-onchain-agent/" "$BODY_FILE"; then
    echo "FAIL root index does not list /snk-onchain-agent/" >&2
    fail=1
  fi

  local paths_output="" p=""
  if [[ -n "$GATEWAY_PROTECTED_PATHS" ]]; then
    paths_output="$(python3 - "$GATEWAY_PROTECTED_PATHS" <<'END_SPLIT_PATHS_PY'
import re, sys
seen = []
for tok in re.split(r"[\s,]+", sys.argv[1].strip()):
    if tok and tok not in seen:
        seen.append(tok)
for item in seen:
    print(item)
END_SPLIT_PATHS_PY
)"
    while IFS= read -r p; do
      [[ -n "$p" ]] || continue
      if ! grep -Fq "$p" "$BODY_FILE"; then
        echo "FAIL root index no longer lists $p" >&2
        fail=1
      fi
      probe_protected_path "$p"
    done <<< "$paths_output"
    return
  fi

  # When GATEWAY_PROTECTED_PATHS is not explicitly configured, still smoke-check
  # any sibling project paths advertised in the gateway's "Available projects:" index.
  paths_output="$(python3 - "$BODY_FILE" <<'END_DISCOVER_PATHS_PY'
from pathlib import Path
import re, sys
text = Path(sys.argv[1]).read_text(encoding="utf-8", errors="ignore")
m = re.search(r"Available projects:\s*([^\r\n]+)", text)
if not m:
    sys.exit(0)
seen = []
for tok in re.split(r"[\s,]+", m.group(1).strip()):
    if tok == "/snk-onchain-agent/":
        continue
    if re.fullmatch(r"/[A-Za-z0-9._-]+/", tok) and tok not in seen:
        seen.append(tok)
for item in seen:
    print(item)
END_DISCOVER_PATHS_PY
)"
  if [[ -z "$paths_output" ]]; then
    echo "INFO no pre-existing sibling paths configured (set GATEWAY_PROTECTED_PATHS to enforce)"
    return
  fi
  while IFS= read -r p; do
    [[ -n "$p" ]] || continue
    probe_protected_path "$p"
  done <<< "$paths_output"
}

check "root index" "$BASE/" 200
check_shared_gateway_coexistence

check "ui" "$BASE/snk-onchain-agent/" 200
check "legacy mobile redirect" "$BASE/snk-onchain-agent/mobile" 308
check "legacy mobile slash redirect" "$BASE/snk-onchain-agent/mobile/" 308
check "health" "$BASE/snk-onchain-agent/api/v1/health" 200
check_tradingview_js
check_native_prices
check_api_cli_mounts

echo "note: HTTP 200 is not product acceptance or a publish approval"
exit "$fail"
