// Optional cross-package simulation. Place the t-duobar checkout beside t-glass.
// Run the published scripts with separate preferences and a shared view tree.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {scene,Node,Ink,entry} from '../t-duobar/mock.mjs';
const read=name=>JSON.parse(readFileSync(new URL(name,import.meta.url)));
const catalog=read('repo.json').packages.map(p=>read(p.file));
const WINDOW='SBSystemApertureWindow',HOST='SBSystemApertureContainerView';
Object.assign(Node.prototype,{
  class(){return this.name},backgroundColor(){return this.fill||null},contentView(){return this.items[0]},
  isUserInteractionEnabled(){return this.interactive!==false},
  cornerRadius(){return this.round||0},borderWidth(){return this.border||0},
  borderColor(){return this.outline||null},isOpaque(){return !!this.opaque},
  setAccessibilityElementsHidden_(v){this.ax=v},setAutoresizingMask_(v){this.resize=v},
  insertSubview_atIndex_(v,i){v.removeFromSuperview();v.parent=this;this.items.splice(i,0,v)},
  addAnimation_forKey_(value,k){(this.anims??={})[k]=value},
  animationForKey_(k){return this.anims?.[k]},removeAnimationForKey_(k){if(this.anims)delete this.anims[k]},
});
const track=()=>({setCalculationMode_(){},setDuration_(s){this.duration=s},setValues_(v){this.values=v},setRepeatCount_(){},setAnimations_(a){this.axes=a}});
function exercise(order,ring){
  const packages=[catalog[0],catalog[1],ring];
  const lumi=ring.name==='T-Lumi';
  const f=scene({prefs:{showClock:true,carrierText:'Test',signalSide:'Trái',carrierSide:'Trái'},
    prepare(f){f.bar.windowRef=new Node('UIWindow')}});
  const win=new Node(WINDOW,[0,0,375,667]);win.windowRef=win;win.rootViewController=()=>null;
  const host=win.addSubview_(new Node(HOST,[126.5,8,122,36]));host.round=18;
  const registry=new Map(f.hooks),sessions=[],timers=[],deferred=[];
  const classes={ [WINDOW]:{},[HOST]:{},SBSystemApertureController:{},SBSystemApertureViewController:{},
    _SBSystemApertureContainerViewContentView:{},_SBGainMapView:{},_SBSystemApertureGainMapView:{},
    _SBSystemApertureMagiciansCurtainView:{},_SBSystemApertureBackgroundView:{},_SBSystemApertureContainerBackgroundView:{},
    NSData:{alloc:()=>({initWithBase64EncodedString_options_:v=>Buffer.from(v,'base64')})},
    UIImage:{imageWithData_:data=>{
      if(data.length>0x40000)throw Error('NSData exceeds jinsb limit: '+data.length);
      return {size:data.length,width:data.readUInt32BE(16),height:data.readUInt32BE(20)};
    }},
    UIGlassEffect:{effectWithStyle_:()=>({})},
    UIVisualEffectView:{alloc:()=>({initWithEffect_:()=>{
      const v=new Node('UIVisualEffectView');
      v.addSubview_(new Node('UIView'));
      return v;
    }})},
    CAKeyframeAnimation:{animationWithKeyPath_:track},CAAnimationGroup:{animation:track},
    UIColor:{...f.context.cls('UIColor'),colorWithCGColor_:c=>c,
      colorWithWhite_alpha_:(w,a)=>new Ink(w,w,w,a)}
  };
  for(const i of order){
    const p=packages[i],prefs=Object.fromEntries(p.prefs.filter(x=>x.key).map(x=>[x.key,x.default]));
    if(i===0)Object.assign(prefs,{mode:'Original',rim:'Tĩnh'});
    else if(i===1)Object.assign(prefs,{pet:'Goku',goku:'Thức tỉnh'});
    const session={prefs,logs:[],searches:0};sessions[i]=session;
    runInNewContext(p.script,{
      ...f.context,device:{width:375,height:667,scale:2},
      cls:k=>classes[k]||f.context.cls(k),pref:k=>prefs[k],
      log:s=>session.logs.push(s),views:n=>{session.searches++;return n===WINDOW?[win]:f.context.views(n)},
      hook:(c,key,fn)=>{
        const sig=c+':'+key;assert.ok(!registry.has(sig),'duplicate '+sig);
        registry.set(sig,fn);return true;
      },
      onPrefs:fn=>session.change=fn,onSwitch:fn=>session.toggle=fn,
      every:(s,fn)=>{const timer={s,fn};timers.push(timer);return ()=>timer.off=true},
      after:(delay,fn)=>deferred.push({at:f.now+delay*1000,fn})
    });
  }
  const pet=()=>win.items.filter(v=>v.tag()===0x54504554);
  const orbit=()=>win.items.filter(v=>v.tag()===(lumi?0x544c554d:0x544f5242));
  const checkOrbit=()=>{
    assert.equal(orbit().length,1,sessions[2].logs.join());
    const layer=orbit()[0], [x,y,w,h]=layer.rect;
    const [left,top,width,height]=host.rect;
    assert.equal(layer.hidden,false);
    assert.equal(layer.interactive,false);
    assert.ok(Math.abs(x+w/2-left-width/2)<=.26);
    assert.ok(Math.abs(y+h/2-top-height/2)<=.26);
    assert.ok(Math.abs(w*238/340-width)<=.26);
    assert.ok(Math.abs(h*62/170-height)<=.26);
    const sheet=layer.items[0],anim=sheet.animationForKey_(lumi?'tlumi.frames':'torbit.frames');
    assert.ok(anim);
    if(lumi){
      assert.equal(sheet.items.length,4);
      assert.equal(anim.duration,4);
      const [xs,ys]=anim.axes.map(axis=>axis.values);
      assert.equal(xs.length,120);
      assert.equal(ys.length,120);
      for(const [i,v] of sheet.items.entries()){
        assert.equal(v.imageValue.width,1700);
        assert.equal(v.imageValue.height,1020);
        assert.deepEqual(v.rect,[i%2*5*w,Math.floor(i/2)*6*h,5*w,6*h]);
      }
      for(let n=0;n<120;n++){
        const x=sheet.rect[2]/2-xs[n],y=sheet.rect[3]/2-ys[n];
        assert.equal(x,(n%10)*w);
        assert.equal(y,Math.floor(n/10)*h);
        assert.equal(sheet.items.filter(({rect:[l,t,sw,sh]})=>
          x>=l && x+w<=l+sw && y>=t && y+h<=t+sh).length,1);
      }
    }
  };
  const root=f.badge();
  const verify=()=>{
    assert.equal(f.badge(),root);assert.ok(!root.hidden && f.battery.hidden && f.radio.hidden);
    assert.equal(f.signal.rect[0],6);
    const original=sessions[0].prefs.mode==='Original';
    assert.equal(host.items.length,original?0:1,sessions[0].logs.slice(-1).join());
    assert.equal((original?host:host.items[0]).borderWidth(),1,sessions[0].logs.slice(-1).join());
    assert.equal(pet().length,1,sessions[1].logs.slice(-1).join());
    assert.ok(!pet()[0].hidden);assert.equal(pet()[0].interactive,false);
    checkOrbit();
  };
  function second(){
    const start=f.now;
    for(let j=1;j<=4;++j){
      f.now=start+250*j;
      for(const job of deferred.splice(0))if(job.at<=f.now)job.fn();else deferred.push(job);
      for(const t of timers)if(!t.off && (j*.25)%t.s===0)t.fn();
    }
    f.now=start;f.tick(1);
  }
  verify();
  for(let i=0;i<60;i++)second();
  assert.deepEqual([f.count,...sessions.map(s=>s.searches)],[1,1,1,6]);
  assert.deepEqual(packages[2].prefs.map(p=>p.key),['effect','speed']);
  for(const effect of packages[2].prefs[0].options){
    Object.assign(sessions[2].prefs,{effect,x:100,y:100,zoom:170});
    for(const frame of [[126.5,8,122,36],[70,3,209,37],[25,10,320,152]]){
      host.rect=frame;
      sessions[2].change();
      if(frame[3]>64)assert.equal(orbit()[0].hidden,true);
      else checkOrbit();
    }
  }
  host.rect=[126.5,8,122,36];second();verify();
  if(lumi){
    f.power=true;second();
    const sheet=orbit()[0].items[0];
    assert.equal(sheet.items.length,1);
    assert.equal(sheet.items[0].imageValue.width,340);
    assert.ok(!sheet.animationForKey_('tlumi.frames'));
    f.power=false;second();verify();
    f.lit=false;for(let n=0;n<8;n++)second();
    assert.equal(sheet.items.length,0);
    f.lit=true;second();verify();
  }
  const cc=new Node('CCUIModularControlCenterOverlayViewController');
  for(let i=0;i<50;i++){
    sessions[0].prefs.mode=['Transparent','Glass Lite','Liquid Glass','Original'][i%4];
    sessions[0].change();
    sessions[1].prefs.goku=['Thức tỉnh','Truy đuổi','Thuấn di','Kamehameha','Bộc phát khí'][i%5];
    sessions[1].change();
    f.fire(cc,'viewDidAppear:',true);
    f.bar.windowRef.hidden=true;f.flush();
    const old=f.host;
    f.bar.foregroundView=()=>old;
    old.removeFromSuperview();
    f.host=f.bar.addSubview_(new Node('STUIStatusBarForegroundView'));
    for(const k of ['battery','radio','signal']){
      f[k]=f.host.addSubview_(new Node(f[k].name,f[k].rect.slice()));
    }
    f.signal.rect=[289,4,17,12];
    f.fire(cc,'viewDidDisappear:',false,()=>{f.bar.windowRef.hidden=false});
    verify();f.flush();
    f.lit=false;second();assert.equal(orbit()[0].hidden,true);
    orbit()[0].removeFromSuperview();
    f.battery.hidden=f.radio.hidden=false;root.removeFromSuperview();
    host.border=0;pet()[0].removeFromSuperview();
    if(host.items.length)host.items[0].removeFromSuperview();
    f.lit=true;second();verify();f.flush();
    assert.ok(deferred.length<=4);
  }
  sessions[0].prefs.mode='Original';sessions[0].change();
  sessions[1].toggle(false);assert.equal(pet().length,0);assert.equal(host.borderWidth(),1);
  checkOrbit();sessions[2].toggle(false);assert.equal(orbit().length,0);
  sessions[0].toggle(false);assert.equal(host.borderWidth(),0);assert.equal(f.badge(),root);
  f.toggle(false);assert.equal(f.battery.hidden,false);
  console.log(ring.name,entry.version,order.map(i=>packages[i].version).join(' + '),
    registry.size,'distinct events, 60s idle, 50 Control Center and wake cycles OK');
}
for(const ring of catalog.slice(2)){
  for(const order of [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]]) exercise(order,ring);
}
