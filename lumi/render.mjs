import {chromium} from 'playwright';
import {readFileSync,writeFileSync} from 'node:fs';
import {indexed} from '../pet/indexed.mjs';
import {quantize} from '../pet/quantize.mjs';
const file=name=>new URL(name,import.meta.url);
const browser=await chromium.launch({channel:'chrome'});
try{
 const page=await browser.newPage();
 await page.addScriptTag({content:readFileSync(file('design.js'),'utf8')});
 const assets=[];
 for(let id=0;id<3;id++){
  const {meta,data}=await page.evaluate(id=>{
   const width=340,height=170,cols=10,rows=12,frames=cols*rows,duration=4;
   const canvas=document.createElement('canvas');
   canvas.width=width*cols;canvas.height=height*rows;
   const g=canvas.getContext('2d',{willReadFrequently:true});
   for(let n=0;n<frames;n++){
    const x=n%cols*width,y=Math.floor(n/cols)*height;
    g.save();g.beginPath();g.rect(x,y,width,height);g.clip();
    g.translate(x+width/2,y+height/2);g.scale(width/340,width/340);
    paint(g,id,n/frames);g.restore();
   }
   const rgba=g.getImageData(0,0,canvas.width,canvas.height).data;
   for(let j=0;j<rgba.length;j+=4){
    // Keep low-alpha halos smooth without indexing noise from unpremultiplication.
    const alpha=rgba[j+3];
    if(alpha<10)rgba.fill(0,j,j+4);
    else if(alpha<50){
     for(let c=0;c<3;c++)rgba[j+c]=(rgba[j+c]&192)+32;
     rgba[j+3]=alpha<17?10:alpha<31?23:40;
    }
    else for(let c=0;c<4;c++)if(rgba[j+c]<255)rgba[j+c]=(rgba[j+c]&248)+4;
   }
   let data='';
   for(let j=0;j<rgba.length;j+=16384)data+=String.fromCharCode(...rgba.subarray(j,j+16384));
   const meta={name:designs[id][0],file:['hana.png','lunar.png','wings.png'][id],cols,rows,frames,duration,width,height,poster:0};
   return {meta,data:btoa(data)};
  },id);
  // Give the faintest glow its own alpha steps so the color quantizer
  // cannot turn the entire halo into one solid disc.
  const pixels=Buffer.from(data,'base64');
  const edge=[];
  const tint=[[255,72,132],[86,170,255],[138,112,255]][id];
  for(let j=0;j<pixels.length;j+=4){
   const a=pixels[j+3];
   if(!a || a>=50)continue;
   edge.push(j,a);
   pixels.writeUInt32BE(0,j)
  }
  quantize(pixels,[138,184,164][id]);
  for(let j=0;j<edge.length;j+=2){
   pixels.set(tint,edge[j]);pixels[edge[j]+3]=edge[j+1]
  }
  const png=indexed(meta.width*meta.cols,meta.height*meta.rows,pixels);
  writeFileSync(file('art/'+meta.file),png);
  assets.push(meta);console.log(meta.name,png.length)
 }
 writeFileSync(file('art/index.json'),JSON.stringify(assets,null,2)+'\n');
}finally{await browser.close()}
