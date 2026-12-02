#!/usr/bin/env bash
# Offline verification tests for deploy/deploy.sh, deploy/docker-compose*.yml,
# and deploy/verify.sh. Uses temp directories and mocked curl/docker; does not
# touch the network, running containers, or real host secrets.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TMP_ROOT="$(mktemp -d)"
trap 'rm -rf "$TMP_ROOT"' EXIT

pass=0
fail=0

ok() {
  echo "PASS: $1"
  pass=$((pass + 1))
}

bad() {
  echo "FAIL: $1" >&2
  fail=$((fail + 1))
}

assert_contains() {
  local haystack="$1" needle="$2" label="$3"
  if printf '%s' "$haystack" | grep -Fq -- "$needle"; then
    ok "$label"
  else
    bad "$label (expected '$needle')"
  fi
}

assert_not_contains() {
  local haystack="$1" needle="$2" label="$3"
  if printf '%s' "$haystack" | grep -Fq -- "$needle"; then
    bad "$label (unexpected secret/string leaked)"
  else
    ok "$label"
  fi
}

setup_fixture() {
  local dir="$1"
  mkdir -p "$dir/repo/deploy" "$dir/repo/mobile/public"
  cp "$REPO_ROOT/deploy/deploy.sh" "$dir/repo/deploy/"
  cp "$REPO_ROOT/deploy/docker-compose.yml" "$dir/repo/deploy/"
  cp "$REPO_ROOT/deploy/docker-compose.clis.yml" "$dir/repo/deploy/"
  cp "$REPO_ROOT/deploy/.env.example" "$dir/repo/deploy/"

  mkdir -p "$dir/tvlib/packages"
  for pkg in core datafeed overlays react; do
    mkdir -p "$dir/tvlib/packages/$pkg/dist"
    printf '{"name":"@snk-tradingview-lib/%s"}\n' "$pkg" > "$dir/tvlib/packages/$pkg/package.json"
    printf '// %s\n' "$pkg" > "$dir/tvlib/packages/$pkg/dist/index.js"
  done

  mkdir -p "$dir/tvassets/charting_library"
  printf 'window.TradingView = {};\n' > "$dir/tvassets/charting_library/charting_library.standalone.js"

  mkdir -p "$dir/clis/bin" "$dir/cli-state/baw" "$dir/cli-state/gmgn"
  printf '#!/bin/sh\nexit 0\n' > "$dir/clis/bin/baw"
  printf '#!/bin/sh\nexit 0\n' > "$dir/clis/bin/gmgn-cli"
  chmod +x "$dir/clis/bin/baw" "$dir/clis/bin/gmgn-cli"

  mkdir -p "$dir/durable/deploy"
  cat > "$dir/durable/deploy/.env" <<'EOF'
POSTGRES_USER=snk
POSTGRES_PASSWORD=dummy-db-secret-999
POSTGRES_DB=snk_onchain
DATABASE_URL=postgresql://snk:dummy-db-secret-999@db:5432/snk_onchain?schema=public
APP_PUBLIC_ORIGIN=http://203.0.113.10
GMGN_API_KEY=dummy-gmgn-secret-777
EOF
  chmod 600 "$dir/durable/deploy/.env"

  cat > "$dir/api-rpc.env" <<'EOF'
BSC_RPC_URL=https://bsc-rpc.invalid/secret-bsc-token-111
SOLANA_RPC_URL=https://sol-rpc.invalid/secret-sol-token-222
EOF
  chmod 600 "$dir/api-rpc.env"
}

run_preflight() {
  local dir="$1"
  shift
  env -i PATH="$PATH" \
    REPO="$dir/repo" \
    STAGE_ROOT="$dir/stage-tvlib" \
    TVLIB_ROOT="$dir/tvlib" \
    HOST_TVLIB_ROOT="" \
    HOST_TVLIB_ASSETS_DIR="" \
    DURABLE_TV_ASSETS_DIR="$dir/durable/mobile/public/tradingview" \
    EXISTING_ENV_FILE="$dir/durable/deploy/.env" \
    DEFAULT_RPC_ENV_FILE="$dir/nonexistent-default-rpc.env" \
    DEFAULT_CLI_HOST_PREFIX="$dir/nonexistent-default-clis" \
    DEFAULT_CLI_STATE_BAW_DIR="$dir/nonexistent-default-baw" \
    DEFAULT_CLI_STATE_GMGN_DIR="$dir/nonexistent-default-gmgn" \
    DEPLOY_DRY_RUN=1 \
    DEPLOY_SKIP_DOCKER=1 \
    "$@" \
    bash "$dir/repo/deploy/deploy.sh" 2>&1
}

