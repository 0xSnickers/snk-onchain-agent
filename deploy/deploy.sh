#!/usr/bin/env bash
# Deploy this repo to the test / pre-prod host topology.
# Run on the target host with the repository as the working tree.
set -euo pipefail

REPO="${REPO:-$(cd "$(dirname "$0")/.." && pwd)}"
COMPOSE_FILE="$REPO/deploy/docker-compose.yml"
ENV_FILE="$REPO/deploy/.env"
ENV_EXAMPLE="$REPO/deploy/.env.example"
IMAGE_TAG="${IMAGE_TAG:-local}"
GATEWAY_NGINX_CONF="${GATEWAY_NGINX_CONF:-/home/josen/snk-mark-six/nginx.conf}"
GATEWAY_CONTAINER="${GATEWAY_CONTAINER:-snk-mark-six-gateway-1}"
STAGE_ROOT="${STAGE_ROOT:-/tmp/snk-onchain-agent-tvlib}"

cd "$REPO"

if [[ ! -f "$COMPOSE_FILE" ]]; then
  echo "missing $COMPOSE_FILE" >&2
  exit 1
fi

stage_tvlib() {
  local dest="$1"
  local src=""
  if [[ -n "${TVLIB_ROOT:-}" && -d "$TVLIB_ROOT/packages/react" ]]; then
    src="$TVLIB_ROOT"
  elif [[ -d "$REPO/../snk-tradingview-lib/packages/react" ]]; then
    src="$(cd "$REPO/../snk-tradingview-lib" && pwd)"
  elif [[ -d /home/josen/0xSnickers/snk-tradingview-lib/packages/react ]]; then
    src="/home/josen/0xSnickers/snk-tradingview-lib"
  elif [[ -d "$REPO/deploy/vendor/snk-tradingview-lib/packages/react" ]]; then
    src="$REPO/deploy/vendor/snk-tradingview-lib"
  else
    echo "missing snk-tradingview-lib (needed to build the mobile web image)." >&2
    echo "Place packages/{core,datafeed,overlays,react} (package.json + dist) at ../snk-tradingview-lib, /home/josen/0xSnickers/snk-tradingview-lib, or deploy/vendor/snk-tradingview-lib." >&2
    exit 1
  fi
  rm -rf "$dest"
  mkdir -p "$dest"
  for pkg in core datafeed overlays react; do
    if [[ ! -f "$src/packages/$pkg/package.json" ]]; then
      echo "missing $src/packages/$pkg/package.json" >&2
      exit 1
    fi
    if [[ ! -d "$src/packages/$pkg/dist" ]]; then
      echo "missing $src/packages/$pkg/dist" >&2
      exit 1
    fi
    mkdir -p "$dest/packages/$pkg"
    cp -a "$src/packages/$pkg/package.json" "$dest/packages/$pkg/"
    cp -a "$src/packages/$pkg/dist" "$dest/packages/$pkg/"
  done
  echo "staged slim tv lib from $src -> $dest"
}

umask 077
if [[ ! -f "$ENV_FILE" ]]; then
  if [[ ! -f "$ENV_EXAMPLE" ]]; then
    echo "missing $ENV_EXAMPLE" >&2
    exit 1
  fi
  cp "$ENV_EXAMPLE" "$ENV_FILE"
  password="$(openssl rand -base64 24 | tr -d "/+\\n" | head -c 32)"
  python3 - "$ENV_FILE" "$password" <<'END_ENV_PY'
from pathlib import Path
import sys
path, password = Path(sys.argv[1]), sys.argv[2]
text = path.read_text()
text = text.replace("POSTGRES_PASSWORD=change-me", "POSTGRES_PASSWORD=" + password, 1)
old = "DATABASE_URL=postgresql://snk:change-me@db:5432/snk_onchain?schema=public"
new = "DATABASE_URL=postgresql://snk:" + password + "@db:5432/snk_onchain?schema=public"
if old not in text:
    sys.exit("deploy/.env.example DATABASE_URL line changed; refusing to rewrite")
text = text.replace(old, new, 1)
path.write_text(text)
END_ENV_PY
  chmod 600 "$ENV_FILE"
  echo "created $ENV_FILE (mode 600) with a generated database password"
else
  chmod 600 "$ENV_FILE" || true
  if grep -q "POSTGRES_PASSWORD=change-me" "$ENV_FILE"; then
    echo "refusing to start: $ENV_FILE still has the example database password" >&2
    exit 1
  fi
fi

if grep -E "^(AGENT_EXECUTION_ENABLED=)(true|1|yes)$" "$ENV_FILE" >/dev/null 2>&1; then
  echo "refusing to start: AGENT_EXECUTION_ENABLED is on in $ENV_FILE" >&2
  exit 1
fi

stage_tvlib "$STAGE_ROOT"
export TVLIB_CONTEXT="$STAGE_ROOT"

docker network inspect snk-ingress >/dev/null 2>&1 || docker network create snk-ingress >/dev/null

export IMAGE_TAG
docker compose -f "$COMPOSE_FILE" up -d --build --wait

hook_out="$(mktemp)"
restore_gateway() {
  local backup_conf="$1"
  if [[ -z "$backup_conf" || ! -f "$backup_conf" ]]; then
    echo "no gateway backup to restore" >&2
    return 1
  fi
  echo "restoring gateway nginx from $backup_conf" >&2
  cp -a "$backup_conf" "$GATEWAY_NGINX_CONF"
  if docker exec "$GATEWAY_CONTAINER" nginx -t; then
    docker exec "$GATEWAY_CONTAINER" nginx -s reload
    echo "restored and reloaded gateway from backup"
    return 0
  fi
  echo "restored file but nginx -t failed on the backup; manual intervention needed" >&2
  return 1
}

set +e
bash "$REPO/deploy/hook-gateway.sh" | tee "$hook_out"
hook_rc=${PIPESTATUS[0]}
set -e
if [[ "$hook_rc" -ne 0 ]]; then
  rm -f "$hook_out"
  exit "$hook_rc"
fi
backup_conf="$(sed -n 's/^backed up .* -> \(.*\)$/\1/p' "$hook_out" | tail -1)"
rm -f "$hook_out"

set +e
BASE_URL="${BASE_URL:-http://127.0.0.1}" bash "$REPO/deploy/verify.sh"
verify_rc=$?
set -e
if [[ "$verify_rc" -ne 0 ]]; then
  echo "verify failed; aborting and restoring the shared gateway" >&2
  restore_gateway "$backup_conf" || true
  exit "$verify_rc"
fi

echo "deploy finished for IMAGE_TAG=$IMAGE_TAG"
echo "public path: http://192.168.142.130/snk-onchain-agent/"
