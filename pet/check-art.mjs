// Compare every packed cell in a browser to the transparent artwork source.
import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
const file=path=>new URL(path,import.meta.url);
const json=path=>JSON.parse(readFileSync(file(path)));
const entry=json('../repo.json').packages.find(p=>p.id.endsWith('.tpet'));
const sheets=JSON.parse(json('../'+entry.file).script.split(';\n')[0].slice('const sheets='.length));
const browser=await chromium.launch({channel:process.env.PET_BROWSER||'chrome'});
try{
  const page=await browser.newPage({reducedMotion:'reduce'});
  await page.goto(file('preview.html').href);
  const count=await page.evaluate(async sheets=>{
    let count=0;
    const target=sprite(),c=target.getContext('2d',{willReadFrequently:true});
    for(const [i,a] of sheets.entries()){
      const img=new Image();
      img.src='data:image/png;base64,'+a.png;
      await img.decode();
      const start=Math.round([1.94,.38,1.6,2.48,.82,1.13,1.91,3.6][i]*24);
      for(let n=0;n<a.frames;n++){
        c.clearRect(0,0,96,72);
        c.drawImage(img,-(n%a.cols)*96,-Math.floor(n/a.cols)*72);
        const src=c.getImageData(0,0,96,72).data;
        scene(raw,i,((n+start)%a.frames)*a.duration/a.frames,true);
        const expected=raw.getContext('2d').getImageData(0,4,96,72).data;
        for(let k=0;k<expected.length;k++)
          if(src[k]!==expected[k])throw Error(a.name+' frame '+n+' byte '+k);
        count++;
      }
    }
    return count;
  },sheets.slice(0,8));
  console.log('Exact matches:',count);
}finally{await browser.close()}