# 1. Bash syntax checks
if bash -n "$REPO_ROOT/deploy/deploy.sh" "$REPO_ROOT/deploy/hook-gateway.sh" "$REPO_ROOT/deploy/verify.sh"; then
  ok "bash -n syntax check passes for deploy.sh, hook-gateway.sh, and verify.sh"
else
  bad "bash -n syntax check failed"
fi

# 2. Happy path: separate RPC_ENV_FILE + durable .env + explicit TV_ASSETS_DIR + CLIs
f1="$TMP_ROOT/case1"
setup_fixture "$f1"
if out="$(run_preflight "$f1" \
  TV_ASSETS_DIR="$f1/tvassets" \
  RPC_ENV_FILE="$f1/api-rpc.env" \
  CLI_HOST_PREFIX="$f1/clis" \
  CLI_STATE_BAW_DIR="$f1/cli-state/baw" \
  CLI_STATE_GMGN_DIR="$f1/cli-state/gmgn")"; then
  ok "happy path (separate RPC_ENV_FILE + explicit TV_ASSETS_DIR + CLIs)"
else
  bad "happy path failed: $out"
fi
assert_not_contains "$out" "dummy-db-secret-999" "no DB password in output"
assert_not_contains "$out" "secret-bsc-token-111" "no BSC_RPC_URL secret in output"
assert_not_contains "$out" "secret-sol-token-222" "no SOLANA_RPC_URL secret in output"
assert_not_contains "$out" "dummy-gmgn-secret-777" "no GMGN_API_KEY secret in output"
if [[ ! -e "$f1/repo/mobile/public/tradingview" ]]; then
  ok "licensed TV assets are NOT copied into repo worktree"
else
  bad "licensed TV assets unexpectedly written into repo worktree"
fi
mode="$(stat -c '%a' "$f1/repo/deploy/.env")"
[[ "$mode" == "600" ]] && ok "generated deploy/.env has mode 600" || bad "deploy/.env mode is $mode (expected 600)"
env_text="$(cat "$f1/repo/deploy/.env")"
assert_contains "$env_text" "BSC_RPC_URL=https://bsc-rpc.invalid/secret-bsc-token-111" "merged BSC_RPC_URL into deploy/.env"
assert_contains "$env_text" "SOLANA_RPC_URL=https://sol-rpc.invalid/secret-sol-token-222" "merged SOLANA_RPC_URL into deploy/.env"
assert_contains "$env_text" "GMGN_API_KEY=dummy-gmgn-secret-777" "merged optional GMGN_API_KEY into deploy/.env"
assert_contains "$env_text" "APP_PUBLIC_ORIGIN=http://203.0.113.10" "reused APP_PUBLIC_ORIGIN from durable env"

# 3. Happy path: RPC + host paths configured directly in durable .env (new-server pattern), no GMGN_API_KEY
f2="$TMP_ROOT/case2"
setup_fixture "$f2"
cat > "$f2/durable/deploy/.env" <<EOF
POSTGRES_USER=snk
POSTGRES_PASSWORD=dummy-db-secret-999
POSTGRES_DB=snk_onchain
DATABASE_URL=postgresql://snk:dummy-db-secret-999@db:5432/snk_onchain?schema=public
APP_PUBLIC_ORIGIN=http://203.0.113.10
BSC_RPC_URL=https://bsc-rpc.invalid/from-durable
SOLANA_RPC_URL=https://sol-rpc.invalid/from-durable
TV_ASSETS_DIR=$f2/tvassets
CLI_HOST_PREFIX=$f2/clis
CLI_STATE_BAW_DIR=$f2/cli-state/baw
CLI_STATE_GMGN_DIR=$f2/cli-state/gmgn
EOF
chmod 600 "$f2/durable/deploy/.env"
if out="$(run_preflight "$f2")"; then
  ok "new-server pattern (RPC + host paths in durable .env, no separate RPC_ENV_FILE)"
else
  bad "new-server pattern failed: $out"
fi
if grep -q '^GMGN_API_KEY=' "$f2/repo/deploy/.env"; then
  bad "unexpected empty GMGN_API_KEY= written when absent"
else
  ok "omits GMGN_API_KEY line when unset (preserves /root/.config/gmgn/.env)"
