#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p logs
if [ ! -f server/.env ] || [ ! -f mobile/.env ]; then
  echo 'Run npm run setup first' >&2
  exit 1
fi

server_pid=""
mobile_pid=""
kill_tree() {
  local pid="$1"
  [ -n "$pid" ] || return 0
  local child
  for child in $(pgrep -P "$pid" 2>/dev/null || true); do
    kill_tree "$child"
  done
  kill "$pid" 2>/dev/null || true
}
cleanup() {
  kill_tree "$mobile_pid"
  kill_tree "$server_pid"
  wait 2>/dev/null || true
}
trap cleanup EXIT INT TERM

npm --prefix server run dev > logs/server.log 2>&1 &
server_pid=$!
ready=0
for _ in $(seq 1 90); do
  if ! kill -0 "$server_pid" 2>/dev/null; then
    echo 'API process exited. See logs/server.log:' >&2
    tail -n 20 logs/server.log >&2 || true
    exit 1
  fi
  if curl -sf -m 2 http://127.0.0.1:9010/api/v1/health >/dev/null; then
    ready=1
    break
  fi
  sleep 1
done
if [ "$ready" -ne 1 ]; then
  echo 'API did not become ready. See logs/server.log:' >&2
  tail -n 20 logs/server.log >&2 || true
  exit 1
fi

BROWSER=none npm --prefix mobile run web -- --localhost > logs/mobile.log 2>&1 &
mobile_pid=$!
mobile_ready=0
for _ in $(seq 1 90); do
  if ! kill -0 "$mobile_pid" 2>/dev/null; then
    echo 'Mobile process exited. See logs/mobile.log:' >&2
    tail -n 20 logs/mobile.log >&2 || true
    exit 1
  fi
  if curl -sf -m 2 http://127.0.0.1:8081 >/dev/null; then
    mobile_ready=1
    break
  fi
  sleep 1
done
if [ "$mobile_ready" -ne 1 ]; then
  echo 'Mobile H5 did not become ready. See logs/mobile.log:' >&2
  tail -n 20 logs/mobile.log >&2 || true
  exit 1
fi

printf 'Mobile H5: http://127.0.0.1:8081\nAPI: http://127.0.0.1:9010/api/v1/health\nLogs: logs/server.log and logs/mobile.log\n'
set +e
wait -n "$server_pid" "$mobile_pid"
status=$?
set -e
if ! kill -0 "$server_pid" 2>/dev/null; then
  echo 'API process exited unexpectedly. See logs/server.log' >&2
fi
if ! kill -0 "$mobile_pid" 2>/dev/null; then
  echo 'Mobile process exited unexpectedly. See logs/mobile.log' >&2
fi
exit "$status"
