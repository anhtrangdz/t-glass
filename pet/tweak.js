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
  const selected=sheets.findIndex(a=>a.name===choice && !!a.width===goku);
  return {index:selected>=0?selected:goku?sheets.findIndex(a=>a.name==="Kamehameha"):0,
    mirror:goku && !!pref("mirror"),
    speed:typeof speed==="number"?speed:1, size:number("size",18,48,30),
    offset:number("offset",-100,100,0),gap:number("gap",0,32,0),
    hide:pref("hideExpanded")!==false,economy:pref("economy")!==false,
    debug:!!pref("diagnostics")};
}
let cfg=settings(), enabled=true, busy=false, ui=null, hosts=[], rediscover=true;
let lastScan=-Infinity,lastPrefs=-Infinity,lastPower=-Infinity,screen=true,low=false;
let backlight,processInfo,lastLog="",pending=false,frameJob=null,retryAt=0;
function report(msg,force=false){
  if ((cfg.debug || force) && msg!==lastLog) {log("[T-Pet] "+msg);lastLog=msg}
}
function power(){
  if (backlight===undefined) backlight=optional(cls("SBBacklightController"),"sharedInstance");
  if (processInfo===undefined) processInfo=optional(cls("NSProcessInfo"),"processInfo");
  screen=!!(optional(backlight,"screenIsOn")??optional(backlight,"isScreenOn")??true);
  low=!!optional(processInfo,"isLowPowerModeEnabled");
}
function stop(){
  frameJob=null;
  if (!ui) return;
  if (ui.native) ui.sheet.layer().removeAnimationForKey_(KEY);
  ui.native=false;
  ui.motion=null;
}
function hide(){
  if (!ui) return;
  if (ui.motion!==null) stop();
  if (ui.shown) {ui.root.setHidden_(true);ui.shown=false}
}
function release(){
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
function load(index){
  const a=sheets[index];
  const bytes=cls("NSData").alloc().initWithBase64EncodedString_options_(a.png,0);
  const image=bytes && cls("UIImage").imageWithData_(bytes);
  if (!image) throw Error("PNG "+a.name);
  stop();
  ui.sheet.setImage_(image);
  ui.index=index;
}
function placeFrame(a,w,h,n){
  ui.sheet.setFrame_([-(n%a.cols)*w,-Math.floor(n/a.cols)*h,w*a.cols,h*a.rows]);
}
// Two discrete tracks in the same group advance together. The sheet never
// moves through intermediate cells, even when wrapping from one row to another.
function animate(a,w,h,speed){
  const duration=a.duration/speed;
  function track(axis,values){
    const f=cls("CAKeyframeAnimation").animationWithKeyPath_("position."+axis);
    f.setValues_(values);
    f.setCalculationMode_("discrete");
    f.setDuration_(duration);
    return f;
  }
  const xs=[],ys=[];
  for(let n=0;n<a.frames;n++){
    xs.push((a.cols/2-n%a.cols)*w);
    ys.push((a.rows/2-Math.floor(n/a.cols))*h);
  }
  const group=cls("CAAnimationGroup").animation();
  group.setAnimations_([track("x",xs),track("y",ys)]);
  group.setDuration_(duration);
  group.setRepeatCount_(1000000);
  ui.sheet.layer().addAnimation_forKey_(group,KEY);
  ui.native=true;
}
// A bounded compatibility path for bridges without CAAnimationGroup.
// Schedule only one callback at a time, cancelled by a token on every edit.
function fallback(a,w,h,speed){
  const job={at:Date.now(),last:Date.now()};
  frameJob=job;
  function step(){
    if(job!==frameJob || !ui || !enabled || !ui.shown || !screen)return;
    const now=Date.now();
    const n=Math.floor((now-job.at)*speed*a.frames/(a.duration*1000))%a.frames;
    job.last=now;
    try {placeFrame(a,w,h,Math.max(n,0))} catch (_) {rediscover=true;return}
    after(.1,step);
  }
  after(.1,step);
}
function playback(w,h,verify){
  const a=sheets[ui.index],speed=cfg.economy&&low?0:cfg.speed;
  const key=[ui.index,w,h,speed].join("/");
  if (ui.motion===key){
    if (frameJob && Date.now()-frameJob.last>750) return fallback(a,w,h,speed);
    if(!verify || !ui.native)return;
    const layer=ui.sheet.layer();
    if(!layer.respondsToSelector_("animationForKey:") || layer.animationForKey_(KEY))return;
    // UIKit may drop animations while the window is offscreen.
    ui.misses++;
  } else ui.misses=0;
  stop();
  placeFrame(a,w,h,speed?0:a.poster||0);
  if(speed){
    try {
      if(ui.misses>1)throw Error("animation removed");
      animate(a,w,h,speed);
    } catch (_) {fallback(a,w,h,speed)}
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
function draw(t,verify){
  const {win,box:[x,y,w,h],bounds:[left,top,bw,bh]}=t;
  if(cfg.hide && h>64){hide();report("expanded");return}
  const a=sheets[cfg.index], orbit=a.orbit && h<=64 && w>=h;
  const height=orbit?align(h*a.height/68):align(cfg.size*(a.height||72)/(a.width?60:72));
  const width=orbit?align(Math.min(bw,w*a.width/244)):align(height*(a.width||96)/(a.height||72));
  const bottom=orbit?align(Math.max(top,y-h*16/68)):align(y+h+cfg.gap);
  if(bw<width || bottom<top || (bottom+height>top+bh && win.clipsToBounds())){
    hide();report("window clips pet "+bw+"x"+bh);return;
  }
  const frame=[align(clamp(x+w/2-width/2+(orbit?0:cfg.offset),left,left+bw-width)),bottom,width,height];
  if(!ui)make();
  if(ui.index!==cfg.index)load(cfg.index);
  if(!same(ui.root.superview(),win)){
    hide();
    win.addSubview_(ui.root);
  }
  const moved=!ui.frame || frame.some((v,i)=>v!==ui.frame[i]);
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
  playback(width,height,verify);
}
function refresh(force=false){
  if(busy || !enabled)return;
  busy=true;
  try{
    const now=Date.now();
    if(!force && now<retryAt)return;
    retryAt=0;
    const verify=force || now-lastPower>=950;
    if(verify){power();lastPower=now}
    if(!screen){hide();rediscover=true;return}
    if(force || now-lastPrefs>=1500){cfg=settings();lastPrefs=now}
    if(rediscover || now-lastScan>=(hosts.length?6000:1500))discover(now);
    let current=target();
    if(!current && hosts.length && now-lastScan>600){discover(now);current=target()}
    if(!current){hide();report("waiting for Island");return}
    draw(current,verify);
  }catch(e){
    retryAt=Date.now()+5000;
    try{release()}catch(_){}
    report("Không thể hiển thị · "+String(e).slice(0,140),true);
    rediscover=true;
  }finally{busy=false}
}
// Do not hook T-Glass's layout/visibility methods. Only structural changes
// need a new tree walk. Normal sampling reads existing hosts, never the player.
function changed(){
  if(!enabled || busy || pending)return;
  pending=true;
  after(.025,()=>{pending=false;rediscover=true;refresh()});
}
for(const [name,sel] of [[HOST,"didMoveToSuperview"],[WINDOW,"didAddSubview:"],[WINDOW,"willRemoveSubview:"]]){
  try{if(cls(name))hook(name,sel,(view,orig)=>{const result=orig();changed();return result})}catch(_){}
}
onPrefs(()=>refresh(true));
onSwitch(on=>{
  enabled=!!on;
  if(!enabled){hosts=[];release();return}
  rediscover=true;refresh(true);
});
every(.25,()=>refresh());
refresh(true);