fi

# 3b. Placeholder APP_PUBLIC_ORIGIN rejected unless supplied via env or durable .env
f2b="$TMP_ROOT/case2b"
setup_fixture "$f2b"
cat > "$f2b/durable/deploy/.env" <<EOF
POSTGRES_USER=snk
POSTGRES_PASSWORD=dummy-db-secret-999
POSTGRES_DB=snk_onchain
DATABASE_URL=postgresql://snk:dummy-db-secret-999@db:5432/snk_onchain?schema=public
BSC_RPC_URL=https://bsc-rpc.invalid/from-durable
SOLANA_RPC_URL=https://sol-rpc.invalid/from-durable
TV_ASSETS_DIR=$f2b/tvassets
CLI_HOST_PREFIX=$f2b/clis
CLI_STATE_BAW_DIR=$f2b/cli-state/baw
CLI_STATE_GMGN_DIR=$f2b/cli-state/gmgn
EOF
chmod 600 "$f2b/durable/deploy/.env"
if out="$(run_preflight "$f2b")"; then
  bad "expected failure when APP_PUBLIC_ORIGIN remains example placeholder"
else
  assert_contains "$out" "APP_PUBLIC_ORIGIN" "placeholder APP_PUBLIC_ORIGIN fails with clear error"
  assert_contains "$out" "deploy/README.md" "placeholder APP_PUBLIC_ORIGIN error points to deploy/README.md"
fi
if out="$(run_preflight "$f2b" APP_PUBLIC_ORIGIN="http://203.0.113.20")"; then
  ok "APP_PUBLIC_ORIGIN from process environment overrides placeholder"
  assert_contains "$(cat "$f2b/repo/deploy/.env")" "APP_PUBLIC_ORIGIN=http://203.0.113.20" "merged APP_PUBLIC_ORIGIN from process env"
else
  bad "expected process env APP_PUBLIC_ORIGIN to succeed: $out"
fi

# 4. Durable TV assets fallback (durable host checkout pattern)
f3="$TMP_ROOT/case3"
setup_fixture "$f3"
mkdir -p "$f3/durable/mobile/public/tradingview/charting_library"
printf 'window.TV=1;\n' > "$f3/durable/mobile/public/tradingview/charting_library/charting_library.standalone.js"
if out="$(run_preflight "$f3" \
  RPC_ENV_FILE="$f3/api-rpc.env" \
  CLI_HOST_PREFIX="$f3/clis" \
  CLI_STATE_BAW_DIR="$f3/cli-state/baw" \
  CLI_STATE_GMGN_DIR="$f3/cli-state/gmgn")"; then
  ok "durable host TV assets fallback succeeds"
else
  bad "durable host TV assets fallback failed: $out"
fi

# 5. Failure: missing TV assets everywhere
f4="$TMP_ROOT/case4"
setup_fixture "$f4"
if out="$(run_preflight "$f4" \
  RPC_ENV_FILE="$f4/api-rpc.env" \
  CLI_HOST_PREFIX="$f4/clis" \
  CLI_STATE_BAW_DIR="$f4/cli-state/baw" \
  CLI_STATE_GMGN_DIR="$f4/cli-state/gmgn")"; then
  bad "expected failure when TV assets missing"
else
  assert_contains "$out" "deploy/README.md" "missing TV assets fails with pointer to deploy/README.md"
fi

# 6. Failure: explicit TV_ASSETS_DIR missing sentinel does NOT silently fall back
f5="$TMP_ROOT/case5"
setup_fixture "$f5"
mkdir -p "$f5/empty-tv" "$f5/durable/mobile/public/tradingview/charting_library"
printf 'window.TV=1;\n' > "$f5/durable/mobile/public/tradingview/charting_library/charting_library.standalone.js"
if out="$(run_preflight "$f5" \
  TV_ASSETS_DIR="$f5/empty-tv" \
  RPC_ENV_FILE="$f5/api-rpc.env" \
  CLI_HOST_PREFIX="$f5/clis" \
  CLI_STATE_BAW_DIR="$f5/cli-state/baw" \
  CLI_STATE_GMGN_DIR="$f5/cli-state/gmgn")"; then
  bad "expected failure when explicit TV_ASSETS_DIR lacks sentinel"
else
  assert_contains "$out" "TV_ASSETS_DIR" "explicit invalid TV_ASSETS_DIR fails without silent fallback"
fi

