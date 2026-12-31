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
