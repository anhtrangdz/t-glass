// Optional after regenerating artwork. Each indexed sheet has one IDAT.
// Recompress the same scanlines without changing palettes or animation data.
import {zlibAsync} from '@gfx/zopfli';
import {crc32,inflateSync} from 'node:zlib';
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const art=name=>new URL('art/'+name,import.meta.url);
for(const list of ['index.json','goku.json']){
  for(const {file} of JSON.parse(readFileSync(art(list)))){
    const source=readFileSync(art(file));
    let start=8;
    while(start+12<=source.length && source.toString('ascii',start+4,start+8)!=='IDAT'){
      start+=12+source.readUInt32BE(start);
    }
    assert.ok(start+12<=source.length,file+' missing IDAT');
    const size=source.readUInt32BE(start);
    const pixels=inflateSync(source.subarray(start+8,start+8+size));
    const packed=Buffer.from(await zlibAsync(pixels,{numiterations:6,blocksplittingmax:40}));
    assert.deepEqual(inflateSync(packed),pixels);
    if(packed.length>=size)continue;
    const chunk=Buffer.alloc(packed.length+12);
    chunk.writeUInt32BE(packed.length);
    chunk.write('IDAT',4);
    packed.copy(chunk,8);
    chunk.writeUInt32BE(crc32(chunk.subarray(4,-4)),chunk.length-4);
    const result=Buffer.concat([source.subarray(0,start),chunk,source.subarray(start+12+size)]);
    writeFileSync(art(file),result);
    console.log(file,source.length,'->',result.length);
  }
}