# 7. Failure: missing CLI binary or state dir
f6="$TMP_ROOT/case6"
setup_fixture "$f6"
rm -f "$f6/clis/bin/gmgn-cli"
if out="$(run_preflight "$f6" \
  TV_ASSETS_DIR="$f6/tvassets" \
  RPC_ENV_FILE="$f6/api-rpc.env" \
  CLI_HOST_PREFIX="$f6/clis" \
  CLI_STATE_BAW_DIR="$f6/cli-state/baw" \
  CLI_STATE_GMGN_DIR="$f6/cli-state/gmgn")"; then
  bad "expected failure when gmgn-cli missing"
else
  assert_contains "$out" "gmgn-cli" "missing gmgn-cli fails with clear error"
  assert_contains "$out" "deploy/README.md" "missing CLI points to deploy/README.md"
fi

# 8. Failure: missing RPC keys cleans up freshly created deploy/.env
f7="$TMP_ROOT/case7"
setup_fixture "$f7"
if out="$(run_preflight "$f7" \
  TV_ASSETS_DIR="$f7/tvassets" \
  CLI_HOST_PREFIX="$f7/clis" \
  CLI_STATE_BAW_DIR="$f7/cli-state/baw" \
  CLI_STATE_GMGN_DIR="$f7/cli-state/gmgn")"; then
  bad "expected failure when RPC keys missing"
else
  assert_contains "$out" "BSC_RPC_URL" "missing RPC names BSC_RPC_URL"
  assert_contains "$out" "SOLANA_RPC_URL" "missing RPC names SOLANA_RPC_URL"
  assert_contains "$out" "deploy/README.md" "missing RPC points to deploy/README.md"
  [[ ! -f "$f7/repo/deploy/.env" ]] && ok "incomplete newly created deploy/.env cleaned up on RPC error" || bad "left incomplete deploy/.env behind"
fi

# 9. Failure: invalid BSC_RPC_URL (non-HTTPS non-loopback) without leaking URL
f8="$TMP_ROOT/case8"
setup_fixture "$f8"
cat > "$f8/bad-rpc.env" <<'EOF'
BSC_RPC_URL=http://insecure.invalid/secret-should-not-leak
SOLANA_RPC_URL=https://sol-rpc.invalid/ok
EOF
if out="$(run_preflight "$f8" \
  TV_ASSETS_DIR="$f8/tvassets" \
  RPC_ENV_FILE="$f8/bad-rpc.env" \
  CLI_HOST_PREFIX="$f8/clis" \
  CLI_STATE_BAW_DIR="$f8/cli-state/baw" \
  CLI_STATE_GMGN_DIR="$f8/cli-state/gmgn")"; then
  bad "expected failure for non-HTTPS non-loopback BSC_RPC_URL"
else
  assert_contains "$out" "BSC_RPC_URL" "invalid BSC_RPC_URL rejected"
  assert_not_contains "$out" "secret-should-not-leak" "invalid RPC error does not print URL"
fi

# 10. Failure: AGENT_EXECUTION_ENABLED=true still refused
f9="$TMP_ROOT/case9"
setup_fixture "$f9"
cp "$f1/repo/deploy/.env" "$f9/repo/deploy/.env"
sed -i 's/^AGENT_EXECUTION_ENABLED=false/AGENT_EXECUTION_ENABLED=true/' "$f9/repo/deploy/.env"
if out="$(run_preflight "$f9" \
  TV_ASSETS_DIR="$f9/tvassets" \
  CLI_HOST_PREFIX="$f9/clis" \
  CLI_STATE_BAW_DIR="$f9/cli-state/baw" \
  CLI_STATE_GMGN_DIR="$f9/cli-state/gmgn")"; then
  bad "expected refusal when AGENT_EXECUTION_ENABLED=true"
else
  assert_contains "$out" "AGENT_EXECUTION_ENABLED" "AGENT_EXECUTION_ENABLED=true still refused"
fi

