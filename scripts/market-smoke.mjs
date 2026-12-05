import assert from 'node:assert/strict';
const base=process.env.SMOKE_API_BASE || 'http://127.0.0.1:9010/api/v1';
for (const path of ['/market/agent-launches?chain=solana','/market/agent-launches?url=https://example.com','/market/tokens?chain=ethereum','/market/pairs?chain=all','/market/kline?chain=bsc&address=bad','/market/kline?chain=bsc&address=0x'+'1'.repeat(40)+'&resolution=2m']) {
  assert.equal((await fetch(base+path)).status,400);
}
console.log('PASS: SOL/BNB market validation');
