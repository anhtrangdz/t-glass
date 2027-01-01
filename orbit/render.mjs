// Render the approved T-Orbit preview as transparent, indexed sprite sheets.
import {chromium} from 'playwright';
import {pathToFileURL} from 'node:url';
import {writeFileSync,readFileSync} from 'node:fs';
import {indexed} from '../pet/indexed.mjs';
const file=name=>new URL('art/'+name,import.meta.url);

import {quantize} from '../pet/quantize.mjs';
const browser=await chromium.launch({channel:'chrome'});
try{
  const page=await browser.newPage({reducedMotion:'reduce'});
  const preview=process.argv[2]?pathToFileURL(process.argv[2]):new URL('T-Orbit.html',import.meta.url);
  await page.goto(preview.href);
  await page.evaluate(()=>blossoms.decode());
  const assets=[];
  const originals=JSON.parse(readFileSync(file('index.json')));
  for(const [i,source] of originals.entries()){
    if(source.name==='Anh đào'){
      const src=await page.evaluate(()=>blossoms.src);
      const png=Buffer.from(src.split(',')[1],'base64');
      if(!png.equals(readFileSync(file(source.file))))throw Error('0.1.0 Sakura sheet mismatch');
      assets.push(source);
      continue;
    }
    const {meta,data}=await page.evaluate(i=>{
      const width=224,height=112,cols=8,rows=15,frames=cols*rows,duration=6;
      const canvas=make(width*cols,height*rows);
      g=canvas.getContext('2d',{willReadFrequently:true});
      g.imageSmoothingEnabled=false;
      half=88;radius=31;
      const factor=width/340;
      for(let n=0;n<frames;n++){
        const x=n%cols*width,y=Math.floor(n/cols)*height;
        g.save();
        g.beginPath();g.rect(x,y,width,height);g.clip();
        g.translate(x+width/2,y+height/2);
        g.scale(factor,factor);
        g.lineJoin='round';g.lineCap='round';
        scenes[i][3](n/frames);
        g.globalCompositeOperation='destination-out';
        g.beginPath();g.roundRect(-114,-26,228,52,26);
        g.fillStyle='#fff';g.fill();
        g.restore();
      }
      const rgba=g.getImageData(0,0,canvas.width,canvas.height).data;
      for(let j=0;j<rgba.length;j+=4){
        if(rgba[j+3]<40)rgba.fill(0,j,j+4);
        else if(rgba[j+3]<255)for(let c=0;c<4;c++)rgba[j+c]=(rgba[j+c]&240)+8;
      }
      let data='';
      for(let j=0;j<rgba.length;j+=16384)data+=String.fromCharCode(...rgba.subarray(j,j+16384));
      const meta={name:scenes[i][0],file:'orbit-'+(i+1)+'.png',cols,rows,frames,duration,width,height,poster:0};
      return {meta,data:btoa(data)};
    },i);
    const png=indexed(meta.width*meta.cols,meta.height*meta.rows,quantize(Buffer.from(data,'base64'),63));
    if(meta.name!==source.name)throw Error('Preview order mismatch');
    meta.file=source.file;
    writeFileSync(file(meta.file),png);
    assets.push(meta);
    console.log(meta.name,png.length);
  }
  writeFileSync(file('index.json'),JSON.stringify(assets,null,2)+'\n');
}finally{await browser.close()}
