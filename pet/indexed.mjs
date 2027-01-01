import {crc32,deflateSync,inflateSync} from 'node:zlib';
import assert from 'node:assert/strict';
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b};
function chunk(kind,bytes){
  const data=Buffer.concat([Buffer.from(kind),bytes]);
  return Buffer.concat([u32(bytes.length),data,u32(crc32(data))]);
}
// Copy complete cells without changing color, transparency or frame order.
export function cellRect(a,png,col,row,cols,rows){
  const chunks={};
  for(let i=8;i<png.length;){
    const n=png.readUInt32BE(i);
    chunks[png.toString('ascii',i+4,i+8)]=png.subarray(i+8,i+8+n);
    i+=12+n;
  }
  const cw=a.width||96,ch=a.height||72,w=cw*cols,h=ch*rows;
  assert.ok(col>=0 && row>=0 && cols>0 && rows>0 && col+cols<=a.cols && row+rows<=a.rows);
  const src=inflateSync(chunks.IDAT),stride=cw*a.cols+1;
  const dst=Buffer.alloc((w+1)*h);
  for(let j=0;j<h;j++){
    const start=(row*ch+j)*stride;
    assert.equal(src[start],0,'Expected unfiltered palette indices');
    const offset=start+1+col*cw;
    src.copy(dst,j*(w+1)+1,offset,offset+w);
  }
  return Buffer.concat([png.subarray(0,8),
    chunk('IHDR',Buffer.concat([u32(w),u32(h),chunks.IHDR.subarray(8)])),
    chunk('PLTE',chunks.PLTE),chunk('tRNS',chunks.tRNS),
    chunk('IDAT',deflateSync(dst,{level:9})),chunk('IEND',Buffer.alloc(0))]);
}
export function stillFrame(a,png){
  const cell=a.poster||0;
  assert.ok(cell>=0 && cell<a.frames);
  return cellRect(a,png,cell%a.cols,Math.floor(cell/a.cols),1,1);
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
