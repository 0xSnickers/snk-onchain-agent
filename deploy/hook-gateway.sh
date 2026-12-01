#!/usr/bin/env bash
# Idempotently hook this project into the shared host gateway.
# Does not steal port 80, does not rewrite /mark-six/ locations.
# Steady state: write /home/josen/gateway-extra/snk-onchain-agent.conf
# (included from the shared server block) and merge the root index in
# the main nginx.conf. Location blocks are not inserted into the main
# file when the include line is present.
set -euo pipefail

GATEWAY_NGINX_CONF="${GATEWAY_NGINX_CONF:-/home/josen/snk-mark-six/nginx.conf}"
GATEWAY_CONTAINER="${GATEWAY_CONTAINER:-snk-mark-six-gateway-1}"
INGRESS_NETWORK="${INGRESS_NETWORK:-snk-ingress}"
BACKUP_ROOT="${BACKUP_ROOT:-/home/josen/deploy-backups}"
GATEWAY_EXTRA="${GATEWAY_EXTRA:-/home/josen/gateway-extra}"
SNIPPET_FILE="${SNIPPET_FILE:-}"

here="$(cd "$(dirname "$0")" && pwd)"
if [[ -z "$SNIPPET_FILE" ]]; then
  SNIPPET_FILE="$here/nginx-location.conf"
fi

if [[ ! -f "$GATEWAY_NGINX_CONF" ]]; then
  echo "gateway nginx.conf not found: $GATEWAY_NGINX_CONF" >&2
  exit 1
fi
if [[ ! -f "$SNIPPET_FILE" ]]; then
  echo "snippet not found: $SNIPPET_FILE" >&2
  exit 1
fi
if ! docker inspect "$GATEWAY_CONTAINER" >/dev/null 2>&1; then
  echo "gateway container not running: $GATEWAY_CONTAINER" >&2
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
  echo "WARNING: $GATEWAY_NGINX_CONF has no include /etc/nginx/gateway-extra/*.conf; falling back to the in-file hook. Apply the mark-six include-based gateway (nginx.conf include line + compose.yml mount of $GATEWAY_EXTRA, and ensure snk-ingress exists) so locations live only in the extra dir." >&2
fi

python3 - "$GATEWAY_NGINX_CONF" "$SNIPPET_FILE" "$hook_mode" <<'END_HOOK_PY'
import re, sys
from pathlib import Path

conf_path, snippet_path, mode = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3]
text = conf_path.read_text()
snippet = snippet_path.read_text().strip() + "\n\n"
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

def update_index(match):
    body = match.group(0)
    if "/snk-onchain-agent/" in body:
        return body
    return body.replace(
        "Available projects: /mark-six/",
        "Available projects: /mark-six/, /snk-onchain-agent/",
        1,
    )

new_text, n = re.subn(
    r'return 200 "Available projects:[^"]*\\n";',
    update_index,
    text,
    count=1,
)
index_line = 'return 200 "Available projects: /mark-six/, /snk-onchain-agent/\\n";'
if n != 1 or index_line not in new_text:
    sys.exit("refusing to write: root index return line was not updated")
if "location /mark-six/" not in new_text:
    sys.exit("refusing to write: /mark-six/ location missing after edit")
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
for _ in $(seq 1 30); do
  body="$(curl -sS -m 3 http://127.0.0.1/ || true)"
  code="$(curl -sS -m 3 -o /dev/null -w '%{http_code}' http://127.0.0.1/snk-onchain-agent/ || true)"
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
