// T-Orbit and T-Lumi share the sprite player with T-Pet. The frame always uses
// the native Island's center, including when it is near a screen edge.
const WINDOW="SBSystemApertureWindow", HOST="SBSystemApertureContainerView";
const TAG=lumi?0x544c554d:0x544f5242, KEY=lumi?"tlumi.frames":"torbit.frames";
const scale=Math.max(1,Number(device.scale)||2);
const align=n=>Math.round(n*scale)/scale;
const same=(a,b)=>a===b || !!(a && b && a.isEqual_(b));
const type=v=>v && String(v.class());
function optional(obj,key){
  try { if(obj && obj.respondsToSelector_(key))return obj.call(key); } catch (_) {}
  return null;
}
let ui=null,hosts=[],extra=null,extraRetry=0,frameJob=null,awakening=null;
let backlight,processInfo,screen=true,low=false,thermalPause=false;
let enabled=true,busy=false,pending=null,rediscover=true,lastScan=-Infinity;
let lastError="",cfg;
function report(message,force=false){
  if(force && lastError!==message){log((lumi?"[T-Lumi] ":"[T-Orbit] ")+message);lastError=message}
}
function settings(){
  const choice=pref("effect");
  const index=sheets.findIndex(sheet=>sheet.name===choice);
  const speed=pref("speed");
  return {index:index<0?defaultEffect:index,speed:speed==="Êm"?.75:speed==="Nhanh"?1.25:1};
}
function draw(t,verify){
  const [,,width,height]=t.box;
  if(height>64 || width<height*1.6){hide();return}
  // Match the 238 x 62 capsule in the 340 x 170 transparent canvas.
  const needsRoom=width*340/238>t.bounds[2] || height*170/62>t.bounds[3];
  const {win,box:[x,y,w,h]}=surface(t,needsRoom);
  const fw=align(w*340/238),fh=align(h*170/62);
  const frame=[align(x+(w-fw)/2),align(y+(h-fh)/2),fw,fh];
  if(!ui){
    make();
    if(lumi){
      // Preserve fine gradients at fractional display scales. Orbit stays pixel sharp.
      const layer=ui.sheet.layer();
      if(layer.respondsToSelector_("setMinificationFilter:"))layer.setMinificationFilter_("linear");
      if(layer.respondsToSelector_("setMagnificationFilter:"))layer.setMagnificationFilter_("linear");
    }
  }
  const still=low || thermalPause;
  if(ui.index!==cfg.index || ui.still!==still)load(cfg.index,still);
  if(!same(ui.root.superview(),win)){
    hide();
    win.addSubview_(ui.root);
    ui.frame=null;
  }
  if(extra && same(win,extra.win) && (!extra.visible || win.isHidden())){
    win.setHidden_(false);extra.visible=true;
  }
  const actual=verify?optional(ui.root,"frame"):null;
  if(!ui.frame || frame.some((v,i)=>v!==ui.frame[i] ||
      (Array.isArray(actual) && Math.abs(actual[i]-v)>.25))){
    ui.root.setFrame_(frame);
    ui.frame=frame;
  }
  playback(fw,fh,verify);
  if(!ui.shown || ui.root.isHidden()){ui.root.setHidden_(false);ui.shown=true}
}
function refresh(verify=true){
  if(!enabled || busy)return;
  busy=true;
  try{
    const now=Date.now(),wasOn=screen;
    if(verify){power();cfg=settings();pending=null}
    if(!screen){hide();return}
    const timeout=hosts.length?12000:2000;
    if(rediscover || !wasOn || now<lastScan || now-lastScan>=timeout)discover(now);
    let current=target();
    if(!current && hosts.length && now-lastScan>300){discover(now);current=target()}
    if(current)draw(current,verify);
    else hide();
    lastError="";
  }catch(error){
    rediscover=true;
    try{release()}catch(_){}
    report(String(error).slice(0,140),true);
  }finally{busy=false}
}
// These callbacks are distinct from those used by T-Glass and T-Pet.
// Batch rapid geometry changes. The animation itself runs on the layer.
function follow(name,selector){
  try{
    if(!cls(name))return;
    hook(name,selector,(view,orig)=>{
      const result=orig();
      if(!enabled || busy || !screen)return result;
      if(name===HOST && !hosts.some(item=>same(item.host,view)))rediscover=true;
      if(!pending){
        const ticket=pending={};
        after(.04,()=>{
          if(pending!==ticket)return;
          pending=null;refresh(false);
        });
      }
      return result;
    });
  }catch(_){ /* The periodic check also follows missed geometry events. */ }
}
if(lumi){
  // Keep callbacks separate even when Orbit is installed but switched off.
  follow("SBSystemApertureViewController","viewDidLayoutSubviews");
  follow(WINDOW,"setBounds:");
  follow(WINDOW,"setFrame:");
  follow(HOST,"didAddSubview:");
}else{
  follow(HOST,"setFrame:");
  follow(HOST,"setCenter:");
  follow(HOST,"setHidden:");
  follow(WINDOW,"layoutSubviews");
}
onPrefs(()=>refresh());
onSwitch(on=>{
  enabled=!!on;pending=null;hosts=[];rediscover=true;
  if(enabled)refresh();
  else release();
});
every(1,()=>refresh());
refresh();
