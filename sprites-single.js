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
