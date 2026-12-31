// Optional regeneration from the original pixel drawings. The release
// builder reads the checked-in PNGs and needs neither Chromium nor Playwright.
import {chromium} from 'playwright';
import {crc32,deflateSync} from 'node:zlib';
import {writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const file = name=>new URL(name,import.meta.url);
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b};
function chunk(kind,bytes){
  const data=Buffer.concat([Buffer.from(kind),bytes]);
  return Buffer.concat([u32(bytes.length),data,u32(crc32(data))]);
}
// A single alpha-indexed PNG per pet. Keep exactly the original RGBA
// palette. Empty pixels are transparent and the preview scenery is omitted.
function indexed(w,h,rgba){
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
const browser=await chromium.launch({channel:process.env.PET_BROWSER||'chrome'});
try{
  const page=await browser.newPage({reducedMotion:'reduce'});
  await page.goto(file('preview.html').href);
  const assets=[];
  for(let i=0;i<8;i++){
    const {meta,pixels,w,h}=await page.evaluate(i=>{
      const duration=[6.5,7.2,5.3,6.1,5,5.7,7,9][i];
      const frames=Math.round(duration*24), cols=12, rows=Math.ceil(frames/cols);
      const atlas=document.createElement('canvas'),w=atlas.width=cols*96,h=atlas.height=rows*72;
      const c=atlas.getContext('2d');
      // Rotate the sequence so that the resting frame also illustrates the action.
      const start=Math.round([1.94,.38,1.6,2.48,.82,1.13,1.91,3.6][i]*24);
      for(let j=0;j<frames;j++){
        const t=((j+start)%frames)*duration/frames;
        scene(raw,i,t,true);
        c.drawImage(raw,0,4,96,72,(j%cols)*96,Math.floor(j/cols)*72,96,72);
      }
      const pixels=c.getImageData(0,0,w,h).data;
      let data='';
      for(let n=0;n<pixels.length;n+=16384) data+=String.fromCharCode(...pixels.subarray(n,n+16384));
      return {meta:{name:pets[i][0],action:pets[i][1],file:codes[i]+'.png',cols,rows,frames,duration},w,h,pixels:btoa(data)};
    },i);
    const png=indexed(w,h,Buffer.from(pixels,'base64'));
    writeFileSync(file('art/'+meta.file),png);
    assets.push(meta);
    console.log(meta.name,meta.frames,png.length);
  }
  writeFileSync(file('art/index.json'),JSON.stringify(assets,null,2)+'\n');
}finally{await browser.close()}
