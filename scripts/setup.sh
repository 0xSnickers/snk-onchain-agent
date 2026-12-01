#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f server/.env ] || cp server/.env.example server/.env
[ -f mobile/.env ] || cp mobile/.env.example mobile/.env
npm --prefix server ci
npm --prefix mobile ci
npm --prefix server run prisma:generate
npm run db:up
npm run db:migrate