# 11. Docker Compose config validation (offline, temp fixture copy, no daemon writes)
if command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then
  if rendered="$(env -i PATH="$PATH" \
    TVLIB_CONTEXT="$f1/stage-tvlib" \
    TV_ASSETS_CONTEXT="$f1/tvassets" \
    CLI_HOST_PREFIX="$f1/clis" \
    CLI_STATE_BAW_DIR="$f1/cli-state/baw" \
    CLI_STATE_GMGN_DIR="$f1/cli-state/gmgn" \
    docker compose -f "$f1/repo/deploy/docker-compose.yml" -f "$f1/repo/deploy/docker-compose.clis.yml" config 2>&1)"; then
    ok "docker compose config succeeds with both compose files"
    assert_contains "$rendered" "tvassets:" "compose config includes tvassets additional_context"
    assert_contains "$rendered" "/opt/snk-clis" "compose config mounts /opt/snk-clis"
    assert_contains "$rendered" "/var/lib/snk-cli-state/baw" "compose config mounts baw state"
    assert_contains "$rendered" "/root/.config/gmgn" "compose config mounts gmgn state"
    assert_contains "$rendered" 'AGENT_EXECUTION_ENABLED: "false"' "compose config pins AGENT_EXECUTION_ENABLED=false"
  else
    bad "docker compose config failed: $rendered"
  fi
  if env -i PATH="$PATH" \
    TVLIB_CONTEXT="$f1/stage-tvlib" \
    TV_ASSETS_CONTEXT="$f1/tvassets" \
    docker compose -f "$f1/repo/deploy/docker-compose.yml" -f "$f1/repo/deploy/docker-compose.clis.yml" config >/dev/null 2>&1; then
    bad "expected docker compose config to fail when CLI_HOST_PREFIX is unset"
  else
    ok "docker compose config fails when CLI mount vars are unset"
  fi
fi

# 12. verify.sh regression checks with mocked curl + docker (zero network / zero real containers)
mock_bin="$TMP_ROOT/mock-bin"
mkdir -p "$mock_bin"
cat > "$mock_bin/curl" <<'EOF'
#!/usr/bin/env bash
out_file=""
write_fmt=""
url=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    -o) out_file="$2"; shift 2 ;;
    -w) write_fmt="$2"; shift 2 ;;
    -m) shift 2 ;;
    -sS|-s|-S) shift ;;
    *) url="$1"; shift ;;
  esac
done
write_resp() {
  local code="$1" ct="$2" body="$3"
  if [[ -n "$out_file" ]]; then
    [[ "$out_file" != "/dev/null" ]] && printf '%s' "$body" > "$out_file"
  elif [[ -z "$write_fmt" ]]; then
    printf '%s' "$body"
    return
  fi
  if [[ "$write_fmt" == *content_type* ]]; then
    printf '%s\t%s' "$code" "$ct"
  elif [[ -n "$write_fmt" ]]; then
    printf '%s' "$code"
  fi
}
case "$url" in
  *"/snk-onchain-agent/tradingview/charting_library/charting_library.standalone.js")
    case "${MOCK_TV_MODE:-ok}" in
      ok) write_resp 200 "application/javascript" "window.TradingView={};" ;;
      html) write_resp 200 "text/html; charset=utf-8" "<!DOCTYPE html><html><body>SPA</body></html>" ;;
      js_ct_html_body) write_resp 200 "application/javascript" "<!DOCTYPE html><html></html>" ;;
    esac
    ;;
  *"/snk-onchain-agent/api/v1/market/native-prices")
    case "${MOCK_PRICES_MODE:-ok}" in
      ok) write_resp 200 "application/json" '{"code":0,"message":"OK","data":{"source":"CHAINLINK","quoteChain":"bsc","bnbPriceUsd":"612.5","solPriceUsd":"148.2","fetchedAt":"2026-12-02T00:00:00.000Z"}}' ;;
      sol_null) write_resp 200 "application/json" '{"code":0,"message":"OK","data":{"source":"CHAINLINK","quoteChain":"bsc","bnbPriceUsd":"612.5","solPriceUsd":null,"fetchedAt":"2026-12-02T00:00:00.000Z"}}' ;;
      bnb_null) write_resp 200 "application/json" '{"code":0,"message":"OK","data":{"source":"CHAINLINK","quoteChain":"bsc","bnbPriceUsd":null,"solPriceUsd":"148.2","fetchedAt":"2026-12-02T00:00:00.000Z"}}' ;;
      both_null) write_resp 200 "application/json" '{"code":0,"message":"OK","data":{"source":"CHAINLINK","quoteChain":"bsc","bnbPriceUsd":null,"solPriceUsd":null,"fetchedAt":"2026-12-02T00:00:00.000Z"}}' ;;
      bad_string) write_resp 200 "application/json" '{"code":0,"message":"OK","data":{"source":"CHAINLINK","quoteChain":"bsc","bnbPriceUsd":"","solPriceUsd":"148.2","fetchedAt":"2026-12-02T00:00:00.000Z"}}' ;;
      number_type) write_resp 200 "application/json" '{"code":0,"message":"OK","data":{"source":"CHAINLINK","quoteChain":"bsc","bnbPriceUsd":612.5,"solPriceUsd":148.2,"fetchedAt":"2026-12-02T00:00:00.000Z"}}' ;;
      rpc_unset) write_resp 409 "application/json" '{"code":"TOKEN_RPC_UNSET","message":"Configure this chain RPC on the local server","data":null}' ;;
      bad_payload) write_resp 200 "application/json" '{"code":0,"data":{"source":"UNKNOWN"}}' ;;
    esac
    ;;
  *"/snk-onchain-agent/api/v1/health") write_resp 200 "application/json" '{"status":"ok"}' ;;
  *"/snk-onchain-agent/mobile"|*"/snk-onchain-agent/mobile/") write_resp 308 "text/html" "" ;;
  *"/snk-onchain-agent/") write_resp 200 "text/html" "<html>ui</html>" ;;
  *"/existing-app/")
    case "${MOCK_SIBLING_MODE:-ok}" in
      ok) write_resp 200 "text/html" "<html>existing-app</html>" ;;
      bad_502) write_resp 502 "text/html" "bad gateway" ;;
      bad_404) write_resp 404 "text/html" "not found" ;;
    esac
    ;;
  *"/")
    case "${MOCK_INDEX_MODE:-ok}" in
      ok) write_resp 200 "text/plain" "Available projects: /existing-app/, /snk-onchain-agent/" ;;
      missing_sibling) write_resp 200 "text/plain" "Available projects: /snk-onchain-agent/" ;;
    esac
    ;;
  *) write_resp 404 "text/plain" "not found" ;;
