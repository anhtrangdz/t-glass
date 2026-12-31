import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { Script } from 'node:vm';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { stillFrame } from './pet/indexed.mjs';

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
function packSheet(directory,a){
  const png=readFileSync(join(root,directory,'art',a.file));
  assert.equal(png.readUInt32BE(16),(a.width||96)*a.cols);
  assert.equal(png.readUInt32BE(20),(a.height||72)*a.rows);
  assert.ok(a.frames<=a.cols*a.rows && a.frames>(a.rows-1)*a.cols);
  return {...a,png:png.toString('base64'),still:stillFrame(a,png).toString('base64')};
}
const sheets=[...original,...goku].map(a=>packSheet('pet',a));
const petScript='const sheets='+JSON.stringify(sheets)+';\n'+read('pet/setup.js')+read('sprites.js')+read('pet/tweak.js');
new Script(petScript,{filename:'t-pet.js'});
const petPkg=encode({...petMeta,prefs:petPrefs,script:petScript});
const petFile='packages/'+petMeta.id+'-'+petMeta.version+'.json';
const petHash=createHash('sha256').update(petPkg).digest('hex');
repo.packages.push({...petMeta,file:petFile,sha256:petHash});
const {prefs:orbitPrefs,...orbitMeta}=JSON.parse(read('orbit/manifest.json'));
const orbitArt=JSON.parse(read('orbit/art/index.json'));
assert.deepEqual(orbitArt.map(a=>a.name),orbitPrefs[0].options);
const orbitSheets=orbitArt.map(a=>packSheet('orbit',a));
const orbitScript='const sheets='+JSON.stringify(orbitSheets)+';\n'+read('sprites.js')+read('orbit/tweak.js');
new Script(orbitScript,{filename:'t-orbit.js'});
const orbitPkg=encode({...orbitMeta,prefs:orbitPrefs,script:orbitScript});
const orbitFile='packages/'+orbitMeta.id+'-'+orbitMeta.version+'.json';
const orbitHash=createHash('sha256').update(orbitPkg).digest('hex');
repo.packages.push({...orbitMeta,file:orbitFile,sha256:orbitHash});
// jinsb/Sources.m checks the complete UTF-8 download, including JSON and base64.
const catalog=encode(repo);
for(const [name,body,limit] of [[file,pkg,2*1024*1024],[petFile,petPkg,2*1024*1024],[orbitFile,orbitPkg,2*1024*1024],['repo.json',catalog,8*1024*1024]]){
  const size=Buffer.byteLength(body,'utf8');
  assert.ok(size<=limit,`${name}: ${size} bytes exceeds jinsb limit of ${limit}`);
  console.log(name,size,'bytes,',limit-size,'bytes free');
}
mkdirSync(join(root, 'packages'), { recursive: true });
writeFileSync(join(root, file), pkg);
writeFileSync(join(root, petFile),petPkg);
writeFileSync(join(root, orbitFile),orbitPkg);
writeFileSync(join(root, 'repo.json'), catalog);
console.log(file, sha256);
console.log(petFile,petHash);
