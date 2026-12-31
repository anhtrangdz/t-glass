// Optional export from the approved local animation project. Sprite art by
// que- / qsab101. The original source sheet is not bundled with this repo.
import {chromium} from 'playwright';
import {pathToFileURL} from 'node:url';
import {writeFileSync} from 'node:fs';
import {indexed} from './indexed.mjs';
const file=name=>new URL('art/'+name,import.meta.url);

import {quantize} from './quantize.mjs';
const browser=await chromium.launch({channel:process.env.PET_BROWSER||'chrome'});
try{
  const page=await browser.newPage({reducedMotion:'reduce'});
  await page.goto(pathToFileURL(process.argv[2]||'../T-Pet-Goku.html').href);
  await page.waitForFunction(()=>window.ready===true);
  const assets=[];
  for(let i=0;i<5;i++){
    const {meta,data}=await page.evaluate(i=>{
      // Keep both orbit textures below 2048 px per side. Render directly
      // from the animation, retaining all frames and the original layout.
      const orbit=i===1||i===4,width=orbit?240:i===0?240:304,height=orbit?110:84;
      const cols=8,rows=15,frames=120,duration=5;
      const canvas=make(width*cols,height*rows);
      g=canvas.getContext('2d',{willReadFrequently:true});
      g.imageSmoothingEnabled=false;
      for(let n=0;n<frames;n++){
        const x=n%cols*width,y=Math.floor(n/cols)*height;
        g.save();
        g.beginPath();g.rect(x,y,width,height);g.clip();
        g.translate(x+width/2,y);
        if(orbit)g.scale(width/360,height/164);
        g.translate(0,orbit?50:-34);
        scenes[i](n/24,244,68,true);
        if(orbit){
          g.globalCompositeOperation='destination-out';
          g.beginPath();g.roundRect(-122,-34,244,68,34);
          g.fillStyle='#fff';g.fill();
        }
        g.restore();
      }
      const rgba=g.getImageData(0,0,canvas.width,canvas.height).data;
      for(let j=0;j<rgba.length;j+=4){
        if(rgba[j+3]<8)rgba.fill(0,j,j+4);
        else if(rgba[j+3]<255)for(let c=0;c<4;c++)rgba[j+c]=(rgba[j+c]&248)+4;
      }
      let data='';
      for(let j=0;j<rgba.length;j+=16384)data+=String.fromCharCode(...rgba.subarray(j,j+16384));
      const meta={name:set[i][0],file:'goku-'+(i+1)+'.png',cols,rows,frames,duration,width,height,orbit,
        ...(i===0?{loopStart:61,loopEnd:94}:{}),
        poster:Math.round([2.8,.9,1.65,2.5,2.28][i]*24)};
      return {meta,data:btoa(data)};
    },i);
    const png=indexed(meta.width*meta.cols,meta.height*meta.rows,quantize(Buffer.from(data,'base64')));
    if(meta.orbit || !process.argv.includes('--orbit-only'))writeFileSync(file(meta.file),png);
    assets.push(meta);
    console.log(meta.name,png.length);
  }
  writeFileSync(file('goku.json'),JSON.stringify(assets,null,2)+'\n');
}finally{await browser.close()}
