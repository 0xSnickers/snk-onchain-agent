#!/usr/bin/env bash
# Deploy this repo to the test / pre-prod host topology.
# Run on the target host with the repository as the working tree.
# Host runtime prerequisites (TradingView assets, CLI mounts, RPC): see deploy/README.md.
set -euo pipefail

init_deploy_defaults() {
  REPO="${REPO:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
  COMPOSE_FILE="$REPO/deploy/docker-compose.yml"
  COMPOSE_CLIS_FILE="$REPO/deploy/docker-compose.clis.yml"
  ENV_FILE="$REPO/deploy/.env"
  ENV_EXAMPLE="$REPO/deploy/.env.example"
  IMAGE_TAG="${IMAGE_TAG:-local}"
  GATEWAY_NGINX_CONF="${GATEWAY_NGINX_CONF:-}"
  GATEWAY_CONTAINER="${GATEWAY_CONTAINER:-}"
  GATEWAY_EXTRA="${GATEWAY_EXTRA:-}"
  BACKUP_ROOT="${BACKUP_ROOT:-}"
  GATEWAY_PROTECTED_PATHS="${GATEWAY_PROTECTED_PATHS:-}"
  GATEWAY_ROOT_INDEX_PROJECTS="${GATEWAY_ROOT_INDEX_PROJECTS:-}"
  STAGE_ROOT="${STAGE_ROOT:-/tmp/snk-onchain-agent-tvlib}"
  # Optional durable host env outside ephemeral Actions runner workdirs (supply via host env).
  EXISTING_ENV_FILE="${EXISTING_ENV_FILE:-}"
  DEFAULT_RPC_ENV_FILE="${DEFAULT_RPC_ENV_FILE:-}"
  DEFAULT_CLI_HOST_PREFIX="${DEFAULT_CLI_HOST_PREFIX:-}"
  DEFAULT_CLI_STATE_BAW_DIR="${DEFAULT_CLI_STATE_BAW_DIR:-}"
  DEFAULT_CLI_STATE_GMGN_DIR="${DEFAULT_CLI_STATE_GMGN_DIR:-}"
  HOST_TVLIB_ROOT="${HOST_TVLIB_ROOT:-}"
  HOST_TVLIB_ASSETS_DIR="${HOST_TVLIB_ASSETS_DIR:-}"
  if [[ -z "${DURABLE_TV_ASSETS_DIR+x}" ]]; then
    if [[ -n "$EXISTING_ENV_FILE" ]]; then
      DURABLE_TV_ASSETS_DIR="$(dirname "$(dirname "$EXISTING_ENV_FILE")")/mobile/public/tradingview"
    else
      DURABLE_TV_ASSETS_DIR=""
    fi
  fi
  PG_VOLUME_NAME="${PG_VOLUME_NAME:-snk-onchain-agent_snk_onchain_pg}"
  TV_ASSETS_SENTINEL="charting_library/charting_library.standalone.js"
}

# Read a non-secret key from an env file (empty if absent or commented).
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

stage_tvlib() {
  local dest="$1" src="" tvlib_root="" host_tvlib_root=""
  tvlib_root="$(resolve_setting TVLIB_ROOT "")"
  host_tvlib_root="$(resolve_setting HOST_TVLIB_ROOT "")"
  if [[ -n "$tvlib_root" && -d "$tvlib_root/packages/react" ]]; then
    src="$tvlib_root"
  elif [[ -d "$REPO/../snk-tradingview-lib/packages/react" ]]; then
    src="$(cd "$REPO/../snk-tradingview-lib" && pwd)"
  elif [[ -n "$host_tvlib_root" && -d "$host_tvlib_root/packages/react" ]]; then
    src="$host_tvlib_root"
  elif [[ -d "$REPO/deploy/vendor/snk-tradingview-lib/packages/react" ]]; then
    src="$REPO/deploy/vendor/snk-tradingview-lib"
  else
    echo "missing snk-tradingview-lib (needed to build the mobile web image)." >&2
    echo "Place packages/{core,datafeed,overlays,react} (package.json + dist) at ../snk-tradingview-lib, TVLIB_ROOT, or deploy/vendor/snk-tradingview-lib." >&2
    exit 1
  fi
  rm -rf "$dest"
  mkdir -p "$dest"
  for pkg in core datafeed overlays react; do
    if [[ ! -f "$src/packages/$pkg/package.json" || ! -d "$src/packages/$pkg/dist" ]]; then
      echo "missing package.json or dist under $src/packages/$pkg" >&2
      exit 1
    fi
    mkdir -p "$dest/packages/$pkg"
    cp -a "$src/packages/$pkg/package.json" "$dest/packages/$pkg/"
    cp -a "$src/packages/$pkg/dist" "$dest/packages/$pkg/"
  done
  echo "staged slim tv lib from $src -> $dest"
}