esac
EOF

cat > "$mock_bin/docker" <<'EOF'
#!/usr/bin/env bash
case "$1" in
  ps)
    [[ "${MOCK_DOCKER_MODE:-ok}" == "no_container" ]] && exit 0
    echo "abc123api"
    ;;
  network)
    exit 0
    ;;
  inspect)
    if [[ "$*" == *"NetworkSettings.Networks"* ]]; then
      printf '{"snk-ingress":{}}\n'
    elif [[ "${MOCK_DOCKER_MODE:-ok}" == "missing_mount" ]]; then
      printf '/var/lib/snk-cli-state/baw\n/root/.config/gmgn\n'
    else
      printf '/opt/snk-clis\n/var/lib/snk-cli-state/baw\n/root/.config/gmgn\n'
    fi
    ;;
  exec)
    [[ "${MOCK_DOCKER_MODE:-ok}" == "missing_bin" ]] && exit 1
    exit 0
    ;;
esac
EOF
chmod +x "$mock_bin/curl" "$mock_bin/docker"

run_verify_mock() {
  env -i PATH="$mock_bin:$PATH" BASE_URL="http://mock.local" "$@" bash "$REPO_ROOT/deploy/verify.sh" 2>&1
}

if out="$(run_verify_mock GATEWAY_PROTECTED_PATHS="/existing-app/")"; then
  ok "verify.sh passes when all checks and configured GATEWAY_PROTECTED_PATHS are healthy"
  assert_contains "$out" "OK   /existing-app/ -> 200" "verify.sh smoke-checks configured protected path"
  assert_contains "$out" "OK   tradingview js" "verify.sh reports tradingview js OK"
  assert_contains "$out" "bnb=612.5 sol=148.2" "verify.sh reports native prices summary"
  assert_contains "$out" "OK   api cli mounts" "verify.sh reports api cli mounts OK"
else
  bad "verify.sh failed in healthy mock: $out"
fi

if out="$(run_verify_mock GATEWAY_PROTECTED_PATHS="/existing-app/" MOCK_SIBLING_MODE=bad_502)"; then
  bad "verify.sh should fail when protected sibling location returns 502"
else
  assert_contains "$out" "FAIL /existing-app/ returned 502" "verify.sh catches 502 on protected sibling location"
fi

if out="$(run_verify_mock GATEWAY_PROTECTED_PATHS="/existing-app/" MOCK_INDEX_MODE=missing_sibling)"; then
  bad "verify.sh should fail when root index drops a protected sibling path"
else
  assert_contains "$out" "FAIL root index no longer lists /existing-app/" "verify.sh catches missing protected path in root index"
fi

