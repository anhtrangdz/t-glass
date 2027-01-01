import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {inflateSync,crc32} from 'node:zlib';
import {runInNewContext} from 'node:vm';
const read=path=>readFileSync(new URL(path,import.meta.url));
const entry=JSON.parse(read('../repo.json')).packages.find(p=>p.id.endsWith('.tpet'));
const raw=read('../'+entry.file), pkg=JSON.parse(raw);
const sheets=JSON.parse(pkg.script.split(';\n')[0].slice('const sheets='.length));
const options=pkg.prefs[0].options;
const original=sheets.slice(0,8),goku=sheets.slice(8);
test('all downloads fit the jinsb byte limits including embedded art and metadata',()=>{
  const index=read('../repo.json');
  assert.ok(index.length<=8*1024*1024);
  for(const p of JSON.parse(index).packages){
    const data=read('../'+p.file);
    assert.ok(data.length<=2*1024*1024,p.file+' too large: '+data.length);
    assert.equal(createHash('sha256').update(data).digest('hex'),p.sha256);
  }
});
test('retains all regular artwork and timing, compact orbits retain the same frame count',()=>{
  const old=JSON.parse(read('../packages/'+entry.id+'-0.2.0.json'));
  const before=JSON.parse(old.script.split(';\n')[0].slice('const sheets='.length));
  assert.equal(before.length,sheets.length);
  function fingerprint(base64){
    const b=Buffer.from(base64,'base64'),sum=createHash('sha256');
    for(let i=8;i<b.length;){
      const size=b.readUInt32BE(i),kind=b.toString('ascii',i+4,i+8);
      const data=b.subarray(i+8,i+8+size);
      sum.update(kind).update(kind==='IDAT'?inflateSync(data):data);
      i+=size+12;
    }
    return sum.digest('hex');
  }
  for(const [i,{png,still,...meta}] of sheets.entries()){
    const {png:prior,...originalMeta}=before[i];
    const {loopStart,loopEnd,...layout}=meta;
    if(meta.orbit){
      assert.deepEqual(layout,{...originalMeta,width:240,height:110});
      assert.ok(meta.width*meta.cols<=2048 && meta.height*meta.rows<=2048);
      assert.ok(png.length<prior.length && png.length<310000);
    }else{
      assert.deepEqual(layout,originalMeta);
      assert.equal(fingerprint(png),fingerprint(prior),meta.name);
    }
  }
});
test('catalog, legacy choices and all five Goku scenes match this release',()=>{
  assert.equal(createHash('sha256').update(raw).digest('hex'),entry.sha256);
  assert.equal(sheets.length,13);
  assert.deepEqual([...original.map(a=>a.name),'Goku'],options);
  assert.deepEqual(goku.map(a=>a.name),pkg.prefs.find(p=>p.key==='goku').options);
  assert.equal(new Set(options).size,9);
  const {script,...config}=pkg;
  assert.deepEqual(config,JSON.parse(read('manifest.json')));
  const runtime=['setup.js','../sprites-start.js','../sprites-single.js','../sprites.js','tweak.js'].map(file=>read(file).toString().replaceAll('\r\n','\n')).join('');
  assert.equal(script.split(';\n').slice(1).join(';\n'),runtime);
});
for(const a of sheets)test(a.name+' has transparent, correctly bounded and varied PNG frames',()=>{
  const png=Buffer.from(a.png,'base64');
  assert.deepEqual(png,read('art/'+a.file));
  const chunks={};
  for(let n=8;n<png.length;){
    const len=png.readUInt32BE(n),end=n+8+len;
    assert.equal(crc32(png.subarray(n+4,end)),png.readUInt32BE(end));
    chunks[png.toString('ascii',n+4,n+8)]=png.subarray(n+8,end);
    n=end+4;
  }
  assert.equal(chunks.tRNS[0],0);
  const w=a.width||96,h=a.height||72;
  const bytes=inflateSync(chunks.IDAT),pitch=a.cols*w+1,unique=new Set();
  assert.equal(bytes.length,pitch*a.rows*h);
  for(let j=0;j<a.cols*a.rows;j++){
    const start=Math.floor(j/a.cols)*h*pitch+j%a.cols*w+1;
    const frame=Buffer.concat(Array.from({length:h},(_,y)=>bytes.subarray(start+y*pitch,start+y*pitch+w)));
    if(j===(a.poster||0)){
      const small=Buffer.from(a.still,'base64');
      assert.equal(small.readUInt32BE(16),w);
      assert.equal(small.readUInt32BE(20),h);
      const at=small.indexOf('IDAT');
      const pixels=inflateSync(small.subarray(at+4,at+4+small.readUInt32BE(at-4)));
      for(let y=0;y<h;y++){
        assert.deepEqual(pixels.subarray(1+y*(w+1),(y+1)*(w+1)),frame.subarray(y*w,(y+1)*w));
      }
      assert.ok(small.length<png.length);
    }
    if(j>=a.frames){assert.ok(frame.every(v=>v===0));continue}
    let visible=0;
    for(const n of frame)if(n)visible++;
    assert.ok(visible>350,a.name+' '+j+' visible '+visible);
    assert.ok(frame.length-visible>3000);
    if(a.orbit)for(let y=Math.ceil(18*h/164);y<Math.floor(82*h/164);y++){
      const radius=Math.floor(87*w/360);
      assert.ok(frame.subarray(y*w+w/2-radius,y*w+w/2+radius).every(n=>!n));
    }
    assert.ok(frame.every(n=>n<chunks.tRNS.length));
    unique.add(createHash('sha256').update(frame).digest('hex'));
  }
  assert.ok(unique.size>=25);
});
const WIN='SBSystemApertureWindow',HOST='SBSystemApertureContainerView',KEY='tpet.frames';
class View{
  constructor(kind,frame=[0,0,375,667]){
    this.kind=kind;this.frame=frame;this.children=[];this.hidden=false;
    this.opacity=1;this.writes=0;this.reads=0;this.anims={};
  }
  class(){return this.kind} isEqual_(v){return this===v}
  initWithFrame_(frame){this.frame=frame;return this}
  tag(){return this.id||0} setTag_(t){this.id=t}
  layer(){return this} bounds(){return [0,0,...this.frame.slice(2)]}
  convertRect_toView_(){return this.frame}
  isHidden(){return this.hidden} setHidden_(v){this.hidden=v}
  setOpaque_(v){this.opaque=v} setBackgroundColor_(v){this.bg=v}
  alpha(){return this.opacity} setContentMode_(v){this.mode=v}
  respondsToSelector_(sel){return typeof this[sel.replaceAll(':','_')]==='function'}
  call(key){return this[key]()}
  setFrame_(v){this.frame=Array.from(v);this.writes++}
  setTransform_(v){this.transform=Array.from(v)}
  setUserInteractionEnabled_(on){this.interactive=on}
  setAccessibilityElementsHidden_(on){this.ax=on}
  setClipsToBounds_(on){this.clip=on} clipsToBounds(){return !!this.clip}
  subviews(){this.reads++;return this.children.slice()}
  superview(){return this.parent}
  window(){return this.kind===WIN?this:this.parent?.window()}
  windowScene(){return this.scene}
  initWithWindowScene_(v){this.scene=v;return this}
  setWindowScene_(v){this.scene=v}
  setRootViewController_(v){this.controller=v}
  setWindowLevel_(v){this.level=v}
  convertRect_toWindow_(v){return [v[0]+this.frame[0],v[1]+this.frame[1],v[2],v[3]]}
  removeFromSuperview(){if(this.parent)this.parent.children=this.parent.children.filter(v=>v!==this);this.parent=null}
  addSubview_(v){v.removeFromSuperview();this.children.push(v);v.parent=this}
  setImage_(v){this.image=v}
  setMinificationFilter_(v){this.filter=v}
  addAnimation_forKey_(a,k){this.anims[k]=a}
  removeAnimationForKey_(k){delete this.anims[k]}
  animationForKey_(k){return this.anims[k]}
}
function fixture({prefs={},native=true,empty=false,fail=false}={}){
  const win=new View(WIN),host=new View(HOST,[126.5,8,122,36]);win.addSubview_(host);
  const f={win,host,windows:empty?[]:[win],time:0,screen:true,low:false,queue:[],logs:[],hooks:{},decodes:0,scans:0,
    prefs:{...Object.fromEntries(pkg.prefs.filter(p=>p.key).map(p=>[p.key,p.default])),...prefs}};
  const kit=values=>({...values,respondsToSelector_(k){return k in values},call(k){return values[k]()}});
  const classes={
    [WIN]:{},[HOST]:{},
    UIWindow:{alloc:()=>f.overlay=new View('UIWindow')},
    UIViewController:{alloc:()=>({init:()=>({view:()=>new View('UIView')})})},
    SBBacklightController:kit({sharedInstance:()=>kit({screenIsOn:()=>f.screen})}),
    NSProcessInfo:kit({processInfo:()=>kit({isLowPowerModeEnabled:()=>f.low,thermalState:()=>f.thermal||0})}),
    NSData:{alloc:()=>({initWithBase64EncodedString_options_(data){f.decodes++;return fail?null:data}})},
    UIImage:{imageWithData_:data=>sheets.find(a=>a.png===data)?.name ||
      sheets.find(a=>a.still===data)?.name+' static'},
    UIColor:{clearColor:()=>null},UIView:{alloc:()=>new View('UIView')},UIImageView:{alloc:()=>new View('UIImageView')},
    CAAnimationGroup:native?{animation:()=>({setRepeatCount_(v){this.repeat=v},setDuration_(v){this.duration=v},setAnimations_(v){this.tracks=v}})}:null,
    CAKeyframeAnimation:{animationWithKeyPath_:path=>({path,setCalculationMode_(v){this.mode=v},setValues_(v){this.values=v},setDuration_(v){this.duration=v}})}
  };
  runInNewContext(pkg.script,{device:{width:375,height:667,scale:2},Date:{now:()=>f.time},cls:name=>classes[name],
    views:name=>{assert.equal(name,WIN);f.scans++;return f.windows},pref:k=>f.prefs[k],log:s=>f.logs.push(s),
    onPrefs:fn=>f.change=fn,onSwitch:fn=>f.toggle=fn,whenGone:(v,s,n)=>f.undo=[v,s,n],
    after:(t,cb)=>f.queue.push(cb),every:(t,cb)=>{f.interval=t;f.tick=(ms=250)=>{f.time+=ms;cb()}},
    hook:(name,sel,fn)=>f.hooks[name+sel]=fn});
  f.root=()=>f.windows.flatMap(w=>w.children).find(v=>v.id===0x54504554);
  f.sheet=()=>f.root().children[0];
  f.animation=()=>f.sheet().anims[KEY];
  return f;
}
test('a single transparent, noninteractive view below the Island, no native style changes',()=>{
  const f=fixture(),v=f.root();
  assert.ok(v,f.logs.join());
  assert.deepEqual(v.frame,[167.5,44,40,30]);
  assert.equal(v.clip,true);assert.equal(v.hidden,false);
  for(const part of [v,f.sheet()]){
    assert.equal(part.interactive,false);assert.equal(part.opaque,false);assert.equal(part.ax,true);
  }
  assert.equal(f.sheet().filter,'nearest');
  assert.equal(f.host.children.length,0);assert.equal(f.host.writes,0);
  assert.deepEqual(f.undo,[v,'setHidden:',1]);
});
test('all eight choices decode one at a time with exactly synchronized tracks inside each sheet',()=>{
  const f=fixture(),root=f.root();
  for(const a of [...original,...original]){
    f.prefs.pet=a.name;f.change();
    assert.equal(f.root(),root);assert.equal(f.win.children.length,2);
    assert.equal(f.sheet().image,a.name);
    const anim=f.animation(),[x,y]=anim.tracks;
    assert.equal(anim.duration,a.duration);
    assert.deepEqual([x.path,y.path],['position.x','position.y']);
    assert.equal(x.mode,'discrete');assert.equal(y.mode,'discrete');
    assert.equal(x.values.length,a.frames);assert.equal(y.values.length,a.frames);
    for(let j=0;j<a.frames;j++){
      assert.equal(x.values[j],40*(a.cols/2-j%a.cols));
      assert.equal(y.values[j],30*(a.rows/2-Math.floor(j/a.cols)));
    }
  }
  assert.equal(f.decodes,16);
});
test('Goku upgrades with a default scene and switches in place, including reverse and low power',()=>{
  const f=fixture({prefs:{pet:'Goku',goku:undefined}}),root=f.root();
  assert.equal(f.sheet().image,'Kamehameha');
  for(const a of goku){
    f.prefs.goku=a.name;f.change();
    assert.equal(f.root(),root);assert.equal(f.win.children.length,2);
    assert.equal(f.sheet().image,a.name);
    const anim=f.animation(),[x,y,w,h]=root.frame;
    assert.equal(anim.duration,5*((a.loopStart||120)/120));
    assert.equal(anim.tracks[0].values.length,a.loopStart||120);
    assert.ok(Math.abs(x+w/2-187.5)<=.25);
    assert.equal(y,a.orbit?0:44);
    assert.equal(h,a.orbit?87:42);
    f.prefs.mirror=true;f.change();
    assert.equal(root.transform[0],-1);
    assert.equal(f.animation(),anim);
    f.low=true;f.tick(1000);assert.equal(f.animation(),undefined);
    assert.equal(f.sheet().image,a.name+' static');
    assert.deepEqual(f.sheet().frame,[0,0,w,h]);
    f.low=false;f.tick(1000);assert.ok(f.animation());
  }
  assert.equal(f.decodes,16); // six selections plus five low-power round trips
  f.prefs.pet='Momo';f.change();
  assert.equal(root.transform[0],1);assert.deepEqual(root.frame,[167.5,44,40,30]);
});
test('one transformation, then only silver aura poses despite lock, geometry and speed edits',()=>{
  const f=fixture({prefs:{pet:'Goku',goku:'Thức tỉnh'}});
  const intro=f.animation();
  assert.equal(intro.repeat,1);
  assert.equal(intro.tracks[0].values.length,61);
  f.tick(1000);f.prefs.zoom=120;f.change();
  assert.equal(f.animation().tracks[0].values.length,37);
  function aura(){
    const {tracks,repeat}=f.animation(),[,,w,h]=f.root().frame;
    assert.ok(repeat>1);
    const cells=tracks[0].values.map((v,i)=>Math.round(4-v/w)+8*Math.round(7.5-tracks[1].values[i]/h));
    assert.deepEqual(Array.from(cells),Array.from({length:33},(_,j)=>61+j));
  }
  f.tick(1600);aura();
  f.tick(60000);aura();
  f.screen=false;f.tick(1000);f.screen=true;f.tick(1000);aura();
  Object.assign(f.prefs,{motion:'Nhanh',anchor:'Gần pin',zoom:150});f.change();aura();
  f.sheet().anims={};f.tick(1000);aura();
  f.low=true;f.tick(1000);assert.equal(f.animation(),undefined);
  f.low=false;f.tick(1000);aura();
  f.prefs.goku='Truy đuổi';f.change();
  for(const cb of f.queue.splice(0))cb();
  assert.equal(f.sheet().image,'Truy đuổi');
  f.prefs.goku='Thức tỉnh';f.change();assert.equal(f.animation().repeat,1);
});
test('fallback animation never returns to the intro after awakening',()=>{
  const f=fixture({native:false,prefs:{pet:'Goku',goku:'Thức tỉnh'}});
  f.tick(2700);
  for(let j=0;j<40;j++){
    f.time+=100;
    for(const cb of f.queue.splice(0))cb();
    const [,,w,h]=f.root().frame,[x,y]=f.sheet().frame;
    const n=-x/w-y/h*8;
    assert.ok(n>=61 && n<94);
  }
});
for(const g of ['Truy đuổi','Bộc phát khí']){
  test(g+' fits short clipped windows, switches to a full scene and cleans up',()=>{
    const f=fixture({prefs:{pet:'Goku',goku:g}});
    const root=f.root();
    f.win.frame=[0,0,375,64];f.win.clip=true;f.tick();
    assert.ok(!root.hidden);assert.ok(root.frame[1]+root.frame[3]<=64);
    f.win.scene={};f.tick();
    assert.equal(root.parent,f.overlay);assert.equal(f.overlay.interactive,false);
    assert.equal(f.overlay.hidden,false);assert.equal(root.frame[3],87);
    assert.equal(root.children[0].image,g);
    f.screen=false;f.tick(1000);assert.ok(f.overlay.hidden);
    f.screen=true;f.tick(1000);assert.ok(!f.overlay.hidden);
    f.prefs.anchor='Toàn màn hình';f.prefs.y=100;f.change();
    assert.equal(root.frame[1]+root.frame[3],667);
    f.toggle(false);assert.ok(f.overlay.hidden);
    assert.equal(f.overlay.scene,null);assert.equal(root.parent,null);
  });
}
test('X and Y reach all four corners for every pet and scene, Z fits the screen',()=>{
  const f=fixture();
  for(const a of sheets){
    Object.assign(f.prefs,{pet:a.width?'Goku':a.name,goku:a.name,anchor:'Toàn màn hình',zoom:200,size:48});
    f.change();const anim=f.animation(),d=f.decodes;
    for(const x of [-100,0,100])for(const y of [-100,0,100]){
      Object.assign(f.prefs,{x,y});f.change();
      const [left,top,w,h]=f.root().frame;
      assert.ok(w>0 && h>0 && left>=0 && top>=0 && left+w<=375 && top+h<=667);
      assert.ok(Math.abs(left-(375-w)*(x+100)/200)<=.25);
      assert.ok(Math.abs(top-(667-h)*(y+100)/200)<=.25);
      assert.equal(f.animation(),anim);assert.equal(f.decodes,d);
    }
    f.prefs.zoom=50;f.change();assert.notEqual(f.animation(),anim);assert.equal(f.decodes,d);
  }
});
test('signal and battery presets stay at screen edges during expanded playback',()=>{
  const f=fixture({prefs:{anchor:'Gần cột sóng',offset:100,gap:25}});
  assert.deepEqual(f.root().frame,[6,22,40,30]);
  f.prefs.anchor='Gần pin';f.change();assert.deepEqual(f.root().frame,[329,22,40,30]);
  f.host.frame=[15,9,345,160];f.tick();
  assert.equal(f.root().hidden,false);assert.deepEqual(f.root().frame,[329,22,40,30]);
  f.win.frame=[0,0,667,375];f.tick();assert.deepEqual(f.root().frame,[621,22,40,30]);
});
test('orbit ignores old slider offsets, follows music bounds and pauses while expanded',()=>{
  const f=fixture({prefs:{pet:'Goku',goku:'Truy đuổi',gap:32,offset:100,size:48}});
  const first=f.root().frame;
  f.host.frame=[90.5,10,194,34];f.tick();
  const [x,y,w,h]=f.root().frame;
  assert.ok(w>first[2]);assert.equal(y,2);assert.equal(h,82);
  assert.ok(Math.abs(x+w/2-187.5)<=.25);
  f.host.frame=[15,9,345,160];f.tick();assert.ok(f.root().hidden);
  f.host.frame=[126.5,8,122,36];f.tick();
  assert.deepEqual(f.root().frame,first);assert.ok(f.animation());assert.equal(f.decodes,1);
});
test('moving the pet does not decode again or restart the animation, bounds stay onscreen',()=>{
  const f=fixture(),a=f.animation();f.host.frame=[0,6,82,36];
  Object.assign(f.prefs,{offset:-100,gap:4});f.change();
  assert.deepEqual(f.root().frame,[0,46,40,30]);assert.equal(f.animation(),a);
  f.host.frame=[290,6,82,36];f.prefs.offset=100;f.change();
  assert.equal(f.root().frame[0],335);f.prefs.size=48;f.change();
  assert.equal(f.root().frame[2],64);assert.equal(f.decodes,1);
  f.prefs.motion='Nhanh';f.change();assert.equal(f.animation().duration,6.5/1.25);
});
test('compact and expanded music handoff, both windows alive, hide and restore only one pet',()=>{
  const f=fixture(),old=f.root(),w=new View(WIN),player=new View(HOST,[15,9,345,160]);
  w.addSubview_(player);f.windows.push(w);
  const hook=f.hooks[HOST+'didMoveToSuperview'];
  for(let j=0;j<100;j++) assert.equal(hook(player,()=>17),17);
  assert.equal(f.queue.length,1);f.queue.shift()();assert.ok(old.hidden);
  assert.equal(f.animation(),undefined);
  f.prefs.hideExpanded=false;f.change();assert.equal(f.root(),old);
  assert.equal(old.parent,w);assert.equal(old.frame[1],169);
  player.frame=[70,9,235,38];f.tick();assert.equal(old.frame[1],47);
  w.hidden=true;f.tick();assert.equal(old.parent,f.win);assert.equal(w.children.length,1);
  assert.equal(f.decodes,1);
});
test('screen off, battery saving, static preference and uninstallation',()=>{
  const f=fixture();f.low=true;f.tick(1000);assert.equal(f.animation(),undefined);
  f.prefs.economy=false;f.change();assert.ok(f.animation());
  f.screen=0;f.tick(1100);assert.equal(f.root().hidden,true);assert.equal(f.animation(),undefined);
  f.screen=true;f.tick(1100);assert.equal(f.root().hidden,false);
  f.prefs.motion='Tĩnh';f.change();assert.equal(f.animation(),undefined);
  const view=f.sheet();f.toggle(false);assert.equal(view.image,null);assert.equal(f.root(),undefined);
  f.toggle(true);assert.equal(f.win.children.length,2);
});
test('sleep releases the decoded texture, quick transfers keep it and wake reloads once',()=>{
  const f=fixture({prefs:{pet:'Goku',goku:'Truy đuổi'}});
  f.screen=false;f.tick(1000);f.tick(1000);assert.equal(f.sheet().image,'Truy đuổi');
  f.tick(5000);assert.equal(f.sheet().image,null);assert.equal(f.animation(),undefined);
  f.screen=true;f.tick(1000);assert.equal(f.decodes,2);assert.ok(f.animation());
  f.prefs.motion='Tĩnh';f.change();assert.equal(f.sheet().image,'Truy đuổi static');
  for(let j=0;j<80;j++)f.tick();assert.equal(f.decodes,3);
});
test('idle heartbeat and coalesced resize preserve the native animation and respond to thermal pressure',()=>{
  const f=fixture({prefs:{economy:false}});
  assert.equal(f.interval,1);
  const anim=f.animation(),resize=f.hooks[HOST+'setBounds:'];
  for(let i=0;i<120;i++)resize(f.host,()=>{f.host.frame[3]=42});
  assert.equal(f.queue.length,1);f.queue.shift()();
  assert.equal(f.root().frame[1],50);assert.equal(f.scans,1);assert.equal(f.animation(),anim);
  f.thermal=2;f.tick(1000);assert.equal(f.sheet().image,'Momo static');
  f.thermal=3;f.tick(1000);assert.equal(f.decodes,2);
  f.thermal=1;f.tick(1000);assert.equal(f.sheet().image,'Momo');assert.ok(f.animation());
});
test('stable window, missed structural timer, replacement and stale callback after switch',()=>{
  const f=fixture();
  for(let j=0;j<240;j++)f.tick();
  assert.equal(f.scans,1);assert.equal(f.sheet().writes,1);
  const notify=f.hooks[HOST+'didMoveToSuperview'];
  const old=f.root(),w=new View(WIN),next=new View(HOST,[100,8,175,40]);w.addSubview_(next);
  f.windows=[w];notify(next,()=>{});const lost=f.queue.shift();
  f.tick(250);assert.equal(f.root(),old);assert.equal(f.decodes,1);
  const count=f.scans;lost();assert.equal(f.scans,count);
  notify(next,()=>{});f.toggle(false);f.toggle(true);
  const after=f.scans;f.queue.shift()();assert.equal(f.scans,after);
});
test('watchdog repairs missed prefs, replaced host, lost animation and removed pet without polling the whole tree',()=>{
  const f=fixture(),first=f.root(),a=f.animation();
  for(let i=0;i<12;i++)f.tick();
  assert.equal(f.scans,1);assert.equal(f.sheet().writes,1);
  f.sheet().anims={};f.tick(1000);assert.notEqual(f.animation(),a);
  f.prefs.pet='Bơ';f.tick(2000);assert.equal(f.sheet().image,'Bơ');
  first.removeFromSuperview();f.tick();assert.equal(f.root(),first);
  f.host.removeFromSuperview();f.win.addSubview_(new View(HOST,[36,10,200,38]));f.tick(1000);
  assert.equal(f.root().frame[1],48);
});
test('separate losses of the animation do not permanently downgrade to a timer',()=>{
  const f=fixture();
  for(let j=0;j<20;j++){
    f.sheet().anims={};f.tick(1000);assert.ok(f.animation());f.tick(1000);
  }
  assert.equal(f.queue.length,0);assert.equal(f.decodes,1);
  for(let i=0;i<2;i++){f.sheet().anims={};f.tick(1000)}
  assert.equal(f.queue.length,1);
});
test('fallback uses a single live job and cancels work on switch off',()=>{
  const f=fixture({native:false});assert.equal(f.queue.length,1);
  f.time=125;f.queue.shift()();assert.ok(f.sheet().frame[0]<0);
  f.prefs.pet='Yuki';f.change();const v=f.sheet(),writes=v.writes;
  f.queue.shift()();assert.equal(v.writes,writes);
  f.toggle(false);f.queue.shift()();assert.equal(f.queue.length,0);assert.equal(v.writes,writes);
});
test('no Island, late window, clipped host and failed decode do not modify native UI',()=>{
  const f=fixture({empty:true});assert.equal(f.decodes,0);
  f.win.frame[3]=50;f.win.clip=true;f.windows.push(f.win);f.tick(1700);assert.equal(f.root(),undefined);
  f.win.frame[3]=667;f.tick();assert.ok(f.root());
  const bad=fixture({fail:true});for(let i=0;i<15;i++)bad.tick();
  assert.equal(bad.decodes,1);assert.equal(bad.win.children.length,1);assert.equal(bad.host.writes,0);
});