resolve_tv_assets() {
  local explicit="" candidate="" found="" tvlib_root="" host_tvlib_assets=""
  explicit="$(resolve_setting TV_ASSETS_DIR "")"
  if [[ -z "$explicit" && -n "${TV_ASSETS_CONTEXT:-}" ]]; then
    explicit="$TV_ASSETS_CONTEXT"
  fi
  if [[ -n "$explicit" ]]; then
    if [[ ! -f "$explicit/$TV_ASSETS_SENTINEL" ]]; then
      echo "missing TradingView Charting Library sentinel ($TV_ASSETS_SENTINEL) under configured TV_ASSETS_DIR=$explicit" >&2
      echo "Prepare licensed assets on the host and set TV_ASSETS_DIR (see deploy/README.md)." >&2
      exit 1
    fi
    TV_ASSETS_CONTEXT="$(cd "$explicit" && pwd)"
    export TV_ASSETS_CONTEXT
    echo "resolved TradingView static assets from explicit path: $TV_ASSETS_CONTEXT"
    return 0
  fi

  tvlib_root="$(resolve_setting TVLIB_ROOT "")"
  host_tvlib_assets="$(resolve_setting HOST_TVLIB_ASSETS_DIR "")"
  local candidates=("$REPO/mobile/public/tradingview")
  [[ -n "$tvlib_root" ]] && candidates+=("$tvlib_root/vendor/tradingview/v28.3")
  candidates+=("$REPO/../snk-tradingview-lib/vendor/tradingview/v28.3")
  [[ -n "$DURABLE_TV_ASSETS_DIR" ]] && candidates+=("$DURABLE_TV_ASSETS_DIR")
  [[ -n "$host_tvlib_assets" ]] && candidates+=("$host_tvlib_assets")

  for candidate in "${candidates[@]}"; do
    if [[ -n "$candidate" && -f "$candidate/$TV_ASSETS_SENTINEL" ]]; then
      found="$(cd "$candidate" && pwd)"
      break
    fi
  done
  if [[ -z "$found" ]]; then
    echo "missing licensed TradingView Charting Library static assets ($TV_ASSETS_SENTINEL)." >&2
    echo "Set TV_ASSETS_DIR to the host directory containing charting_library/ (see deploy/README.md)." >&2
    exit 1
  fi
  TV_ASSETS_CONTEXT="$found"
  export TV_ASSETS_CONTEXT
  echo "resolved TradingView static assets from $TV_ASSETS_CONTEXT"
}

resolve_and_validate_clis() {
  local prefix baw_dir gmgn_dir
  prefix="$(resolve_setting CLI_HOST_PREFIX "$DEFAULT_CLI_HOST_PREFIX")"
  baw_dir="$(resolve_setting CLI_STATE_BAW_DIR "$DEFAULT_CLI_STATE_BAW_DIR")"
  gmgn_dir="$(resolve_setting CLI_STATE_GMGN_DIR "$DEFAULT_CLI_STATE_GMGN_DIR")"

  local missing=0
  if [[ -z "$prefix" || ! -d "$prefix" ]]; then
    echo "missing host CLI prefix directory: CLI_HOST_PREFIX=${prefix:-<unset>} (see deploy/README.md)" >&2
    missing=1
  else
    if [[ ! -x "$prefix/bin/baw" ]]; then
      echo "missing executable baw binary at $prefix/bin/baw (CLI_HOST_PREFIX; see deploy/README.md)" >&2
      missing=1
    fi
    if [[ ! -x "$prefix/bin/gmgn-cli" ]]; then
      echo "missing executable gmgn-cli binary at $prefix/bin/gmgn-cli (CLI_HOST_PREFIX; see deploy/README.md)" >&2
      missing=1
    fi
  fi
  if [[ -z "$baw_dir" || ! -d "$baw_dir" ]]; then
    echo "missing host baw state directory: CLI_STATE_BAW_DIR=${baw_dir:-<unset>} (see deploy/README.md)" >&2
    missing=1
  fi
  if [[ -z "$gmgn_dir" || ! -d "$gmgn_dir" ]]; then
    echo "missing host gmgn state directory: CLI_STATE_GMGN_DIR=${gmgn_dir:-<unset>} (see deploy/README.md)" >&2
    missing=1
  fi
  if [[ "$missing" -ne 0 ]]; then
    echo "refusing to deploy API without host CLI mounts; prepare directories per deploy/README.md." >&2
    exit 1
  fi

  CLI_HOST_PREFIX="$(cd "$prefix" && pwd)"
  CLI_STATE_BAW_DIR="$(cd "$baw_dir" && pwd)"
  CLI_STATE_GMGN_DIR="$(cd "$gmgn_dir" && pwd)"
  export CLI_HOST_PREFIX CLI_STATE_BAW_DIR CLI_STATE_GMGN_DIR
  echo "validated host CLIs: prefix=$CLI_HOST_PREFIX baw_state=$CLI_STATE_BAW_DIR gmgn_state=$CLI_STATE_GMGN_DIR"
}