if out="$(run_verify_mock MOCK_SIBLING_MODE=bad_404)"; then
  bad "verify.sh should fail when auto-discovered sibling path in root index returns 404"
else
  assert_contains "$out" "FAIL /existing-app/ returned 404" "verify.sh auto-discovers and probes sibling paths advertised in root index"
fi

verify_env="$TMP_ROOT/verify-durable.env"
printf 'GATEWAY_PROTECTED_PATHS=/existing-app/\n' > "$verify_env"
if out="$(run_verify_mock EXISTING_ENV_FILE="$verify_env" MOCK_INDEX_MODE=missing_sibling)"; then
  bad "verify.sh should load GATEWAY_PROTECTED_PATHS from EXISTING_ENV_FILE"
else
  assert_contains "$out" "FAIL root index no longer lists /existing-app/" "verify.sh reads GATEWAY_PROTECTED_PATHS from durable EXISTING_ENV_FILE"
fi

if out="$(run_verify_mock MOCK_PRICES_MODE=sol_null)"; then
  ok "verify.sh accepts bnbPriceUsd string with solPriceUsd null"
  assert_contains "$out" "bnb=612.5 sol=null" "verify.sh preserves sol=null without coercing to 0"
else
  bad "verify.sh failed when solPriceUsd is null: $out"
fi

if out="$(run_verify_mock MOCK_PRICES_MODE=bnb_null)"; then
  ok "verify.sh accepts solPriceUsd string with bnbPriceUsd null"
  assert_contains "$out" "bnb=null sol=148.2" "verify.sh preserves bnb=null without coercing to 0"
else
  bad "verify.sh failed when bnbPriceUsd is null: $out"
fi

if out="$(run_verify_mock MOCK_PRICES_MODE=both_null)"; then
  bad "verify.sh should fail when both bnbPriceUsd and solPriceUsd are null"
else
  assert_contains "$out" "FAIL native-prices" "verify.sh rejects both-null native prices"
fi

if out="$(run_verify_mock MOCK_PRICES_MODE=bad_string)"; then
  bad "verify.sh should fail when a native price is an empty/non-numeric string"
else
  assert_contains "$out" "FAIL native-prices" "verify.sh rejects empty/non-numeric price string"
fi

if out="$(run_verify_mock MOCK_PRICES_MODE=number_type)"; then
  bad "verify.sh should fail when native prices are JSON numbers instead of contract strings"
else
  assert_contains "$out" "FAIL native-prices" "verify.sh rejects JSON number prices outside string | null contract"
fi

if out="$(run_verify_mock MOCK_TV_MODE=html)"; then
  bad "verify.sh should fail when TradingView JS returns 200 HTML"
else
  assert_contains "$out" "FAIL tradingview js" "verify.sh catches 200 HTML SPA fallback on K-line JS"
fi

if out="$(run_verify_mock MOCK_TV_MODE=js_ct_html_body)"; then
  bad "verify.sh should fail when TradingView JS body is HTML"
else
  assert_contains "$out" "FAIL tradingview js" "verify.sh catches HTML body even with JS Content-Type"
fi

if out="$(run_verify_mock MOCK_PRICES_MODE=rpc_unset)"; then
  bad "verify.sh should fail on TOKEN_RPC_UNSET"
else
  assert_contains "$out" "TOKEN_RPC_UNSET" "verify.sh catches native-prices TOKEN_RPC_UNSET"
fi

if out="$(run_verify_mock MOCK_PRICES_MODE=bad_payload)"; then
  bad "verify.sh should fail on unexpected native-prices payload"
else
  assert_contains "$out" "FAIL native-prices" "verify.sh catches invalid native-prices payload"
fi

if out="$(run_verify_mock MOCK_DOCKER_MODE=missing_mount)"; then
  bad "verify.sh should fail when API container misses /opt/snk-clis mount"
else
  assert_contains "$out" "missing mount destination /opt/snk-clis" "verify.sh catches missing API CLI mount"
fi

if out="$(run_verify_mock MOCK_DOCKER_MODE=missing_bin)"; then
  bad "verify.sh should fail when API container misses executable CLI binaries"
else
  assert_contains "$out" "FAIL api cli mounts" "verify.sh catches non-executable API CLI binaries"
fi

