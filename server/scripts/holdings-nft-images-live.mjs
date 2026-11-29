// Read-only live acceptance. No dotenv, wallet CLI, transaction or cache bypass.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
const require = createRequire(import.meta.url);
const { imageUrl } = require('../dist/common/image-url.js');
const endpoint = 'http://127.0.0.1:9010/api/v1/wallet/holdings';
const started = Date.now();
const response = await fetch(endpoint, { signal: AbortSignal.timeout(50000) });
const envelope = await response.json();
assert.equal(response.status, 200, 'Live holdings HTTP request failed');
assert.equal(envelope.code, 0, 'Live holdings returned an error');
const data = envelope.data;
assert.ok(Array.isArray(data.assets) && data.assets.length > 0, 'Holdings must not be an empty success');
assert.ok(data.imageMetadata && Array.isArray(data.imageFailures), 'Updated metadata pipeline is not observable');
const byKind = Object.fromEntries(['NFT', 'TOKEN', 'NATIVE'].map((kind) => [kind, { total: 0, withImage: 0, withoutImage: 0 }]));
const images = [];
for (const asset of data.assets) {
  const count = byKind[asset.kind];
  assert.ok(count, 'Unknown holding kind');
  count.total++;
  if (asset.imageUrl != null) {
    assert.equal(imageUrl(asset.imageUrl), asset.imageUrl, 'Image failed the existing imageUrl sanitizer');
    const host = new URL(asset.imageUrl).hostname.replace(/\.$/, '');
    assert.ok(host !== 'gmgn.ai' && !host.endsWith('.gmgn.ai'), 'GMGN image is forbidden');
    count.withImage++;
    images.push({ kind: asset.kind, name: asset.name, contractAddress: asset.contractAddress, imageUrl: asset.imageUrl });
  } else count.withoutImage++;
}
const result = {
  endpoint, sampledAt: new Date().toISOString(), responseFetchedAt: data.fetchedAt,
  elapsedMs: Date.now() - started, httpStatus: response.status, code: envelope.code,
  counts: { total: data.assets.length, withImage: images.length, withoutImage: data.assets.length - images.length, byKind },
  allNonNullImagesPassedExistingSanitizer: true,
  dataSvgDiscarded: data.imageMetadata.dataSvgDiscarded,
  dataSvgCountMeaning: 'Distinct NFT contracts in this response whose observed metadata contained an inline data SVG; unobserved/timed-out metadata is not counted.',
  balanceFailureCount: data.failures.length, balanceFailures: data.failures,
  imageFailureCount: data.imageFailures.length, imageFailures: data.imageFailures,
  images,
};
const directory = new URL('../../logs/', import.meta.url);
await mkdir(directory, { recursive: true });
await writeFile(new URL('server-holdings-nft-images-live.json', directory), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ counts: result.counts, dataSvgDiscarded: result.dataSvgDiscarded,
  balanceFailureCount: result.balanceFailureCount, imageFailureCount: result.imageFailureCount, elapsedMs: result.elapsedMs }, null, 2));