pg_volume_exists() {
  docker volume inspect "$PG_VOLUME_NAME" >/dev/null 2>&1
}

env_has_placeholder_password() {
  grep -q "POSTGRES_PASSWORD=change-me" "$1"
}

# Copy database credentials (and optional APP_PUBLIC_ORIGIN) from a durable host env.
# Does not print values.
copy_db_credentials() {
  local src="$1" dest="$2"
  python3 - "$src" "$dest" <<'END_COPY_DB_PY'
from pathlib import Path
import sys

src, dest = Path(sys.argv[1]), Path(sys.argv[2])
req_keys = ("POSTGRES_USER", "POSTGRES_PASSWORD", "POSTGRES_DB", "DATABASE_URL")
opt_keys = ("APP_PUBLIC_ORIGIN",)

def parse(path):
    data = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        s = line.strip()
        if not s or s.startswith("#") or "=" not in s:
            continue
        k, v = s.split("=", 1)
        data[k.strip()] = v
    return data

source = parse(src)
missing = [k for k in req_keys if not source.get(k) or source[k] == "change-me"]
if missing:
    sys.exit("source env is missing reusable database credentials")

to_copy = {k: source[k] for k in req_keys}
for k in opt_keys:
    if source.get(k, "").strip():
        to_copy[k] = source[k]

lines, replaced = [], set()
for raw in dest.read_text(encoding="utf-8").splitlines(True):
    core = raw[:-1] if raw.endswith("\n") else raw
    nl = "\n" if raw.endswith("\n") else ""
    if core.endswith("\r"):
        core, nl = core[:-1], "\r\n"
    stripped = core.strip()
    if stripped and not stripped.startswith("#") and "=" in stripped:
        k = stripped.split("=", 1)[0].strip()
        if k in to_copy:
            lines.append(f"{k}={to_copy[k]}{nl}")
            replaced.add(k)
            continue
    lines.append(raw)

missing_lines = [k for k in to_copy if k not in replaced]
if missing_lines:
    if lines and not lines[-1].endswith("\n"):
        lines[-1] += "\n"
    for k in missing_lines:
        lines.append(f"{k}={to_copy[k]}\n")

dest.write_text("".join(lines), encoding="utf-8")
END_COPY_DB_PY
}