# 13. hook-gateway.sh offline coexistence & guard tests (mocked docker + curl)
gw_dir="$TMP_ROOT/gateway-case"
mkdir -p "$gw_dir/extra" "$gw_dir/backups"
cat > "$gw_dir/nginx.conf" <<'EOF'
server {
    listen 80;
    resolver 127.0.0.11;

    location /existing-app/ {
        proxy_pass http://existing-app-internal:80;
    }

    include /etc/nginx/gateway-extra/*.conf;

    location = / {
        default_type text/plain;
        return 200 "Available projects: /existing-app/\n";
    }
}
EOF

if out="$(env -i PATH="$mock_bin:$PATH" bash "$REPO_ROOT/deploy/hook-gateway.sh" 2>&1)"; then
  bad "hook-gateway.sh should fail when required gateway env vars are unset"
else
  assert_contains "$out" "GATEWAY_NGINX_CONF" "hook-gateway.sh names missing GATEWAY_NGINX_CONF"
  assert_contains "$out" "deploy/README.md" "hook-gateway.sh missing var error points to deploy/README.md"
fi

if out="$(env -i PATH="$mock_bin:$PATH" \
  GATEWAY_NGINX_CONF="$gw_dir/nginx.conf" \
  GATEWAY_CONTAINER="shared-gateway-mock" \
  GATEWAY_EXTRA="$gw_dir/extra" \
  BACKUP_ROOT="$gw_dir/backups" \
  GATEWAY_PROTECTED_PATHS="/existing-app/" \
  GATEWAY_LOCAL_URL="http://mock.local" \
  bash "$REPO_ROOT/deploy/hook-gateway.sh" 2>&1)"; then
  ok "hook-gateway.sh succeeds in include mode with configurable protected path"
  conf_after="$(cat "$gw_dir/nginx.conf")"
  assert_contains "$conf_after" "location /existing-app/" "hook-gateway.sh preserves pre-existing sibling location"
  assert_contains "$conf_after" 'Available projects: /existing-app/, /snk-onchain-agent/\n' "hook-gateway.sh appends /snk-onchain-agent/ to root index"
  assert_not_contains "$conf_after" "# BEGIN snk-onchain-agent" "hook-gateway.sh keeps location block out of main nginx.conf in include mode"
  assert_contains "$(cat "$gw_dir/extra/snk-onchain-agent.conf")" "location /snk-onchain-agent/" "hook-gateway.sh writes extra location snippet"
else
  bad "hook-gateway.sh include mode failed: $out"
fi

if out="$(env -i PATH="$mock_bin:$PATH" \
  GATEWAY_NGINX_CONF="$gw_dir/nginx.conf" \
  GATEWAY_CONTAINER="shared-gateway-mock" \
  GATEWAY_EXTRA="$gw_dir/extra" \
  BACKUP_ROOT="$gw_dir/backups" \
  GATEWAY_PROTECTED_PATHS="/missing-app/" \
  GATEWAY_LOCAL_URL="http://mock.local" \
  bash "$REPO_ROOT/deploy/hook-gateway.sh" 2>&1)"; then
  bad "hook-gateway.sh should refuse to write when a protected location is missing"
else
  assert_contains "$out" "protected location /missing-app/ missing" "hook-gateway.sh refuses to write if protected location is absent"
fi

gw_env="$gw_dir/durable.env"
cat > "$gw_env" <<EOF
GATEWAY_NGINX_CONF=$gw_dir/nginx.conf
GATEWAY_CONTAINER=shared-gateway-mock
GATEWAY_EXTRA=$gw_dir/extra
BACKUP_ROOT=$gw_dir/backups
GATEWAY_PROTECTED_PATHS=/existing-app/
GATEWAY_ROOT_INDEX_PROJECTS=/existing-app/, /other-app/
EOF
if out="$(env -i PATH="$mock_bin:$PATH" \
  EXISTING_ENV_FILE="$gw_env" \
  GATEWAY_LOCAL_URL="http://mock.local" \
  bash "$REPO_ROOT/deploy/hook-gateway.sh" 2>&1)"; then
  ok "hook-gateway.sh loads gateway settings from durable EXISTING_ENV_FILE"
  assert_contains "$(cat "$gw_dir/nginx.conf")" 'Available projects: /existing-app/, /other-app/, /snk-onchain-agent/\n' "hook-gateway.sh applies GATEWAY_ROOT_INDEX_PROJECTS while preserving /snk-onchain-agent/"
else
  bad "hook-gateway.sh via EXISTING_ENV_FILE failed: $out"
fi

echo "Summary: $pass passed, $fail failed"
[[ "$fail" -eq 0 ]]
