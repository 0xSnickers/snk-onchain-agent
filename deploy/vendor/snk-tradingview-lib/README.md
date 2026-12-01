# Slim TradingView wrapper packages for deploy / CI

`mobile/metro.config.js` resolves `@snk-tradingview-lib/*` from a sibling
`snk-tradingview-lib` checkout. That tree is not a git repository and is
too large to copy wholesale (local copy is about 1.3G including
`node_modules`).

This directory is a trimmed snapshot of `packages/{core,datafeed,overlays,react}`
containing only `package.json` and `dist`, used by:

- `deploy/deploy.sh` as a fallback source when staging the `tvlib` Docker
  build context
- `.github/workflows/ci.yml` to materialize the sibling path so
  `npm --prefix mobile run check` (includes `build:web`) can run on
  GitHub-hosted runners

The TradingView charting library static assets stay in
`mobile/public/tradingview` and are not part of this snapshot.