# Merge BSC_RPC_URL, SOLANA_RPC_URL (required), and optional GMGN_API_KEY into target env.
# Never prints any secret or URL value.
merge_runtime_env() {
  local dest="$1"
  local explicit_rpc_file="" rpc_file="" rpc_explicit=0
  explicit_rpc_file="$(resolve_setting RPC_ENV_FILE "")"
  if [[ -n "$explicit_rpc_file" ]]; then
    rpc_file="$explicit_rpc_file"
    rpc_explicit=1
  else
    rpc_file="$DEFAULT_RPC_ENV_FILE"
  fi
  python3 - "$dest" "$EXISTING_ENV_FILE" "$rpc_file" "$rpc_explicit" <<'END_MERGE_RUNTIME_PY'
from pathlib import Path
from urllib.parse import urlparse
import os, sys

dest_path = Path(sys.argv[1])
existing_path = Path(sys.argv[2]) if sys.argv[2] else None
rpc_path = Path(sys.argv[3]) if sys.argv[3] else None
rpc_explicit = sys.argv[4] == "1"

REQUIRED_RPC = ("BSC_RPC_URL", "SOLANA_RPC_URL")
REQUIRED_ORIGIN = ("APP_PUBLIC_ORIGIN",)
OPTIONAL_KEYS = ("GMGN_API_KEY",)
PLACEHOLDERS = {"", "change-me", "replace-me", "your-rpc-url", "your-api-key"}

def clean(v):
    return v.strip().strip('"').strip("'")

def is_real(v):
    c = clean(v)
    return bool(c) and c.lower() not in PLACEHOLDERS and "<" not in c and ">" not in c

def parse_env(path):
    if not path or not path.is_file():
        return {}
    data = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        s = line.strip()
        if not s or s.startswith("#") or "=" not in s:
            continue
        k, v = s.split("=", 1)
        data[k.strip()] = v
    return data

def valid_rpc(key, raw):
    c = clean(raw)
    u = urlparse(c)
    if u.scheme not in ("https", "http") or not u.hostname:
        return False
    if key == "BSC_RPC_URL":
        return u.scheme == "https" or u.hostname in ("localhost", "127.0.0.1")
    return True

def valid_origin(raw):
    c = clean(raw)
    try:
        u = urlparse(c)
    except ValueError:
        return False
    if u.scheme not in ("http", "https") or not u.hostname:
        return False
    if u.username or u.password or u.path or u.params or u.query or u.fragment:
        return False
    return True

dest_real = dest_path.resolve()
sources = []
def add_source(label, path):
    if path and path.is_file() and path.resolve() != dest_real:
        sources.append((label, parse_env(path)))

if rpc_explicit:
    add_source(str(rpc_path), rpc_path)
    add_source(str(existing_path), existing_path)
else:
    add_source(str(existing_path), existing_path)
    add_source(str(rpc_path), rpc_path)
sources.append(("process environment", os.environ))

current = parse_env(dest_path)
updates = {}
merged_from = {}
for key in (*REQUIRED_ORIGIN, *REQUIRED_RPC, *OPTIONAL_KEYS):
    if is_real(current.get(key, "")):
        continue
    for label, src_map in sources:
        val = src_map.get(key, "")
        if is_real(val):
            updates[key] = val
            merged_from.setdefault(label, []).append(key)
            break

if updates:
    lines, replaced = [], set()
    for raw in dest_path.read_text(encoding="utf-8").splitlines(True):
        core = raw[:-1] if raw.endswith("\n") else raw
        nl = "\n" if raw.endswith("\n") else ""
        if core.endswith("\r"):
            core, nl = core[:-1], "\r\n"
        stripped = core.strip()
        if stripped and not stripped.startswith("#") and "=" in stripped:
            k = stripped.split("=", 1)[0].strip()
            if k in updates:
                lines.append(f"{k}={updates[k]}{nl}")
                replaced.add(k)
                continue
        lines.append(raw)
    rem = [k for k in updates if k not in replaced]
    if rem:
        if lines and not lines[-1].endswith("\n"):
            lines[-1] += "\n"
        for k in rem:
            lines.append(f"{k}={updates[k]}\n")
    dest_path.write_text("".join(lines), encoding="utf-8")
    for label, keys in merged_from.items():
        print(f"merged runtime env keys ({', '.join(keys)}) from {label} into {dest_path}")

final = parse_env(dest_path)
origin_val = final.get("APP_PUBLIC_ORIGIN", "")
if not is_real(origin_val) or not valid_origin(origin_val):
    sys.stderr.write(
        "missing or invalid APP_PUBLIC_ORIGIN (must be an HTTP(S) origin such as http://<host> without a path).\n"
        "Set APP_PUBLIC_ORIGIN in host deploy/.env or process environment (see deploy/README.md).\n"
    )
    sys.exit(1)

missing_rpc = [k for k in REQUIRED_RPC if not is_real(final.get(k, ""))]
if missing_rpc:
    hint = f" (configured RPC_ENV_FILE={rpc_path} not found)" if rpc_explicit and rpc_path and not rpc_path.is_file() else ""
    sys.stderr.write(
        f"missing required RPC env key(s): {', '.join(missing_rpc)}{hint}.\n"
        "Provide them in host deploy/.env (mode 600) or RPC_ENV_FILE (see deploy/README.md).\n"
    )
    sys.exit(1)

invalid_rpc = [k for k in REQUIRED_RPC if not valid_rpc(k, final[k])]
if invalid_rpc:
    sys.stderr.write(
        f"invalid RPC URL format for key(s): {', '.join(invalid_rpc)} "
        "(BSC_RPC_URL must be https:// or loopback http://127.0.0.1|localhost; see deploy/README.md).\n"
    )
    sys.exit(1)
END_MERGE_RUNTIME_PY
}

