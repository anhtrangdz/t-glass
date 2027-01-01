// The viewport clips one animated container. All tiles are its children,
// so a frame change never needs another decode, timer, or animation track.
function clearTiles(state){
  for(const view of state.tiles){
    view.setImage_(null);
    view.removeFromSuperview();
  }
  state.tiles=[];
  state.index=-1;
  state.tileSize=null;
}
function hide(){
  if(extra && extra.visible){extra.win.setHidden_(true);extra.visible=false}
  if(!ui)return;
  if(ui.motion!==null)stop();
  if(ui.shown){ui.root.setHidden_(true);ui.shown=false;ui.hiddenAt=Date.now()}
  if(ui.index>=0 && Date.now()-ui.hiddenAt>=6000)clearTiles(ui);
}
function release(){
  closeSurface();
  if(!ui)return;
  const old=ui;
  try{hide()}finally{
    ui=null;
    old.root.removeFromSuperview();
    clearTiles(old);
  }
}
function makeView(name){
  const v=cls(name).alloc().initWithFrame_([0,0,1,1]);
  v.setUserInteractionEnabled_(false);
  v.setOpaque_(false);
  v.setBackgroundColor_(cls("UIColor").clearColor());
  if(v.respondsToSelector_("setAccessibilityElementsHidden:"))v.setAccessibilityElementsHidden_(true);
  return v;
}
function make(){
  const root=makeView("UIView"),sheet=makeView("UIView");
  root.setTag_(TAG);
  root.setClipsToBounds_(true);
  root.setHidden_(true);
  whenGone(root,"setHidden:",1);
  root.addSubview_(sheet);
  ui={root,sheet,tiles:[],shown:false,index:-1,frame:null,motion:null,native:false};
}
function load(index,still){
  stop();
  clearTiles(ui);
  const a=sheets[index];
  const parts=still?[{png:a.still}]:a.tiles;
  for(const part of parts){
    const bytes=cls("NSData").alloc().initWithBase64EncodedString_options_(part.png,0);
    const image=bytes && cls("UIImage").imageWithData_(bytes);
    if(!image)throw Error("PNG "+a.name+" "+ui.tiles.length);
    const view=makeView("UIImageView");
    ui.tiles.push(view);
    view.setContentMode_(0);
    view.setImage_(image);
    if(still){
      // The poster follows the container even after a resize in low power mode.
      view.setFrame_(ui.sheet.bounds());
      view.setAutoresizingMask_(2|16);
    }
    ui.sheet.addSubview_(view);
  }
  ui.index=index;ui.still=still;
}
function placeFrame(a,w,h,n){
  ui.sheet.setFrame_([-(n%a.cols)*w,-Math.floor(n/a.cols)*h,w*a.cols,h*a.rows]);
  if(ui.tileSize && ui.tileSize[0]===w && ui.tileSize[1]===h)return;
  for(let i=0;i<a.tiles.length;i++){
    const t=a.tiles[i];
    ui.tiles[i].setFrame_([t.col*w,t.row*h,t.cols*w,t.rows*h]);
  }
  ui.tileSize=[w,h];
}
