#!/usr/bin/env bash
# Idempotently hook this project into the shared host gateway.
# Does not steal port 80, does not rewrite pre-existing sibling locations.
# Steady state: write $GATEWAY_EXTRA/snk-onchain-agent.conf
# (included from the shared server block) and merge the root index in
# the main nginx.conf. Location blocks are not inserted into the main
# file when the include line is present.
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

GATEWAY_NGINX_CONF="$(resolve_setting GATEWAY_NGINX_CONF "")"
GATEWAY_CONTAINER="$(resolve_setting GATEWAY_CONTAINER "")"
INGRESS_NETWORK="$(resolve_setting INGRESS_NETWORK "snk-ingress")"
BACKUP_ROOT="$(resolve_setting BACKUP_ROOT "/tmp/snk-onchain-agent-deploy-backups")"
GATEWAY_EXTRA="$(resolve_setting GATEWAY_EXTRA "")"
GATEWAY_PROTECTED_PATHS="$(resolve_setting GATEWAY_PROTECTED_PATHS "")"
GATEWAY_ROOT_INDEX_PROJECTS="$(resolve_setting GATEWAY_ROOT_INDEX_PROJECTS "")"
GATEWAY_LOCAL_URL="$(resolve_setting GATEWAY_LOCAL_URL "http://127.0.0.1")"
SNIPPET_FILE="${SNIPPET_FILE:-}"

if [[ -z "$SNIPPET_FILE" ]]; then
  SNIPPET_FILE="$here/nginx-location.conf"
fi

if [[ -z "$GATEWAY_NGINX_CONF" ]]; then
  echo "missing required GATEWAY_NGINX_CONF; set it in host env or durable deploy/.env (see deploy/README.md)" >&2
  exit 1
fi
if [[ -z "$GATEWAY_CONTAINER" ]]; then
  echo "missing required GATEWAY_CONTAINER; set it in host env or durable deploy/.env (see deploy/README.md)" >&2
  exit 1
fi
if [[ -z "$GATEWAY_EXTRA" ]]; then
  echo "missing required GATEWAY_EXTRA; set it in host env or durable deploy/.env (see deploy/README.md)" >&2
  exit 1
fi

if [[ ! -f "$GATEWAY_NGINX_CONF" ]]; then
  echo "gateway nginx.conf not found: $GATEWAY_NGINX_CONF (check GATEWAY_NGINX_CONF; see deploy/README.md)" >&2
  exit 1
fi
if [[ ! -f "$SNIPPET_FILE" ]]; then
  echo "snippet not found: $SNIPPET_FILE" >&2
  exit 1
fi
if ! docker inspect "$GATEWAY_CONTAINER" >/dev/null 2>&1; then
  echo "gateway container not running: $GATEWAY_CONTAINER (check GATEWAY_CONTAINER; see deploy/README.md)" >&2
  exit 1
fi

stamp="$(date +%Y%m%d-%H%M%S)"
backup_dir="$BACKUP_ROOT/snk-onchain-agent-gateway-$stamp"
mkdir -p "$backup_dir"
cp -a "$GATEWAY_NGINX_CONF" "$backup_dir/nginx.conf"
if [[ -f "$GATEWAY_EXTRA/snk-onchain-agent.conf" ]]; then
  cp -a "$GATEWAY_EXTRA/snk-onchain-agent.conf" "$backup_dir/snk-onchain-agent.conf"
fi
echo "backed up gateway files -> $backup_dir"

mkdir -p "$GATEWAY_EXTRA"
chmod 755 "$GATEWAY_EXTRA"
if [[ ! -f "$GATEWAY_EXTRA/00-placeholder.conf" ]]; then
  printf '%s\n' '# Placeholder so include /etc/nginx/gateway-extra/*.conf does not fail when no sibling configs exist.' > "$GATEWAY_EXTRA/00-placeholder.conf"
  chmod 644 "$GATEWAY_EXTRA/00-placeholder.conf"
fi

python3 - "$SNIPPET_FILE" "$GATEWAY_EXTRA/snk-onchain-agent.conf" <<'END_SNIPPET_PY'
import re, sys
from pathlib import Path
snippet = Path(sys.argv[1]).read_text()
dest = Path(sys.argv[2])
marked = re.search(r"# BEGIN snk-onchain-agent.*?# END snk-onchain-agent", snippet, re.S)
block = (marked.group(0) if marked else snippet.strip()) + "\n"
dest.write_text(block if block.endswith("\n") else block + "\n")
print("wrote", dest)
END_SNIPPET_PY

docker network inspect "$INGRESS_NETWORK" >/dev/null 2>&1 || docker network create "$INGRESS_NETWORK" >/dev/null
if docker inspect "$GATEWAY_CONTAINER" --format '{{json .NetworkSettings.Networks}}' | grep -q "\"$INGRESS_NETWORK\""; then
  echo "gateway already on $INGRESS_NETWORK"
else
  docker network connect "$INGRESS_NETWORK" "$GATEWAY_CONTAINER"
  echo "connected $GATEWAY_CONTAINER to $INGRESS_NETWORK"
fi

if grep -q 'include /etc/nginx/gateway-extra/\*\.conf;' "$GATEWAY_NGINX_CONF"; then
  hook_mode=include
else
  hook_mode=fallback
  echo "WARNING: $GATEWAY_NGINX_CONF has no include /etc/nginx/gateway-extra/*.conf; falling back to the in-file hook. Apply the shared include-based gateway configuration (nginx.conf include line + compose mount of $GATEWAY_EXTRA, and ensure $INGRESS_NETWORK exists) so locations live only in the extra dir." >&2
fi