prepare_env_file() {
  umask 077
  local created_env=0
  if [[ ! -f "$ENV_FILE" ]]; then
    created_env=1
    if [[ ! -f "$ENV_EXAMPLE" ]]; then
      echo "missing $ENV_EXAMPLE" >&2
      exit 1
    fi
    cp "$ENV_EXAMPLE" "$ENV_FILE"
    chmod 600 "$ENV_FILE"
    local reused=0
    if [[ -n "$EXISTING_ENV_FILE" && -f "$EXISTING_ENV_FILE" ]] \
       && [[ "$(realpath "$EXISTING_ENV_FILE")" != "$(realpath "$ENV_FILE")" ]] \
       && ! env_has_placeholder_password "$EXISTING_ENV_FILE"; then
      if copy_db_credentials "$EXISTING_ENV_FILE" "$ENV_FILE"; then
        echo "created $ENV_FILE (mode 600); reused existing host database credentials from $EXISTING_ENV_FILE"
        reused=1
      fi
    fi
    if [[ "$reused" -eq 0 ]]; then
      if pg_volume_exists; then
        echo "refusing to generate a new database password: volume $PG_VOLUME_NAME already exists, but no reusable host env was found (EXISTING_ENV_FILE=${EXISTING_ENV_FILE:-<unset>}; see deploy/README.md)" >&2
        rm -f "$ENV_FILE"
        exit 1
      fi
      local password
      password="$(openssl rand -base64 24 | tr -d "/+\n" | head -c 32)"
      python3 - "$ENV_FILE" "$password" <<'END_ENV_PY'
from pathlib import Path
import sys
path, password = Path(sys.argv[1]), sys.argv[2]
text = path.read_text(encoding="utf-8")
text = text.replace("POSTGRES_PASSWORD=change-me", "POSTGRES_PASSWORD=" + password, 1)
old = "DATABASE_URL=postgresql://snk:change-me@db:5432/snk_onchain?schema=public"
new = "DATABASE_URL=postgresql://snk:" + password + "@db:5432/snk_onchain?schema=public"
if old not in text:
    sys.exit("deploy/.env.example DATABASE_URL line changed; refusing to rewrite")
text = text.replace(old, new, 1)
path.write_text(text, encoding="utf-8")
END_ENV_PY
      echo "created $ENV_FILE (mode 600) with a generated database password"
    fi
  else
    chmod 600 "$ENV_FILE" || true
    if env_has_placeholder_password "$ENV_FILE"; then
      echo "refusing to start: $ENV_FILE still has the example database password" >&2
      exit 1
    fi
  fi

  if ! merge_runtime_env "$ENV_FILE"; then
    [[ "$created_env" -eq 1 ]] && rm -f "$ENV_FILE"
    exit 1
  fi
  chmod 600 "$ENV_FILE" || true

  if grep -E "^(AGENT_EXECUTION_ENABLED=)(true|1|yes)$" "$ENV_FILE" >/dev/null 2>&1; then
    echo "refusing to start: AGENT_EXECUTION_ENABLED is on in $ENV_FILE" >&2
    exit 1
  fi
}

