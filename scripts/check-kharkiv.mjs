import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const root = new URL('../src/assets/maps/kharkiv/', import.meta.url);
const read = path => readFileSync(new URL(path, root));
const { manifest } = JSON.parse(read('district-config.json'));
const index = JSON.parse(read('district-packs.json'));
const [x0, y0, x1, y1] = manifest.extent;
assert.equal(manifest.ratio, (y1 - y0) / (x1 - x0));
assert.equal(index.version, 1);
assert.ok(read(manifest.waterAsset + '.svg').includes('viewBox="0 0 67427 69539"'));

function checkWebP(buf, id) {
  assert.ok(buf.length >= 12, id);
  assert.equal(buf.toString('ascii', 0, 4), 'RIFF', id);
  assert.equal(buf.toString('ascii', 8, 12), 'WEBP', id);
  assert.equal(buf.readUInt32LE(4), buf.length - 8, id);
}
checkWebP(read('district-overview.webp'), 'overview');
const packs = new Map();
for (const [name, meta] of Object.entries(index.packs)) {
  const bytes = read('tile-packs/' + name + '.mnpack');
  assert.equal(bytes.length, meta.size, name);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), meta.sha256, name);
  packs.set(name, bytes);
}
function checkTile(id, entry) {
  assert.ok(entry, 'Missing tile ' + id);
  const [name, pos, len] = entry;
  const bytes = packs.get(name);
  assert.ok(bytes && [pos, len].every(Number.isSafeInteger) && pos >= 0 &&
    len >= 12 && pos + len <= bytes.length, id);
  checkWebP(bytes.subarray(pos, pos + len), id);
}
const districts = manifest.districts;
const ids = new Set(districts.map(d => d.id));
assert.equal(ids.size, districts.length);
assert.equal(districts.filter(d => d.kind === 'district').length, 9);
for (const d of districts) {
  assert.ok(d.polygons.length && d.w > 0 && d.h > 0, d.id);
  if (d.kind === 'district') checkWebP(read(d.id + '.webp'), d.id);
  else checkTile(d.id, index.tiles[d.id]);
  checkTile(d.id, index.reduced[d.id]);
}
console.log('Kharkiv OK.', ids.size, 'areas,', packs.size, 'packs.');
