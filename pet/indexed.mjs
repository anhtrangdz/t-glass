import {crc32,deflateSync,inflateSync} from 'node:zlib';
import assert from 'node:assert/strict';
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b};
function chunk(kind,bytes){
  const data=Buffer.concat([Buffer.from(kind),bytes]);
  return Buffer.concat([u32(bytes.length),data,u32(crc32(data))]);
}
// Reuse the indexed palette and the exact pose. Only this small PNG needs
// to be decoded in static or battery-saving mode.
export function stillFrame(a,png){
  const chunks={};
  for(let i=8;i<png.length;){
    const n=png.readUInt32BE(i);
    chunks[png.toString('ascii',i+4,i+8)]=png.subarray(i+8,i+8+n);
    i+=12+n;
  }
  const w=a.width||96,h=a.height||72,cell=a.poster||0;
  const src=inflateSync(chunks.IDAT),stride=w*a.cols+1;
  const dst=Buffer.alloc((w+1)*h);
  assert.ok(cell>=0 && cell<a.frames);
  for(let j=0;j<h;j++){
    const row=(Math.floor(cell/a.cols)*h+j)*stride;
    assert.equal(src[row],0,'Expected unfiltered palette indices');
    const offset=row+1+(cell%a.cols)*w;
    src.copy(dst,j*(w+1)+1,offset,offset+w);
  }
  return Buffer.concat([png.subarray(0,8),
    chunk('IHDR',Buffer.concat([u32(w),u32(h),chunks.IHDR.subarray(8)])),
    chunk('PLTE',chunks.PLTE),chunk('tRNS',chunks.tRNS),
    chunk('IDAT',deflateSync(dst,{level:9})),chunk('IEND',Buffer.alloc(0))]);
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
