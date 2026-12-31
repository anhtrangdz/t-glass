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
