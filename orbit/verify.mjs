import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {crc32,inflateSync} from 'node:zlib';
import {createHash} from 'node:crypto';

const read=path=>readFileSync(new URL('../'+path,import.meta.url));
const data=path=>JSON.parse(read(path));
const sheets=pkg=>JSON.parse(pkg.script.split(';\n')[0].slice('const sheets='.length));
const old=sheets(data('packages/io.github.anhtrangdz.torbit-0.1.0.json'));
const originalLumi=sheets(data('packages/io.github.anhtrangdz.tlumi-0.1.0.json'));
function decode(base64){
  const png=Buffer.from(base64,'base64'),chunks={};
  for(let i=8;i<png.length;){
    const end=i+8+png.readUInt32BE(i);
    assert.equal(crc32(png.subarray(i+4,end)),png.readUInt32BE(end));
    chunks[png.toString('ascii',i+4,i+8)]=png.subarray(i+8,end);
    i=end+4;
  }
  return {...chunks,size:png.length,pixels:inflateSync(chunks.IDAT)};
}
function checkTiles(a){
  const old=originalLumi.find(o=>o.name===a.name);
  const {tiles,...art}=a,{png,...meta}=old;
  assert.deepEqual(art,meta);
  const source=decode(png),stride=a.cols*a.width+1;
  assert.ok(source.size>0x40000,'0.1.0 must reproduce the bridge limit');
  const pixels=Buffer.alloc(source.pixels.length),seen=new Set();
  for(const t of tiles){
    const part=decode(t.png),w=t.cols*a.width,h=t.rows*a.height;
    assert.ok(part.size<=0x40000);
    assert.equal(part.IHDR.readUInt32BE(0),w);
    assert.equal(part.IHDR.readUInt32BE(4),h);
    assert.deepEqual(part.PLTE,source.PLTE);
    assert.deepEqual(part.tRNS,source.tRNS);
    for(let y=0;y<h;y++){
      const start=y*(w+1);
      assert.equal(part.pixels[start],0);
      part.pixels.copy(pixels,(t.row*a.height+y)*stride+1+t.col*a.width,start+1,start+1+w);
    }
    for(let y=0;y<t.rows;y++)for(let x=0;x<t.cols;x++){
      const n=(t.row+y)*a.cols+t.col+x;
      assert.ok(t.col+x<a.cols && n<a.frames && !seen.has(n));
      seen.add(n);
    }
  }
  assert.equal(seen.size,a.frames);
  assert.ok(pixels.equals(source.pixels),a.name+' pixel mismatch');
  return {...source,pixels};
}
for(const entry of data('repo.json').packages.filter(p=>['T-Lumi','T-Orbit'].includes(p.name))){
  assert.equal(createHash('sha256').update(read(entry.file)).digest('hex'),entry.sha256);
  const pkg=data(entry.file),art=sheets(pkg);
  assert.deepEqual(art.map(a=>a.name),pkg.prefs[0].options);
  assert.equal(art.length,entry.name==='T-Orbit'?4:3);
  for(const a of art){
    if(entry.name==='T-Orbit')assert.deepEqual(a,old.find(o=>o.name===a.name));
    const chunks=entry.name==='T-Lumi'?checkTiles(a):decode(a.png);
    const pixels=chunks.pixels,stride=a.cols*a.width+1;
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