python3 - "$GATEWAY_NGINX_CONF" "$SNIPPET_FILE" "$hook_mode" "$GATEWAY_PROTECTED_PATHS" "$GATEWAY_ROOT_INDEX_PROJECTS" <<'END_HOOK_PY'
import re, sys
from pathlib import Path

conf_path = Path(sys.argv[1])
snippet_path = Path(sys.argv[2])
mode = sys.argv[3]
protected_raw = sys.argv[4]
root_projects_raw = sys.argv[5]

def split_paths(raw):
    out = []
    for token in re.split(r"[\s,]+", raw.strip()):
        if token and token not in out:
            out.append(token)
    return out

protected_paths = split_paths(protected_raw)
explicit_projects = split_paths(root_projects_raw)
own_path = "/snk-onchain-agent/"

text = conf_path.read_text(encoding="utf-8")
outside_before = re.sub(
    r"(?m)^[ \t]*# BEGIN snk-onchain-agent.*?# END snk-onchain-agent\n*",
    "",
    text,
    flags=re.S,
)
existing_locations = re.findall(r"(?m)^[ \t]*(location\s+[^{]+\{)", outside_before)

snippet = snippet_path.read_text(encoding="utf-8").strip() + "\n\n"
marked_src = re.search(r"# BEGIN snk-onchain-agent.*?# END snk-onchain-agent", snippet, re.S)
block = (marked_src.group(0) if marked_src else snippet.strip()) + "\n\n"
marked = re.search(r"(?m)^[ \t]*# BEGIN snk-onchain-agent.*?# END snk-onchain-agent\n*", text, re.S)

if mode == "fallback":
    indented = "    " + block.replace("\n", "\n    ").rstrip() + "\n\n"
    if marked:
        text = text[:marked.start()] + indented + text[marked.end():]
    else:
        root = re.search(r"\n    location = / \{", text)
        if not root:
            sys.exit("could not find the root location = / block to insert before")
        text = text[:root.start()] + "\n" + indented + text[root.start():]
elif marked:
    text = text[:marked.start()] + text[marked.end():]
    text = re.sub(r"\n{3,}", "\n\n", text)

expected_index_projects = []

def update_index(match):
    global expected_index_projects
    existing_items = split_paths(match.group(1))
    items = list(explicit_projects) if explicit_projects else list(existing_items)
    for p in protected_paths:
        if p not in items:
            items.append(p)
    if own_path not in items:
        items.append(own_path)
    expected_index_projects = items
    return f'return 200 "Available projects: {", ".join(items)}\\n";'

new_text, n = re.subn(
    r'return 200 "Available projects:([^"]*)\\n";',
    update_index,
    text,
    count=1,
)
expected_index_line = f'return 200 "Available projects: {", ".join(expected_index_projects)}\\n";'
if n != 1 or not expected_index_projects or expected_index_line not in new_text:
    sys.exit("refusing to write: root index return line was not updated")

for loc_hdr in existing_locations:
    if loc_hdr not in new_text:
        sys.exit(f"refusing to write: pre-existing location missing after edit: {loc_hdr}")

for p in protected_paths:
    if p not in expected_index_projects:
        sys.exit(f"refusing to write: protected path {p} missing from root index")
    suffix = "" if p.endswith("/") else "/?"
    loc_re = re.compile(rf"(?m)^[ \t]*location\s+(?:=\s+|\^~\s+)?{re.escape(p)}{suffix}(?:\s|\{{)")
    if not loc_re.search(new_text):
        sys.exit(f"refusing to write: protected location {p} missing after edit")

if mode != "fallback" and "# BEGIN snk-onchain-agent" in new_text:
    sys.exit("refusing to write: in-file hook block still present after include-mode edit")
if mode != "fallback" and "include /etc/nginx/gateway-extra/*.conf;" not in new_text:
    sys.exit("refusing to write: include /etc/nginx/gateway-extra/*.conf; missing after include-mode edit")

with open(conf_path, "w", encoding="utf-8") as handle:
    handle.write(new_text)
print("updated", conf_path, "mode=" + mode)
END_HOOK_PY

restore_backup() {
  cp -a "$backup_dir/nginx.conf" "$GATEWAY_NGINX_CONF"
  if [[ -f "$backup_dir/snk-onchain-agent.conf" ]]; then
    cp -a "$backup_dir/snk-onchain-agent.conf" "$GATEWAY_EXTRA/snk-onchain-agent.conf"
  fi
}

if ! docker exec "$GATEWAY_CONTAINER" nginx -t; then
  echo "nginx -t failed, restoring backup" >&2
  restore_backup
  docker exec "$GATEWAY_CONTAINER" nginx -t
  exit 1
fi
docker exec "$GATEWAY_CONTAINER" nginx -s reload
# `nginx -s reload` returns before new workers replace old ones.
live=0
local_base="${GATEWAY_LOCAL_URL%/}"
for _ in $(seq 1 30); do
  body="$(curl -sS -m 3 "$local_base/" || true)"
  code="$(curl -sS -m 3 -o /dev/null -w '%{http_code}' "$local_base/snk-onchain-agent/" || true)"
  if printf '%s' "$body" | grep -q "/snk-onchain-agent/" && [[ "$code" == "200" ]]; then
    live=1
    break
  fi
  sleep 0.2
done
if [[ "$live" -ne 1 ]]; then
  echo "reload did not become live; restoring backup" >&2
  restore_backup
  docker exec "$GATEWAY_CONTAINER" nginx -t
  docker exec "$GATEWAY_CONTAINER" nginx -s reload
  exit 1
fi
echo "gateway reloaded (mode=$hook_mode)"
