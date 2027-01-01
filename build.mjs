import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { Script } from 'node:vm';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { cellRect,stillFrame } from './pet/indexed.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const read = file => readFileSync(join(root, file), 'utf8').replaceAll('\r\n', '\n');
const encode = value => JSON.stringify(value, null, 2) + '\n';
const { prefs, ...meta } = JSON.parse(read('manifest.json'));
const script = read('effects.js') + '\n' + read('tweak.js');
new Script(script, { filename: 'tweak.js' });
const pkg = encode({ ...meta, prefs, script });
const file = 'packages/' + meta.id + '-' + meta.version + '.json';
const sha256 = createHash('sha256').update(pkg).digest('hex');
const repo = { name: 'T-Glass · anhtrangdz', packages: [{ ...meta, file, sha256 }] };
const {prefs:petPrefs,...petMeta}=JSON.parse(read('pet/manifest.json'));
const original=JSON.parse(read('pet/art/index.json'));
const goku=JSON.parse(read('pet/art/goku.json'));
assert.deepEqual([...original.map(a=>a.name),'Goku'],petPrefs[0].options);
assert.deepEqual(goku.map(a=>a.name),petPrefs.find(p=>p.key==='goku').options);
// Bridge.m accepts at most 256 KiB per NSData, independently of the JSON size.
function encodedImage(bytes,name){
  assert.ok(bytes.length<=0x40000,name+' exceeds the jinsb image limit: '+bytes.length);
  return bytes.toString('base64');
}
function player(tiled=false){
  return read('sprites-start.js')+read(tiled?'lumi/tiles.js':'sprites-single.js')+read('sprites.js');
}
function packSheet(directory,a){
  const png=readFileSync(join(root,directory,'art',a.file));
  assert.equal(png.readUInt32BE(16),(a.width||96)*a.cols);
  assert.equal(png.readUInt32BE(20),(a.height||72)*a.rows);
  assert.ok(a.frames<=a.cols*a.rows && a.frames>(a.rows-1)*a.cols);
  const still=encodedImage(stillFrame(a,png),a.file);
  if(directory!=='lumi')return {...a,png:encodedImage(png,a.file),still};
  const tiles=[];
  for(let row=0;row<a.rows;row+=6)for(let col=0;col<a.cols;col+=5){
    const cols=Math.min(5,a.cols-col),rows=Math.min(6,a.rows-row);
    const tile=cellRect(a,png,col,row,cols,rows);
    tiles.push({col,row,cols,rows,png:encodedImage(tile,a.file)});
    console.log(a.name,col,row,tile.length,'bytes');
  }
  return {...a,tiles,still};
}
const sheets=[...original,...goku].map(a=>packSheet('pet',a));
const petScript='const sheets='+JSON.stringify(sheets)+';\n'+read('pet/setup.js')+player()+read('pet/tweak.js');
new Script(petScript,{filename:'t-pet.js'});
const petPkg=encode({...petMeta,prefs:petPrefs,script:petScript});
const petFile='packages/'+petMeta.id+'-'+petMeta.version+'.json';
const petHash=createHash('sha256').update(petPkg).digest('hex');
repo.packages.push({...petMeta,file:petFile,sha256:petHash});
function rings(directory){
  const {prefs,...meta}=JSON.parse(read(directory+'/manifest.json'));
  const art=JSON.parse(read(directory+'/art/index.json'));
  const selector=prefs.find(p=>p.key==='effect');
  assert.deepEqual(art.map(a=>a.name),selector.options);
  const fallback=selector.options.indexOf(selector.default);
  assert.ok(fallback>=0);
  const sheets=art.map(a=>packSheet(directory,a));
  const script='const sheets='+JSON.stringify(sheets)+';\n'+
    'const lumi='+(directory==='lumi')+', defaultEffect='+fallback+';\n'+
    player(directory==='lumi')+read('orbit/tweak.js');
  new Script(script,{filename:directory+'.js'});
  const body=encode({...meta,prefs,script});
  const file='packages/'+meta.id+'-'+meta.version+'.json';
  const sha256=createHash('sha256').update(body).digest('hex');
  repo.packages.push({...meta,file,sha256});
  return [file,body];
}
const outputs=[[file,pkg],[petFile,petPkg],rings('orbit'),rings('lumi'),['repo.json',encode(repo)]];
// Check each UTF-8 download including JSON and base64 before changing the catalog.
for(const [name,body] of outputs){
  const limit=(name==='repo.json'?8:2)*1024*1024;
  const size=Buffer.byteLength(body,'utf8');
  assert.ok(size<=limit,`${name}: ${size} bytes exceeds jinsb limit of ${limit}`);
  console.log(name,size,'bytes,',limit-size,'bytes free');
}
mkdirSync(join(root,'packages'),{recursive:true});
for(const [name,body] of outputs)writeFileSync(join(root,name),body);
for(const entry of repo.packages)console.log(entry.file,entry.sha256);
