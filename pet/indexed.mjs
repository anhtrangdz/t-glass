import {crc32,deflateSync} from 'node:zlib';
import assert from 'node:assert/strict';
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b};
function chunk(kind,bytes){
  const data=Buffer.concat([Buffer.from(kind),bytes]);
  return Buffer.concat([u32(bytes.length),data,u32(crc32(data))]);
}
// A single alpha-indexed PNG per pet. Keep exactly the original RGBA
// palette. Empty pixels are transparent and the preview scenery is omitted.
export function indexed(w,h,rgba){
  const colors=new Map([[0,0]]);
  const rows=Buffer.alloc((w+1)*h);
  assert.equal(rgba.length,w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const color=rgba.readUInt32BE(4*(w*y+x));
    if(!colors.has(color)) colors.set(color,colors.size);
    rows[y*(w+1)+1+x]=colors.get(color);
  }
  assert.ok(colors.size<=256);
  const palette=Buffer.concat([...colors.keys()].map(n=>u32(n).subarray(0,3)));
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
    chunk('IHDR',Buffer.concat([u32(w),u32(h),Buffer.from([8,3,0,0,0])])),
    chunk('PLTE',palette),chunk('tRNS',Buffer.from([...colors.keys()].map(n=>n&255))),
    chunk('IDAT',deflateSync(rows,{level:9})),chunk('IEND',Buffer.alloc(0))]);
}