resolve_and_validate_gateway() {
  GATEWAY_NGINX_CONF="$(resolve_setting GATEWAY_NGINX_CONF "")"
  GATEWAY_CONTAINER="$(resolve_setting GATEWAY_CONTAINER "")"
  GATEWAY_EXTRA="$(resolve_setting GATEWAY_EXTRA "")"
  BACKUP_ROOT="$(resolve_setting BACKUP_ROOT "/tmp/snk-onchain-agent-deploy-backups")"
  GATEWAY_PROTECTED_PATHS="$(resolve_setting GATEWAY_PROTECTED_PATHS "")"
  GATEWAY_ROOT_INDEX_PROJECTS="$(resolve_setting GATEWAY_ROOT_INDEX_PROJECTS "")"

  local missing=0
  if [[ -z "$GATEWAY_NGINX_CONF" ]]; then
    echo "missing required GATEWAY_NGINX_CONF; set it in host env or durable deploy/.env (see deploy/README.md)" >&2
    missing=1
  fi
  if [[ -z "$GATEWAY_CONTAINER" ]]; then
    echo "missing required GATEWAY_CONTAINER; set it in host env or durable deploy/.env (see deploy/README.md)" >&2
    missing=1
  fi
  if [[ -z "$GATEWAY_EXTRA" ]]; then
    echo "missing required GATEWAY_EXTRA; set it in host env or durable deploy/.env (see deploy/README.md)" >&2
    missing=1
  fi
  if [[ "$missing" -ne 0 ]]; then
    exit 1
  fi
  export GATEWAY_NGINX_CONF GATEWAY_CONTAINER GATEWAY_EXTRA BACKUP_ROOT \
    GATEWAY_PROTECTED_PATHS GATEWAY_ROOT_INDEX_PROJECTS EXISTING_ENV_FILE
}

restore_gateway() {
  local backup_path="$1"
  if [[ -z "$backup_path" ]]; then
    echo "no gateway backup to restore" >&2
    return 1
  fi
  if [[ -d "$backup_path" && -f "$backup_path/nginx.conf" ]]; then
    echo "restoring gateway files from $backup_path" >&2
    cp -a "$backup_path/nginx.conf" "$GATEWAY_NGINX_CONF"
    if [[ -n "${GATEWAY_EXTRA:-}" && -f "$backup_path/snk-onchain-agent.conf" ]]; then
      cp -a "$backup_path/snk-onchain-agent.conf" "$GATEWAY_EXTRA/snk-onchain-agent.conf"
    fi
  elif [[ -f "$backup_path" ]]; then
    echo "restoring gateway nginx from $backup_path" >&2
    cp -a "$backup_path" "$GATEWAY_NGINX_CONF"
  else
    echo "no gateway backup to restore" >&2
    return 1
  fi
  if docker exec "$GATEWAY_CONTAINER" nginx -t; then
    docker exec "$GATEWAY_CONTAINER" nginx -s reload
    echo "restored and reloaded gateway from backup"
    return 0
  fi
  echo "restored file but nginx -t failed on the backup; manual intervention needed" >&2
  return 1
}

main() {
  local dry_run="${DEPLOY_DRY_RUN:-0}"
  if [[ "${1:-}" == "--check-only" || "${1:-}" == "--dry-run" ]]; then
    dry_run=1
  fi

  init_deploy_defaults
  cd "$REPO"

  if [[ ! -f "$COMPOSE_FILE" ]]; then
    echo "missing $COMPOSE_FILE" >&2
    exit 1
  fi
  if [[ ! -f "$COMPOSE_CLIS_FILE" ]]; then
    echo "missing $COMPOSE_CLIS_FILE" >&2
    exit 1
  fi

  prepare_env_file
  stage_tvlib "$STAGE_ROOT"
  export TVLIB_CONTEXT="$STAGE_ROOT"
  resolve_tv_assets
  resolve_and_validate_clis
  export IMAGE_TAG

  if [[ "$dry_run" == "1" ]]; then
    if [[ "${DEPLOY_SKIP_DOCKER:-0}" != "1" ]]; then
      docker compose -f "$COMPOSE_FILE" -f "$COMPOSE_CLIS_FILE" config -q
    fi
    echo "dry-run preflight passed for IMAGE_TAG=$IMAGE_TAG"
    return 0
  fi

  resolve_and_validate_gateway

  docker network inspect snk-ingress >/dev/null 2>&1 || docker network create snk-ingress >/dev/null
  docker compose -f "$COMPOSE_FILE" -f "$COMPOSE_CLIS_FILE" up -d --build --wait

  local hook_out hook_rc backup_conf verify_rc public_origin
  hook_out="$(mktemp)"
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

  public_origin="$(read_env_key "$ENV_FILE" APP_PUBLIC_ORIGIN)"
  public_origin="${public_origin:-http://<preprod-host>}"
  echo "deploy finished for IMAGE_TAG=$IMAGE_TAG"
  echo "public path: ${public_origin%/}/snk-onchain-agent/"
}

if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
  main "$@"
fi
