// T-Pet. Transparent indexed PNG animations. Goku sprites by que- / qsab101.
// Only the selected sheet is decoded. Never change UIKit's Island views.
const WINDOW="SBSystemApertureWindow", HOST="SBSystemApertureContainerView";
const TAG=0x54504554, KEY="tpet.frames";
const scale=Math.max(1,Number(device.scale)||2);
const align=n=>Math.round(n*scale)/scale;
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
const same=(a,b)=>a===b || !!(a && b && a.isEqual_(b));
const type=v=>v && String(v.class());
function optional(obj,key){
  try { if (obj && obj.respondsToSelector_(key)) return obj.call(key); } catch (_) {}
  return null;
}
function number(key,lo,hi,def){
  const value=pref(key);
  return value!=null && Number.isFinite(+value)?clamp(+value,lo,hi):def;
}
function settings(){
  const speed={"Êm":.75,"Bình thường":1,"Nhanh":1.25,"Tĩnh":0}[pref("motion")];
  const pet=pref("pet"),goku=pet==="Goku",choice=goku?pref("goku"):pet;
  const anchor=Math.max(0,["Dynamic Island","Gần cột sóng","Gần pin","Toàn màn hình"].indexOf(pref("anchor")));
  const selected=sheets.findIndex(a=>a.name===choice && !!a.width===goku);
  return {index:selected>=0?selected:goku?sheets.findIndex(a=>a.name==="Kamehameha"):0,
    mirror:goku && !!pref("mirror"),
    anchor,x:number("x",-100,100,0)/100,y:number("y",-100,100,0)/100,
    zoom:number("zoom",50,200,100)/100,
    speed:typeof speed==="number"?speed:1, size:number("size",18,48,30),
    offset:number("offset",-100,100,0),gap:number("gap",0,32,0),
    hide:pref("hideExpanded")!==false,economy:pref("economy")!==false,
    debug:!!pref("diagnostics")};
}
let cfg=settings(), enabled=true, busy=false, ui=null, hosts=[], rediscover=true;
let lastScan=-Infinity,lastPrefs=-Infinity,lastPower=-Infinity,screen=true,low=false;
let backlight,processInfo,lastLog="",pending=null,frameJob=null,retryAt=0,lastRefresh=-Infinity;
let awakening=null,extra=null,extraRetry=0,thermalPause=false;
function report(msg,force=false){
  if ((cfg.debug || force) && msg!==lastLog) {log("[T-Pet] "+msg);lastLog=msg}
}
function power(){
  if (backlight===undefined) backlight=optional(cls("SBBacklightController"),"sharedInstance");
  if (processInfo===undefined) processInfo=optional(cls("NSProcessInfo"),"processInfo");
  screen=!!(optional(backlight,"screenIsOn")??optional(backlight,"isScreenOn")??true);
  low=!!optional(processInfo,"isLowPowerModeEnabled");
  thermalPause=Number(optional(processInfo,"thermalState"))>=2;
}
function stop(){
  frameJob=null;
  if (!ui) return;
  if (ui.native) ui.sheet.layer().removeAnimationForKey_(KEY);
  ui.native=false;
  ui.motion=null;
}
function hide(){
  if(extra && extra.visible){extra.win.setHidden_(true);extra.visible=false}
  if (!ui) return;
  if (ui.motion!==null) stop();
  if (ui.shown) {ui.root.setHidden_(true);ui.shown=false;ui.hiddenAt=Date.now()}
  if(ui.index>=0 && Date.now()-ui.hiddenAt>=6000){
    ui.sheet.setImage_(null);ui.index=-1;
  }
}
function release(){
  closeSurface();
  if (!ui) return;
  const old=ui;
  try {hide()} finally {
    ui=null;
    old.root.removeFromSuperview();
    old.sheet.setImage_(null);
  }
}
function make(){
  const create=name=>{
    const v=cls(name).alloc().initWithFrame_([0,0,1,1]);
    v.setUserInteractionEnabled_(false);
    v.setOpaque_(false);
    v.setBackgroundColor_(cls("UIColor").clearColor());
    if (v.respondsToSelector_("setAccessibilityElementsHidden:")) v.setAccessibilityElementsHidden_(true);
    return v;
  };
  const root=create("UIView"), sheet=create("UIImageView");
  root.setTag_(TAG);
  root.setClipsToBounds_(true);
  root.setHidden_(true);
  whenGone(root,"setHidden:",1);
  sheet.setContentMode_(0);
  const layer=sheet.layer();
  if (layer.respondsToSelector_("setMinificationFilter:")) layer.setMinificationFilter_("nearest");
  if (layer.respondsToSelector_("setMagnificationFilter:")) layer.setMagnificationFilter_("nearest");
  root.addSubview_(sheet);
  ui={root,sheet,shown:false,index:-1,frame:null,motion:null,native:false};
}
function load(index,still){
  const a=sheets[index];
  stop();
  if(ui.index>=0)ui.sheet.setImage_(null);
  ui.index=-1;
  const bytes=cls("NSData").alloc().initWithBase64EncodedString_options_(still?a.still:a.png,0);
  const image=bytes && cls("UIImage").imageWithData_(bytes);
  if (!image) throw Error("PNG "+a.name);
  ui.sheet.setImage_(image);
  ui.index=index;ui.still=still;
}
function placeFrame(a,w,h,n){
  ui.sheet.setFrame_([-(n%a.cols)*w,-Math.floor(n/a.cols)*h,w*a.cols,h*a.rows]);
}
// Two discrete tracks in the same group advance together. The sheet never
// moves through intermediate cells, even when wrapping from one row to another.
function animate(a,w,h,speed,first,end,once){
  const duration=a.duration*((end-first)/a.frames)/speed;
  function track(axis,values){
    const f=cls("CAKeyframeAnimation").animationWithKeyPath_("position."+axis);
    f.setValues_(values);
    f.setCalculationMode_("discrete");
    f.setDuration_(duration);
    return f;
  }
  const xs=[],ys=[];
  for(let n=first;n<end;n++){
    xs.push((a.cols/2-n%a.cols)*w);
    ys.push((a.rows/2-Math.floor(n/a.cols))*h);
  }
  const group=cls("CAAnimationGroup").animation();
  group.setAnimations_([track("x",xs),track("y",ys)]);
  group.setDuration_(duration);
  group.setRepeatCount_(once?1:1000000);
  ui.sheet.layer().addAnimation_forKey_(group,KEY);
  ui.native=true;
}
// A bounded compatibility path for bridges without CAAnimationGroup.
// Schedule only one callback at a time, cancelled by a token on every edit.
function fallback(a,w,h,speed,first,end,once){
  const job={at:Date.now(),last:Date.now()};
  frameJob=job;
  function step(){
    if(job!==frameJob || !ui || !enabled || !ui.shown || !screen)return;
    const now=Date.now();
    const elapsed=Math.max(0,Math.floor((now-job.at)*speed*a.frames/(a.duration*1000)));
    if(once && elapsed>=end-first){refresh();return}
    const n=first+elapsed%(end-first);
    job.last=now;
    try {placeFrame(a,w,h,Math.max(n,0))} catch (_) {rediscover=true;return}
    after(.1,step);
  }
  after(.1,step);
}
function playback(w,h,verify){
  const a=sheets[ui.index],speed=ui.still?0:cfg.speed;
  // Only the aura loops. Remember elapsed intro frames across geometry changes,
  // lost animations, expanded music, and screen sleep.
  let first=0,end=a.frames,once=false;
  if(a.loopStart){
    const now=Date.now();
    if(!awakening)awakening={at:now,progress:0,speed};
    const advance=Math.max(0,now-awakening.at)*awakening.speed*a.frames/(a.duration*1000);
    awakening.progress=speed?Math.min(a.loopStart,awakening.progress+advance):a.loopStart;
    awakening.at=now;awakening.speed=speed;
    once=awakening.progress<a.loopStart;
    first=Math.floor(awakening.progress);
    end=once?a.loopStart:a.loopEnd;
  }
  const key=[ui.index,w,h,speed,once].join("/");
  if (ui.motion===key){
    if (frameJob && Date.now()-frameJob.last>750) return fallback(a,w,h,speed,first,end,once);
    if(!verify || !ui.native)return;
    const layer=ui.sheet.layer();
    if(!layer.respondsToSelector_("animationForKey:") || layer.animationForKey_(KEY)){
      ui.misses=0;return;
    }
    // UIKit may drop animations while the window is offscreen.
    ui.misses++;
  } else ui.misses=0;
  stop();
  // Leave a silver pose underneath the one-shot animation while waiting
  // for the next refresh. Never flash the first, dark-haired frame.
  if(ui.still)ui.sheet.setFrame_([0,0,w,h]);
  else placeFrame(a,w,h,once?a.loopStart:first);
  if(speed){
    try {
      if(ui.misses>1)throw Error("animation removed");
      animate(a,w,h,speed,first,end,once);
    } catch (_) {
      placeFrame(a,w,h,first);
      fallback(a,w,h,speed,first,end,once);
    }
    if(once){
      const state=awakening;
      after((end-awakening.progress)*a.duration/a.frames/speed+.005,()=>{
        if(enabled && state===awakening && ui?.motion===key)refresh();
      });
    }
  }
  ui.motion=key;
  report(a.name+" "+w+"x"+h+" "+(ui.native?"Core Animation":frameJob?"10 fps":"static"));
}
function discover(now){
  const list=[];
  for(const win of views(WINDOW)||[]){
    // Dispose only remnants of this tweak from an earlier jinsb session.
    let budget=72;
    function walk(parent,depth){
      if(depth>10 || budget<=0)return;
      for(const v of parent.subviews()||[]){
        if(--budget<0)break;
        const name=type(v);
        if ((name==="UIView" || name==="UIVisualEffectView") && v.tag()===0x54474c53)continue;
        if(name==="UIView" && v.tag()===TAG){
          if(!same(v,ui?.root))v.removeFromSuperview();
          continue;
        }
        if(name===HOST){list.push({host:v,win});continue}
        if(!/(?:Control|ImageView|Label|Indicator|Material|EffectView|Snapshot|RemoteView|HostingView)/.test(name))
          walk(v,depth+1);
      }
    }
    walk(win,0);
  }
  // One empty enumeration during a window swap must not erase a still
  // visible Island. Detached hosts never qualify.
  if(!list.length)for(const item of hosts){
    try{if(!item.win.isHidden() && same(item.host.window(),item.win))list.push(item)}catch(_){}
  }
  hosts=list;lastScan=now;rediscover=false;
}
function target(){
  let best=null;
  for(const {host,win} of hosts){
    if(win.isHidden() || host.isHidden() || !same(host.window(),win))continue;
    if(optional(win,"alpha")===0 || optional(host,"alpha")===0)continue;
    const box=host.convertRect_toView_(host.bounds(),win);
    if(!box || !box.every(Number.isFinite))continue;
    const [x,y,w,h]=box, bounds=win.bounds();
    if(w<26 || h<12 || h>340 || w>Math.max(device.width,device.height)+2)continue;
    if(x+w<=bounds[0] || x>=bounds[0]+bounds[2] || y+h<=bounds[1] || y>=bounds[1]+bounds[3])continue;
    // Prefer the enclosing player to the idle pill during a music handoff.
    if(!best || w*h>=best.area)best={win,box,bounds,area:w*h};
  }
  return best;
}
function closeSurface(){
  if(!extra)return;
  const old=extra.win;extra=null;
  old.setHidden_(true);
  try{old.setWindowScene_(null)}catch(_){}
}
// A short status window can clip the whole orbit. Only in that case use
// a non-key, touch-through window in the same scene. Never resize the host.
function surface(t,needed){
  if(!needed){closeSurface();return t}
  if(Date.now()<extraRetry)return t;
  try{
    const scene=optional(t.win,"windowScene");
    if(!scene || !cls("UIWindow"))return t;
    if(extra && !same(extra.owner,t.win))closeSurface();
    if(!extra){
      const win=cls("UIWindow").alloc().initWithWindowScene_(scene);
      if(!win)throw Error("window");
      extra={win,owner:t.win,visible:false};
      win.setUserInteractionEnabled_(false);
      win.setOpaque_(false);
      win.setBackgroundColor_(cls("UIColor").clearColor());
      const controller=cls("UIViewController").alloc().init();
      controller.view().setBackgroundColor_(cls("UIColor").clearColor());
      win.setRootViewController_(controller);
      win.setWindowLevel_((Number(optional(t.win,"windowLevel"))||0)+1);
      whenGone(win,"setHidden:",1);
    }
    const win=extra.win,bounds=win.bounds();
    if(!bounds || bounds[2]<t.bounds[2] || bounds[3]<t.bounds[3])throw Error("bounds");
    const box=t.win.convertRect_toWindow_(t.box,win);
    if(!box || !box.every(Number.isFinite))throw Error("coordinates");
    return {win,box,bounds};
  }catch(_){
    closeSurface();extraRetry=Date.now()+10000;
    report("using available window "+t.bounds[2]+"x"+t.bounds[3]);
    return t;
  }
}
function shift(v,start,room,delta){
  const at=clamp(v-start,0,room);
  return align(start+at+delta*(delta<0?at:room-at));
}
function draw(t,verify){
  if(cfg.hide && t.box[3]>64 && !cfg.anchor){hide();report("expanded");return}
  const a=sheets[cfg.index],orbit=a.orbit && !cfg.anchor && t.box[3]<=64 && t.box[2]>=t.box[3];
  const detached=cfg.anchor!==0 || !!cfg.x || !!cfg.y;
  const short=t.bounds[3]<Math.min(device.width,device.height) || t.bounds[2]<Math.min(device.width,device.height);
  const needsRoom=orbit && (t.box[3]*164/68>t.bounds[3] || t.box[2]*360/244>t.bounds[2]);
  const {win,box:[x,y,w,h],bounds:[left,top,bw,bh]}=surface(t,short && (detached || needsRoom));
  if(bw<1 || bh<1){hide();return}
  // Geometry uses design units, independent of the resolution of each PNG.
  const side=cfg.anchor===1 || cfg.anchor===2;
  let height=orbit?h*164/68:cfg.size*(a.orbit?164/60:a.width?84/60:1);
  let width=orbit?w*360/244:height*(a.orbit?360/164:a.width?a.width/a.height:4/3);
  const factor=Math.min(cfg.zoom*(side?Math.min(1,bw*.26/width):1),bw/width,bh/height);
  height=align(height*factor);width=align(width*factor);
  let px=x+(w-width)/2+(orbit?0:cfg.offset),py=orbit?y+h/2-height*50/164:y+h+cfg.gap;
  if(side){
    px=cfg.anchor===1?left+6:left+bw-width-6;
    py=top+Math.max(20,Number(optional(win,"safeAreaInsets")?.[0])||0)+2;
  }else if(cfg.anchor===3){
    px=left+(bw-width)/2;py=top+(bh-height)/2;
  }
  if(!detached && !orbit && (py<top || (py+height>top+bh && win.clipsToBounds()))){
    hide();report("window clips pet "+bw+"x"+bh);return;
  }
  const frame=[shift(px,left,bw-width,cfg.x),shift(py,top,bh-height,cfg.y),width,height];
  if(!ui)make();
  const still=cfg.speed===0 || thermalPause || (cfg.economy && low);
  if(ui.index!==cfg.index || ui.still!==still)load(cfg.index,still);
  if(!same(ui.root.superview(),win)){
    hide();
    win.addSubview_(ui.root);
  }
  if(extra && same(win,extra.win) && (!extra.visible || (verify && win.isHidden()))){
    win.setHidden_(false);extra.visible=true;
  }
  const actual=verify?optional(ui.root,"frame"):null;
  const moved=!ui.frame || frame.some((v,i)=>v!==ui.frame[i] ||
    (Array.isArray(actual) && Math.abs(actual[i]-v)>.25));
  if(ui.mirrored && (moved || !cfg.mirror)){
    ui.root.setTransform_([1,0,0,1,0,0]);
    ui.mirrored=false;
  }
  if(moved){
    ui.root.setFrame_(frame);
    ui.frame=frame;
  }
  if(cfg.mirror && !ui.mirrored && ui.root.respondsToSelector_("setTransform:")){
    ui.root.setTransform_([-1,0,0,1,0,0]);
    ui.mirrored=true;
  }
  if(!ui.shown || (verify && ui.root.isHidden())){ui.root.setHidden_(false);ui.shown=true}
  if(verify && optional(ui.root,"alpha")===0)ui.root.setAlpha_(1);
  playback(width,height,verify);
}
function refresh(force=false){
  if(busy || !enabled)return;
  busy=true;
  try{
    const now=Date.now();
    if(now<lastRefresh || now-lastRefresh>2000){
      rediscover=true;pending=null;lastPower=lastPrefs=-Infinity;
      if(now<lastRefresh)retryAt=0;
    }
    lastRefresh=now;
    if(pending && now-pending.at>=250){pending=null;rediscover=true}
    if(!force && now<retryAt)return;
    retryAt=0;
    const verify=force || now-lastPower>=950;
    if(verify){power();lastPower=now}
    if(!screen){hide();pending=null;rediscover=true;return}
    if(force || now-lastPrefs>=1500){
      const next=settings();
      if(next.index!==cfg.index)awakening=null;
      cfg=next;lastPrefs=now;
    }
    if(rediscover || (!hosts.length && now-lastScan>=1500) ||
       (!followsStructure && now-lastScan>=6000))discover(now);
    let current=target();
    if(!current && hosts.length && now-lastScan>600){discover(now);current=target()}
    if(!current){hide();report("waiting for Island");return}
    draw(current,verify);
  }catch(e){
    retryAt=Date.now()+(String(e).includes("PNG ")?5000:1200);
    try{release()}catch(_){}
    report("Không thể hiển thị · "+String(e).slice(0,140),true);
    rediscover=true;
  }finally{busy=false}
}
// Do not hook T-Glass's layout/visibility methods. Only structural changes
// need a new tree walk. Normal sampling reads existing hosts, never the player.
function changed(structural=true){
  if (structural)rediscover=true;
  if(!enabled || busy || pending)return;
  const ticket=pending={at:Date.now()};
  after(structural ? .025 : .08,()=>{
    if(pending!==ticket)return;
    pending=null;refresh();
  });
}
let followsStructure=true;
for(const [name,sel] of [[HOST,"didMoveToSuperview"],[WINDOW,"didAddSubview:"],[WINDOW,"willRemoveSubview:"]]){
  try{
    if(!cls(name) || hook(name,sel,(view,orig)=>{
      const result=orig();changed();return result;
    })===false)followsStructure=false;
  }catch(_){followsStructure=false}
}
onPrefs(()=>refresh(true));
onSwitch(on=>{
  enabled=!!on;
  pending=null;
  if(!enabled){hosts=[];awakening=null;release();return}
  rediscover=true;refresh(true);
});
// Geometry notifications keep the pet aligned during a resize. Core Animation
// advances its own frames. A healthy idle scene only needs a one-second check.
let followsSize=false;
try {
  if(cls(HOST)) followsSize=hook(HOST,"setBounds:",(view,orig)=>{
    const result=orig();
    if(enabled && screen && !busy)changed(false);
    return result;
  })!==false;
} catch(_){}
every(followsSize?1:.25,()=>refresh());
refresh(true);
