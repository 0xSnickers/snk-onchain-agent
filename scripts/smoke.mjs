import assert from 'node:assert/strict';
const base = process.env.SMOKE_API_BASE || 'http://127.0.0.1:9010/api/v1';
async function request(path, options) {
  const r = await fetch(base + path, options); return { status: r.status, body: await r.json() };
}
assert.equal((await request('/health')).body.data.database, 'connected');
assert.equal((await request('/kols')).status, 404);
assert.equal((await request('/market/pairs?chain=invalid')).status, 400);
assert.equal((await request('/wallet/signin', { method: 'POST', headers: { Origin: 'https://example.com' } })).status, 403);
console.log('PASS: health, retired endpoint, validation and origin protection');

await import('./agent-smoke.mjs');
await import('./market-smoke.mjs');
await import('./delegation-smoke.mjs');
