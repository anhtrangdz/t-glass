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
