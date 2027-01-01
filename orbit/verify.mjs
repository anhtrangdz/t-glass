import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {crc32,inflateSync} from 'node:zlib';
import {createHash} from 'node:crypto';

const read=path=>readFileSync(new URL('../'+path,import.meta.url));
const data=path=>JSON.parse(read(path));
const sheets=pkg=>JSON.parse(pkg.script.split(';\n')[0].slice('const sheets='.length));
const old=sheets(data('packages/io.github.anhtrangdz.torbit-0.1.0.json'));
for(const entry of data('repo.json').packages.filter(p=>['T-Lumi','T-Orbit'].includes(p.name))){
  assert.equal(createHash('sha256').update(read(entry.file)).digest('hex'),entry.sha256);
  const pkg=data(entry.file),art=sheets(pkg);
  assert.deepEqual(art.map(a=>a.name),pkg.prefs[0].options);
  assert.equal(art.length,entry.name==='T-Orbit'?4:3);
  for(const a of art){
    if(entry.name==='T-Orbit')assert.deepEqual(a,old.find(o=>o.name===a.name));
    const png=Buffer.from(a.png,'base64'),chunks={};
    for(let i=8;i<png.length;){
      const end=i+8+png.readUInt32BE(i);
      assert.equal(crc32(png.subarray(i+4,end)),png.readUInt32BE(end));
      chunks[png.toString('ascii',i+4,i+8)]=png.subarray(i+8,end);
      i=end+4;
    }
    const pixels=inflateSync(chunks.IDAT),stride=a.cols*a.width+1;
    const frames=new Set();
    for(let k=0;k<a.frames;k++){
      const origin=Math.floor(k/a.cols)*a.height*stride+k%a.cols*a.width+1;
      const hash=createHash('sha256');
      let lit=0;
      for(let y=0;y<a.height;y++){
        const offset=origin+y*stride;
        hash.update(pixels.subarray(offset,offset+a.width));
        for(let x=0;x<a.width;x++){
          if(!chunks.tRNS[pixels[offset+x]])continue;
          lit++;
          const dx=Math.max(0,Math.abs((x+.5)*340/a.width-170)-88);
          const dy=(y+.5)*170/a.height-85;
          assert.ok(dx*dx+dy*dy>=24*24,a.name+' center covered at '+k);
        }
      }
      assert.ok(lit>0);
      frames.add(hash.digest('hex'));
    }
    assert.equal(frames.size,a.frames);
    console.log(entry.name,a.name,a.frames,'distinct frames, clear center');
  }
}
