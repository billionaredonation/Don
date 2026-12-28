import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

for (const city of ['lviv','lutsk','rivne','ternopil','khmelnytskyi']) {
  const read = path => readFileSync(new URL('../src/assets/maps/'+city+'/'+path,import.meta.url));
  const {cityId,manifest:m}=JSON.parse(read('district-config.json'));
  const index=JSON.parse(read('district-packs.json'));
  const [x0,y0,x1,y1]=m.extent;
  assert.equal(cityId,city);
  assert.equal(m.ratio,(y1-y0)/(x1-x0));
  assert.equal(index.version,1);
  assert.equal(m.areas.length,city==='lviv'?6:1);
  assert.equal(m.districts.length,64);
  assert.ok(m.places.some(p=>p.kind==='local') && m.places.some(p=>p.kind==='suburb'));
  assert.ok(read(m.waterAsset+'.svg').includes('viewBox="0 0 '+(x1-x0)+' '+(y1-y0)+'"'));
  function webp(bytes){
    assert.equal(bytes.toString('ascii',0,4),'RIFF');
    assert.equal(bytes.toString('ascii',8,12),'WEBP');
    assert.equal(bytes.readUInt32LE(4),bytes.length-8);
  }
  webp(read('district-overview.webp'));
  const packs = {};
  for (const [k,p] of Object.entries(index.packs)) {
    const bytes=read('tile-packs/'+k+'.mnpack');
    assert.equal(bytes.length,p.size);
    assert.equal(createHash('sha256').update(bytes).digest('hex'),p.sha256);
    packs[k]=bytes;
  }
  const ids=new Map(m.districts.map(t=>[t.id,t]));
  for(let i=0;i<8;i++) for(let j=0;j<8;j++){
    const t=ids.get('grid_'+i+'_'+j);
    assert.ok(t && t.x<=i*12.5 && t.y<=j*12.5 && t.x+t.w>=(i+1)*12.5 && t.y+t.h>=(j+1)*12.5);
    const [k,start,len]=index.tiles[t.id];
    assert.ok(start>=0 && len>12 && start+len<=packs[k].length);
    webp(packs[k].subarray(start,start+len));
  }
  console.log(city,'OK',ids.size,'tiles,',m.places.length,'places');
}
