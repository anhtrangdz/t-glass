// T-Glass for jinsb. Work only inside an existing system aperture window.
// See README.md for references, limitations and device test steps.
const WINDOW = "SBSystemApertureWindow";
const CONTAINER = "SBSystemApertureContainerView";
const CONTENT = "_SBSystemApertureContainerViewContentView";
const CURTAIN = "_SBSystemApertureMagiciansCurtainView";
const backdropTypes = [
  "_SBGainMapView", "_SBSystemApertureGainMapView", CURTAIN,
  "_SBSystemApertureBackgroundView", "_SBSystemApertureContainerBackgroundView"
];
const TAG = 0x54474c53;
const PET_TAG = 0x54504554;
const Color = cls("UIColor");
const black = Color.blackColor(), clear = Color.clearColor();
const nameOf = v => String(v.class());
// JS wrappers for one native view are not guaranteed to be identical.
const same = (a, b) => a === b || !!(a && b && a.isEqual_(b));
const records = [];
let originalParts = [];
const spare = {};
const inactive = [];
let enabled = true, lastReport = "", lastTree = "", busy = false;

function report(text) {
  if (text !== lastReport) log("[T-Glass] " + text);
  lastReport = text;
}

function fits(rect) {
  const [, , w, h] = rect;
  return rect.every(Number.isFinite) && h >= 12 && h <= 320 &&
    w >= 16 && w <= Math.max(device.width, device.height) + 2 && w >= h * 0.8;
}

function undo(record) {
  const v = record.view;
  if (record.kind === "glass") {
    if (record.originalRim) { restoreRim(record); return; }
    releaseDecoration(record);
    restoreNative(record);
  } else if (record.kind === "parent") {
    if (v.alpha() === 0) v.setAlpha_(record.alpha);
  } else if (record.kind === "shadow") {
    if (v.shadowOpacity() === 0) v.setShadowOpacity_(record.opacity);
  } else if (record.kind === "hidden") {
    v.setHidden_(false);
  } else if (record.kind === "opaque") {
    v.setOpaque_(true);
  } else if (record.kind === "layerFill") {
    if (!v.backgroundColor()) v.setBackgroundColor_(record.color.CGColor());
  } else if (same(v.backgroundColor(), clear)) {
    v.setBackgroundColor_(record.color);
  }
}

function sweep(all) {
  for (let i = records.length - 1; i >= 0; i--) {
    const rec = records[i];
    if (all || !rec.live) {
      if (!all && stillLeaving(rec)) continue;
      try {
        if (!all && rec.kind === "glass" && !rec.originalRim) {
          // A retired player can be reused as the next idle Island. Don't
          // put black back on it, even offscreen. Keep a bounded undo cache.
          releaseDecoration(rec);
          rec.media = rec.win = null;
          inactive.push(rec);
          if (inactive.length > 6) inactive.shift();
        } else undo(rec);
      } catch (_) { log("[T-Glass] Could not restore " + rec.kind); }
      records.splice(i, 1);
    }
  }
  if (all) {
    originalParts = [];
    for (const rec of inactive.splice(0)) {
      try { restoreNative(rec); } catch (_) {}
    }
  }
}

function findRecord(view, kind) {
  return records.find(r => r.kind === kind && same(r.view, view));
}

function rememberHidden(view) {
  let rec = findRecord(view, "hidden");
  if (!rec) {
    whenGone(view, "setHidden:", 0);
    rec = { kind: "hidden", view };
    records.push(rec);
  }
  rec.live = true;
  return rec;
}

function hideDecoration(view) {
  const hidden = view.isHidden();
  if (hidden && !findRecord(view, "hidden")) return;
  rememberHidden(view);
  if (!hidden) view.setHidden_(true);
}

function solidBlack(color) {
  if (!color) return false;
  if (same(color, black)) return true;
  return /^UI(?:Extended)?(?:GrayColorSpace 0|SRGBColorSpace 0 0 0) 1$/.test(String(color));
}

// Keep strict black matching for shadows, generic plates and artwork.
function blackBackdrop(color) {
  if (solidBlack(color)) return true;
  if (!color || same(color, clear)) return false;
  const match = /^UI(?:Extended)?(?:GrayColorSpace 0|SRGBColorSpace 0 0 0|DisplayP3ColorSpace 0 0 0) ([\d.]+)$/.exec(String(color));
  return !!match && Number(match[1]) > 0 && Number(match[1]) <= 1;
}

// During a transition UIKit can interpolate in gray, sRGB or P3. Accept
// neutral dark/mid grays only on positively identified background surfaces.
// A colored fill, a highlight and the user's glass tint remain independent.
function islandFill(color) {
  if (blackBackdrop(color)) return true;
  if (!color || same(color,clear)) return false;
  const m = /^UI(?:Extended)?(Gray|SRGB|DisplayP3)ColorSpace\s+([\d.eE+\-\s]+)$/.exec(String(color));
  if (!m) return false;
  const channels = m[2].trim().split(/\s+/).map(Number);
  const alpha = channels.pop();
  if (!(alpha>0 && alpha<=1) || channels.length!==(m[1]==="Gray"?1:3)) return false;
  const high=Math.max(...channels), low=Math.min(...channels);
  return low>=0 && high<=0.6 && high-low<=0.005;
}

function rememberFill(view, color) {
  let rec = findRecord(view, "fill");
  if (!rec) {
    rec = { kind: "fill", view };
    records.push(rec);
  }
  rec.color = color;
  rec.live = true;
}

function clearFill(view, backdrop = false) {
  const color = view.backgroundColor();
  if (same(color, clear)) {
    const rec = findRecord(view, "fill");
    if (rec) rec.live = true;
    return;
  }
  if (!(backdrop ? islandFill(color) : solidBlack(color))) return;
  rememberFill(view, color);
  view.setBackgroundColor_(clear);
}

// During a crossfade the presentation layer can still be black after UIKit
// has cleared the model value. Preserve all position, mask and size animations.
function finishBlackFade(layer) {
  try {
    const direct=layer.animationForKey_("backgroundColor");
    const keys=readUI(layer,"animationKeys");
    if (!direct && !keys?.length) return;
    const shown = layer.presentationLayer();
    const cg = shown && shown.backgroundColor();
    if (!cg || !islandFill(Color.colorWithCGColor_(cg))) return;
    const directPath=direct && readUI(direct,"keyPath");
    if (direct && (!directPath || directPath==="backgroundColor") && !readUI(direct,"animations"))
      layer.removeAnimationForKey_("backgroundColor");
    // Some transitions use a generated key. Never remove an entire group,
    // or infer what it animates from the key's name.
    if (Array.isArray(keys)) for (const key of keys.slice(0,16)) {
      if (key==="backgroundColor") continue;
      const anim=layer.animationForKey_(key);
      if (readUI(anim,"keyPath")==="backgroundColor")
        layer.removeAnimationForKey_(key);
    }
  } catch (_) { /* optional presentation-layer access */ }
}

function clearBackdrop(view) {
  let direct = findRecord(view, "glass");
  if (!direct && inactive.length) {
    const index = inactive.findIndex(r=>same(r.view,view));
    if (index >= 0) {
      direct = inactive.splice(index,1)[0];
      direct.win = islandWindow(view);
      direct.media = {};
      direct.type = mode;
      records.push(direct);
    }
  }
  if (direct) {
    // A zero-sized frame during a morph is still the original container.
    direct.live = true;
    updateNative(direct);
    // A visibility flag belongs to this UIView, not to any of its children.
    try { clearOpaque(view); } catch (_) {}
    return;
  }
  clearFill(view, true);
  // The backing layer can be repainted independently of the UIView.
  try {
    const color = view.backgroundColor();
    if (!color || same(color, clear)) {
      clearOpaque(view);
      const layer = view.layer();
      if (clearBlackLayer(layer, true, view)) finishBlackFade(layer);
    }
  } catch (_) { /* some bridges expose only the UIView color */ }
}

// A shadow path is independent of the fill and can leave a moving dark
// outline. Limit this to black shadows on the Island container itself.
function clearHostShadow(host) {
  try {
    const layer = host.layer();
    if (!layer.respondsToSelector_("shadowOpacity")) return;
    let rec = findRecord(layer, "shadow");
    const opacity = layer.shadowOpacity();
    if (opacity === 0 && !rec && !layer.animationForKey_("shadowOpacity")) return;
    const color = layer.shadowColor();
    if (!color || !blackBackdrop(Color.colorWithCGColor_(color))) return;
    if (opacity > 0 && opacity <= 1) {
      if (!rec) {
        rec = { kind: "shadow", view: layer, owner: host };
        records.push(rec);
      }
      rec.opacity = opacity;
      layer.setShadowOpacity_(0);
    }
    if (rec) rec.live = true;
    if (layer.animationForKey_("shadowOpacity")) layer.removeAnimationForKey_("shadowOpacity");
  } catch (_) { /* shadow controls are optional */ }
}

// The native container owns its paint for its entire lifetime. Snapshot it
// just once, even when UIKit changes the radius, mask, material or border.
function nativeIsland(host) {
  const layer = host.layer();
  const fill = findRecord(host, "fill");
  const backing = findRecord(layer, "layerFill");
  if (fill) records.splice(records.indexOf(fill), 1);
  if (backing) records.splice(records.indexOf(backing), 1);
  return { kind:"glass", view:host, original:fill ? fill.color : host.backgroundColor(),
    backing:backing?.color, backingLayer:layer, overlay:null, applied:clear, direct:true };
}

function restoreNative(rec) {
  const layer = rec.view.layer();
  if (same(rec.view.backgroundColor(), rec.applied)) rec.view.setBackgroundColor_(rec.original);
  if (rec.backing && same(layer,rec.backingLayer)) {
    const cg = layer.backgroundColor();
    if (!cg || same(Color.colorWithCGColor_(cg), rec.applied)) layer.setBackgroundColor_(rec.backing.CGColor());
  }
}

// Never use the rectangular area of an unmasked container as a tinted
// background. Keep it clear until UIKit supplies its real shape again.
function nativeLevel(rec, layer) {
  const lite = mode === "Glass Lite" || (mode === "Liquid Glass" && rec.noGlass);
  if (!lite || !tint || (edge.minimal && activity === false)) return 0;
  if (layer.cornerRadius() > 0 || readUI(layer,"mask") || readUI(rec.view,"maskView")) return tint;
  return 0;
}

function nativePaint(rec, layer) {
  const level = nativeLevel(rec, layer);
  if (rec.tint !== level) {
    rec.tint = level;
    rec.applied = level ? Color.colorWithWhite_alpha_(0, level / 100) : clear;
  }
  return rec.applied;
}

function updateNative(rec) {
  const view = rec.view;
  const current = view.backgroundColor();
  const own = same(current, rec.applied);
  if (!own && current && !same(current, clear)) {
    if (!islandFill(current)) return;
    rec.original = current;
  }
  const layer = view.layer();
  nativePaint(rec, layer);
  if (!same(current, rec.applied)) {
    const prior = busy;
    busy = true;
    try { view.setBackgroundColor_(rec.applied); }
    finally { busy = prior; }
  }
  // Some transitions write to CALayer without changing UIView's cached color.
  // Do not let an opaque backing win while the selected tint stays unchanged.
  try {
    const cg = layer.backgroundColor();
    if (!same(rec.backingLayer,layer)) {
      rec.backing = null;
      rec.backingLayer = layer;
    }
    if (cg && !same(view,layer)) {
      const shown = Color.colorWithCGColor_(cg);
      if (!same(shown, rec.applied) && islandFill(shown)) {
        if (!rec.backing) rec.backing = shown;
        layer.setBackgroundColor_(rec.applied.CGColor());
      }
    }
  } catch (_) { /* use the UIView tint if the color is not bridged */ }
  finishBlackFade(layer);
}

// Optional decorations only. Neither the rim nor any fallback UIView is
// allowed to provide the Island's fill. UIKit owns its geometry and motion.
function newSurface(material) {
  let overlay = null;
  if (material) {
    try {
      const glass = cls("UIGlassEffect");
      const effect = glass && glass.effectWithStyle_(1); // UIGlassEffectStyleClear
      if (effect) overlay = cls("UIVisualEffectView").alloc().initWithEffect_(effect);
    } catch (_) {}
    if (!overlay) return null;
  }
  if (!overlay) {
    overlay = cls("UIView").alloc().initWithFrame_([0, 0, 0, 0]);
    overlay.setBackgroundColor_(clear);
  }
  overlay.setTag_(TAG);
  overlay.setUserInteractionEnabled_(false);
  overlay.setOpaque_(false);
  if (overlay.respondsToSelector_("setAccessibilityElementsHidden:")) {
    overlay.setAccessibilityElementsHidden_(true);
  }
  overlay.setAutoresizingMask_(18);
  overlay.setClipsToBounds_(true);
  whenGone(overlay, "setHidden:", 1);
  return overlay;
}

function releaseDecoration(rec) {
  if (!rec.overlay) return;
  removeEdge(rec);
  const view = rec.overlay;
  view.layer().setBorderWidth_(0);
  view.removeFromSuperview();
  if (view.isHidden()) view.setHidden_(false);
  if (!spare[rec.decoration]) spare[rec.decoration] = view;
  rec.overlay = rec.decoration = rec.geometry = rec.materialTint = null;
}

function decorate(rec, mode) {
  let key = mode === "Liquid Glass" && !rec.noGlass ? "material" :
    edge.style === "Tắt" ? null : "rim";
  if (rec.overlay && rec.decoration !== key) releaseDecoration(rec);
  if (key && !rec.overlay) {
    rec.overlay = spare[key] || newSurface(key === "material");
    delete spare[key];
    if (!rec.overlay) {
      rec.noGlass = true;
      return decorate(rec,mode);
    }
    rec.decoration = key;
  }
  rec.type = mode === "Liquid Glass" && rec.noGlass ? "Glass Lite" : mode;
}

// The host can be rounded by a separate mask while its cornerConfiguration
// describes a square. Give only our surface a size-aware capsule and a
// positive CALayer radius, including on bridges without UIKit configurations.
function matchCorners(rec, radius, limit, changed) {
  const glass = rec.overlay, layer = glass.layer();
  const reset = Math.abs(layer.cornerRadius() - radius) > 0.25;
  if (!changed && !reset && readUI(glass, "clipsToBounds") !== false) return;
  glass.setClipsToBounds_(true);
  try {
    const curve = readUI(rec.view.layer(), "cornerCurve");
    if (curve && layer.respondsToSelector_("setCornerCurve:")) layer.setCornerCurve_(curve);
    if (glass.respondsToSelector_("setCornerConfiguration:")) {
      const configs = cls("UICornerConfiguration");
      if (configs && configs.respondsToSelector_("capsuleConfigurationWithMaximumRadius:")) {
        const config = configs.capsuleConfigurationWithMaximumRadius_(limit);
        if (config) glass.setCornerConfiguration_(config);
      }
    }
  } catch (_) { /* use the explicit radius below */ }
  layer.setCornerRadius_(radius);
}

function fitSurface(rec, box) {
  rec.box = box;
  if (!rec.overlay) return;
  const glass = rec.overlay, host = rec.view;
  const cap = Math.min(box[2], box[3]) / 2;
  const corner = host.layer().cornerRadius();
  // Compact Island is a pill. When expanded, follow the system's radius.
  const limit = box[3] <= 64 || !(corner > 0) ? 40 : corner;
  const radius = Math.min(cap, limit);
  const key = box.join(",") + ":" + radius;
  const changed = rec.geometry !== key;
  const frame = rec.geometry && readUI(glass, "frame");
  if (Array.isArray(frame) ? frame.some((n, i) => Math.abs(n - box[i]) > 0.25) : changed)
    glass.setFrame_(box);
  matchCorners(rec, radius, limit, changed);
  rec.geometry = key;
}

function applyTint(rec, tint) {
  if (rec.originalRim) return;
  updateNative(rec);
  if (rec.decoration !== "material" || rec.materialTint === tint) return;
  const surface = rec.overlay.contentView();
  surface.setBackgroundColor_(tint ? Color.colorWithWhite_alpha_(0, tint / 100) : clear);
  readUI(surface, "setNeedsDisplay");
  rec.materialTint = tint;
}

function addGlass(host, box, mode, tint, win, media) {
  let rec = findRecord(host, "glass");
  if (!rec) {
    rec = mode==="Original" ? {kind:"glass",view:host,originalRim:true,type:mode} : nativeIsland(host);
    records.push(rec);
  }
  if (rec.mode !== mode) rec.noGlass = false;
  rec.mode = mode;
  rec.live = true;
  rec.win = win;
  rec.media = media;
  if (rec.originalRim) { rec.box=box; return; }
  decorate(rec,mode);
  const glass = rec.overlay;
  if (glass && !same(glass.superview(), host)) {
    rec.geometry = null;
    removeEdge(rec);
    host.insertSubview_atIndex_(glass, 0);
  }
  fitSurface(rec, box);
  applyTint(rec, tint);
}

// Mineland 2.1 uses the controller's background parent directly. Some builds
// expose only the field. Check the exact UIKit declaration once per session
// before asking KVC for this single key. Never cache or log the description.
let parentField;
function controllerBackdrop(vc) {
  for (const key of ["containerBackgroundParent", "_containerBackgroundParent",
      "getContainerBackgroundParent", "containerBackgroundView"]) {
    const bg = readUI(vc,key);
    if (bg) return bg;
  }
  if (nameOf(vc)!=="SBSystemApertureViewController" || parentField===false) return null;
  try {
    if (parentField===undefined) {
      parentField=false;
      const type=cls("SBSystemApertureViewController");
      if (!type.accessInstanceVariablesDirectly() || !vc.respondsToSelector_("valueForKey:")) return null;
      const fields=readUI(vc,"_ivarDescription");
      parentField=typeof fields==="string" &&
        /^\s*_containerBackgroundParent\s+\((?:UIView|SBFTouchPassThroughView|_?SBSystemAperture\w*View)\s*\*\)\s*:/m.test(fields);
    }
    if (parentField) return vc.valueForKey_("containerBackgroundParent");
  } catch (_) { parentField=false; }
  return null;
}

function backgroundParents(win, sender) {
  const list = [], root = win.rootViewController();
  const queue = sender && !same(sender, root) ? [sender] : [];
  if (root) queue.push(root);
  for (let i = 0; i < queue.length && i < 10; i++) {
    const vc = queue[i];
    if (/SystemApertureViewController$/.test(nameOf(vc))) {
      const bg = controllerBackdrop(vc);
      if (bg && bg.isDescendantOfView_(win) && !list.some(v=>same(v,bg))) list.push(bg);
    }
    if (vc !== sender || same(vc, root)) queue.push(...(readUI(vc,"childViewControllers") || []));
  }
  return list;
}

const namedDecor = /^_?SB(?:SystemAperture)?GainMapView$|^_?SBSystemAperture(?:Container)?BackgroundView$|^_SBSystemApertureMagiciansCurtainView$/;
const skipTree = /(?:Label|Text|Button|Control$|ImageView|HostingView|ActivityView|IndicatorView|Privacy|Camera|Microphone|Glyph|RemoteView|Snapshot|IconView)/;
const waveName = /(?:Waveform|Equalizer|AudioVisualizer)View$/i;
const protectedContent = /Label|Text|Button|Control$|ImageView|Artwork|Privacy|Camera|Microphone|Glyph|Snapshot|IconView|Slider|Transport/i;
const materialPart = /^(?:MTMaterialView|MTBackdropView|_UIBackdropView|UIVisualEffectView|_UIVisualEffect(?:Backdrop|Content|Subview|Filter|Tint|Host)View|_UIVisualEffectSubview)$/;

function rememberParent(view,alpha) {
  let record = findRecord(view,"parent");
  if (!record) {
    record = {view,kind:"parent",alpha};
    records.push(record);
  }
  record.live = true;
  return record;
}

// A dedicated system background can stay alive and change its own children
// during a handoff. Muting this group also covers new material sublayers.
// Never change alpha on the actual container or its player.
function muteParent(view) {
  try {
    if (!view.respondsToSelector_("alpha") || !view.respondsToSelector_("setAlpha:")) {
      hideDecoration(view);
      return;
    }
    const current = view.alpha();
    if (!Number.isFinite(current) || current < 0 || current > 1) return;
    // The model can already read zero while the compositor is still fading
    // from black. Track even a parent which was transparent on arrival.
    const rec = rememberParent(view,current);
    if (current > 0) {
      rec.alpha = current;
      view.setAlpha_(0);
    }
    // Prevent UIKit from interpolating the old black group's alpha back to 0.
  } catch (_) { hideDecoration(view); return; }
  finishParentFade(view);
}

function finishParentFade(view) {
  try {
    const layer = view.layer();
    const direct = layer.animationForKey_("opacity");
    if (direct && !readUI(direct,"animations") &&
        (!readUI(direct,"keyPath") || readUI(direct,"keyPath")==="opacity"))
      layer.removeAnimationForKey_("opacity");
    const keys = readUI(layer,"animationKeys");
    if (Array.isArray(keys)) for (const key of keys.slice(0,16)) {
      if (key === "opacity") continue;
      const anim = layer.animationForKey_(key);
      if (readUI(anim,"keyPath")==="opacity" && !readUI(anim,"animations"))
        layer.removeAnimationForKey_(key);
    }
  } catch (_) { /* an unavailable animation getter is not a reason to hide a view */ }
}

// Only clear the backing of a recognized waveform. Individual equalizer bars
// and artwork layers can legitimately be black and must never be recolored.
function waveBackings(wave, targets) {
  targets.push(wave);
  for (const key of ["barsContainerView", "barsView"]) {
    try {
      if (!wave.respondsToSelector_(key)) continue;
      const bars = wave.call(key);
      if (bars && bars.isDescendantOfView_(wave) &&
          !targets.some(v => same(v, bars))) targets.push(bars);
    } catch (_) { /* optional MediaControls accessor */ }
  }
  let child = wave;
  for (let i = 0; i < 2; i++) {
    const wrapper = child.superview();
    if (!wrapper || nameOf(wrapper) !== "UIView") break;
    const [, , w, h] = wrapper.bounds();
    const [, , cw, ch] = child.bounds();
    if (cw < 6 || ch < 6 || Math.abs(w - cw) > 6 || Math.abs(h - ch) > 6) break;
    const children = wrapper.subviews() || [];
    if (children.length > 2 || !same(children[children.length - 1], child)) break;
    if (children.length === 2) {
      const plate = children[0];
      if (nameOf(plate) !== "UIView" || plate.isUserInteractionEnabled() ||
          (plate.subviews() || []).length || Math.abs(plate.bounds()[2] - w) > 2 ||
          Math.abs(plate.bounds()[3] - h) > 2) break;
      targets.push(plate);
    }
    targets.push(wrapper);
    child = wrapper;
  }
}

function clearOpaque(view) {
  // A transparent fill can still be composited onto an opaque backing.
  let rec = findRecord(view, "opaque");
  if (view.isOpaque()) {
    if (!rec) {
      whenGone(view, "setOpaque:", 1);
      rec = { kind: "opaque", view };
      records.push(rec);
    }
    view.setOpaque_(false);
  }
  if (rec) rec.live = true;
}

function clearWave(view) {
  clearFill(view);
  clearOpaque(view);
}

// Keep the old color via UIColor, never a borrowed CGColor across refreshes.
function clearBlackLayer(layer, backdrop = false, owner = null) {
  if (!layer) return;
  const rec = findRecord(layer, "layerFill");
  const cg = layer.backgroundColor();
  if (!cg) { if (rec) rec.live = true; return true; }
  const color = Color.colorWithCGColor_(cg);
  if (!(backdrop ? islandFill(color) : solidBlack(color))) return same(color, clear);
  if (rec) { rec.live = true; rec.color = color; }
  else records.push({ kind: "layerFill", view: layer, color, owner, live: true });
  layer.setBackgroundColor_(null);
  return true;
}

function deepBacking(wave, lines) {
  const [, , w, h] = wave.bounds();
  if (Math.min(w, h) < 6) return;
  // contentLayer can be masked by the real bars. Do not hide this layer,
  // the artwork, or a layer used as a bar mask.
  for (const key of ["contentLayer", "artworkDimLayer"]) {
    const layer = readUI(wave, key);
    if (!layer) continue;
    const [, , lw, lh] = layer.bounds();
    if (diagnostic) lines.push(key + " " + Math.round(lw) + "x" + Math.round(lh));
    if (Math.abs(lw - w) > 4 || Math.abs(lh - h) > 4 || layer.mask()) continue;
    if (key === "artworkDimLayer" && !(layer.sublayers() || []).length &&
        layer.superlayer() && !same(layer, wave.layer())) {
      hideDecoration(layer);
    } else clearBlackLayer(layer);
  }
}

// A flashlight can supply its own backing inside the player. A black tile
// alone is not evidence of a flashlight. Never change the activity's alpha.
const torchName = /flashlight|(?:^|[._])(?:SB|UI)?Torch(?:UI|Activity|View|Module|Presentation)/i;
const torchProtect = /Beam|RayView|LightCone|Image|Lens|Glyph|Icon|Button|Control(?!ler)|Slider|Knob|Handle|Track|Level|Intensity|Label|Text|Indicator|Camera|Privacy|Microphone|Snapshot|RemoteView|Artwork|Waveform/i;
function torchRoot(v,name) {
  if (torchProtect.test(name)) return false;
  if (torchName.test(name)) return true;
  if (!/(?:Hosting|Activity|Platter)View|^UIView$/.test(name)) return false;
  const controller=readUI(v,"nextResponder");
  if (!controller) return false;
  const type=nameOf(controller);
  return /Controller/.test(type) && torchName.test(type) && same(readUI(controller,"viewIfLoaded"),v);
}
function matchingPlate(view,parent,material=false) {
  if (view.isUserInteractionEnabled() || (!material && (view.subviews() || []).length)) return false;
  const frame=view.convertRect_toView_(view.bounds(),parent);
  const box=parent.bounds();
  return fits(box) && frame.every((n,i)=>Math.abs(n-box[i])<=1.5);
}
function torchBackings(root,targets) {
  if (!fits(root.bounds())) return;
  const add=(view,plate=false,material=false)=>{
    if (!targets.some(t=>same(t.view,view))) targets.push({view,root,plate,material});
  };
  add(root);
  const children=root.subviews() || [];
  for (let i=0;i<children.length && i<12;i++) {
    const v=children[i], name=nameOf(v);
    if (torchProtect.test(name) || v.tag()===TAG) continue;
    if (i===0 && children.length>1 && materialPart.test(name) &&
        matchingPlate(v,root,true) && stillBackground(v)) add(v,true,true);
    else if (i===0 && name==="UIView" && children.length>1 && matchingPlate(v,root)) add(v,true);
    else if (/(?:Background|Backdrop)View$/.test(name) &&
        (torchName.test(name) || materialPart.test(name)) && fits(v.bounds())) add(v);
  }
}
function repairTorch(target) {
  const {root,view,plate,material}=target;
  if (!islandWindow(root) || !torchRoot(root,nameOf(root))) return;
  if (!same(root,view) && !same(view.superview(),root)) return;
  if (plate && (!matchingPlate(view,root,material) || !same(root.subviews()[0],view))) return;
  if (material) {
    if (stillBackground(view)) muteParent(view);
  } else clearBackdrop(view);
}
function torchAttached(parent,child) {
  if (!fixTorch || !child || !islandWindow(parent) || !torchRoot(child,nameOf(child))) return;
  busy=true;
  try {
    const targets=[];
    torchBackings(child,targets);
    for (const t of targets) {
      repairTorch(t);
      if (cachedTorches.length<24 && !cachedTorches.some(old=>same(old.view,t.view))) cachedTorches.push(t);
    }
  } finally { busy=false; }
  layoutChanged(parent);
}
// A compact idle pill can stay in the middle or along the top of a wider
// player. Compare frames in one coordinate space, including across windows.
function insidePlayer(frame, players) {
  const [x,y,w,h]=frame;
  if (!(h>=16 && h<=52 && w>=Math.max(56,1.8*h) && w<=164)) return false;
  return players.some(({frame:[px,py,pw,ph]})=>
    pw>=w+8 && ph>=h-2 && Math.abs(x+w/2-px-pw/2)<=3 &&
    (Math.abs(y+h/2-py-ph/2)<=3 || (ph>64 && y>=py-2 && y<=py+16)));
}

function frameInWindow(view,box,win,reference) {
  const frame=view.convertRect_toView_(box,win);
  if (same(win,reference)) return frame;
  if (win.respondsToSelector_("convertRect:toWindow:"))
    return win.convertRect_toWindow_(frame,reference);
  return view.convertRect_toView_(box,reference);
}

function clearIdleFill(view) {
  clearFill(view,true);
  if (findRecord(view,"fill")?.live) clearOpaque(view);
}

// Only touch an idle backing while it is contained by a visible player.
// Keep the actual host, its content, touches and iOS animations attached.
function syncOriginal() {
  const players=[];
  let reference=null;
  for (const r of records) {
    if (r.kind!=="glass") r.live=false;
    if (!r.originalRim) continue;
    r.covered=true;
    if (!r.live || r.win.isHidden() || r.view.isHidden() || !same(r.view.window(),r.win)) continue;
    if (readUI(r.win,"alpha")===0 || readUI(r.view,"alpha")===0) continue;
    const box=r.view.bounds();
    if (!fits(box)) continue;
    r.box=box;
    if (!reference) reference=r.win;
    const frame=frameInWindow(r.view,box,r.win,reference);
    if (!fits(frame)) continue;
    r.covered=false;
    players.push({r,frame});
  }
  if (players.length>1) for (const {r,frame} of players) {
    if (!insidePlayer(frame,players)) continue;
    r.covered=true;
    clearIdleFill(r.view);
  }
  if (players.length) for (const {view,win,plain,content} of originalParts) {
    if (win.isHidden() || !same(view.window(),win)) continue;
    const frame=frameInWindow(view,view.bounds(),win,reference);
    if (!insidePlayer(frame,players)) continue;
    if (content) {
      clearIdleFill(view);
      continue;
    }
    if (plain && (view.isUserInteractionEnabled() || !blackBackdrop(view.backgroundColor()))) continue;
    if (!(view.subviews() || []).length) hideDecoration(view);
  }
  // Release immediately on collapse or reuse, even during a queued handoff.
  for (let i=records.length-1;i>=0;i--) {
    const r=records[i];
    if (r.live || r.kind==="glass") continue;
    undo(r);
    records.splice(i,1);
  }
}

function inspect(win, diagnostic, fixWave, backgroundOnly = false, sender = null) {
  const original = mode==="Original";
  const parents = original ? [] : backgroundParents(win, sender);
  if (original) fixWave=false;
  const hosts = [], fills = [], decorations = [], groups = [], lines = [], waves = [];
  const plates = [], waveRoots = [], torches = [], parts = [];
  const wantsMedia = !backgroundOnly && edge.style !== "Tắt" && edge.color === "Music Tint";
  const sharedMedia = {};
  let context = sharedMedia;
  let budget = 80, mediaBudget = 40;
  let depthLimited = false;
  function trace(depth, name, view) {
    if (!diagnostic) return;
    const rect = view.bounds();
    lines.push(depth + ":" + name + " " + Math.round(rect[2]) + "x" + Math.round(rect[3]));
  }
  function observe(v, name) {
    if (!original && fixTorch && torchRoot(v,name)) {
      try { torchBackings(v,torches); } catch (_) { /* optional activity layout */ }
      return true;
    }
    if (name === "MRUArtworkView") context.art = v;
    if (!waveName.test(name)) return false;
    if (!context.wave || name === "MRUWaveformView") context.wave = v;
    if (fixWave) {
      waveRoots.push(v);
      waveBackings(v, waves);
    }
    return true;
  }
  function media(root, depth) {
    if (original && !wantsMedia) return;
    if (depth > 8 || mediaBudget <= 0 || (!fixWave && (backgroundOnly || !fixTorch) && !diagnostic && !wantsMedia)) return;
    for (const v of root.subviews() || []) {
      if (--mediaBudget < 0) return;
      const name = nameOf(v);
      trace(depth, name, v);
      if (observe(v, name)) {
        // MediaControls.WaveformView can wrap MRUWaveformView. Stop at
        // the native renderer, before entering its individual bar views.
        if (waveName.test(name) && !/^MRU/.test(name)) media(v, depth + 1);
      } else if (!protectedContent.test(name)) media(v, depth + 1);
    }
  }
  function visit(view, depth, inside, background, legacy) {
    if (depth > 10) { depthLimited = true; return false; }
    if (budget-- <= 0) return false;
    const name = nameOf(view);
    if (name==="UIView" && view.tag()===PET_TAG) return false;
    if ((name === "UIVisualEffectView" || name === "UIView") && view.tag() === TAG) {
      // A prior jinsb session may have left a hidden effect behind.
      if ((original || view.isHidden()) && !records.some(r => same(r.overlay, view))) view.removeFromSuperview();
      return true;
    }
    trace(depth, name, view);
    if (observe(view, name)) {
      if (waveName.test(name) && !/^MRU/.test(name)) media(view, 0);
      return false;
    }
    if (/(?:Hosting|Activity)View/.test(name)) media(view, 0);
    if (skipTree.test(name)) return false;
    const host = name === CONTAINER;
    const content = name === CONTENT;
    const prior = context;
    if (host || content) {
      const box = view.bounds();
      if (host && fits(box)) {
        context = {};
        hosts.push({ view, box, win, media: context });
      }
      if (!original) fills.push(view);
      if (content) {
        if (original && (islandFill(view.backgroundColor()) || findRecord(view,"fill")))
          parts.push({view,win,content:true});
        media(view, 0);
        return false;
      }
    }
    if (original) {
      const children=view.subviews() || [];
      const plain=name==="UIView";
      if (!children.length && ((name!==CURTAIN && namedDecor.test(name)) ||
          (plain && !view.isUserInteractionEnabled() && blackBackdrop(view.backgroundColor()))))
        parts.push({view,win,plain});
      for (const child of children) {
        if (budget<=0) break;
        visit(child,depth+1,false,false,false);
      }
      context=prior;
      return false;
    }
    const known = namedDecor.test(name);
    const parent = parents.some(p => same(p, view)) ||
      !!findRecord(view, "parent")?.controllerParent;
    const isBackground = background || parent || known;
    const subs = view.subviews() || [];
    const group = name === "SBFTouchPassThroughView" && subs.length === 4 &&
      nameOf(subs[0]) === "MTMaterialView" && nameOf(subs[2]) === "UIView" &&
      !subs[2].isUserInteractionEnabled() && fits(subs[2].bounds());
    // Some builds expose no getter for the backdrop parent. A group that
    // contains a gain map plus material and no content is also identifiable.
    const structural = (name === "SBFTouchPassThroughView" || name === "UIView") &&
      subs.length >= 2 && subs.length <= 6 && subs.some(v => namedDecor.test(nameOf(v))) &&
      subs.some(v => materialPart.test(nameOf(v)));
    let pure = !host && !content && (known || parent || name === "UIView" ||
      name === "SBFTouchPassThroughView" || materialPart.test(name));
    let materialOnly = false;
    for (let i = 0; i < subs.length && budget > 0; i++) {
      const ok = visit(subs[i], depth + 1, host || (inside && name === "UIView"),
        isBackground || legacy, group && i === 2);
      if (group && i === 0) materialOnly = ok;
      if (group && i === 2 && ok && materialOnly) groups.push(subs[0]);
      pure = pure && ok;
    }
    context = prior;
    if (budget <= 0 || !pure) return false;
    if (parent || structural || (known && subs.length)) {
      groups.push(view);
      return true;
    }
    // No positional match alone may hide a system view. Retain all content,
    // buttons, privacy indicators and unknown subtrees.
    const plain = name === "UIView" && !subs.length;
    const blackLeaf = plain && fits(view.bounds()) &&
      blackBackdrop(view.backgroundColor());
    // An unlabelled gray plate is only eligible directly behind the Island,
    // matching its entire footprint. Do not hide arbitrary gray UIViews.
    if (plain && !blackLeaf && !view.isUserInteractionEnabled() &&
        fits(view.bounds()) && islandFill(view.backgroundColor())) {
      const parentView=view.superview();
      if (inside && parentView && nameOf(parentView)===CONTAINER &&
          same(parentView.subviews().find(v=>v.tag()!==TAG),view) &&
          matchingPlate(view,parentView)) decorations.push(view);
      else if (!inside && !isBackground) plates.push({view,first:hosts.length,gray:true});
    }
    if (known || (blackLeaf && (inside || isBackground)) ||
        (legacy && plain && fits(view.bounds()) && !view.isUserInteractionEnabled())) {
      decorations.push(view);
    } else if (blackLeaf && !inside) {
      // Some versions put the opaque plate in a separate branch behind the
      // container. Only compare it to containers visited later in paint order.
      plates.push({ view, first: hosts.length });
    }
    return true;
  }
  visit(win, 0, false, false, false);
  // A compact player can keep its waveform beside the container. Do not
  // share a media source between unrelated activities in a split Island.
  if (hosts.length === 1) hosts[0].media = { ...sharedMedia, ...hosts[0].media };
  if (plates.length) {
    const inWindow = v => v.convertRect_toView_(v.bounds(), win);
    const boxes = hosts.map(h => inWindow(h.view));
    for (const { view, first, gray } of plates) {
      // A previously matched plate can outlive its host for a few frames.
      // Keep it covered only while it is still the same centered decoration.
      if (!gray && !boxes.length && !view.isUserInteractionEnabled()) {
        const rec = findRecord(view, "hidden");
        if (rec && same(rec.plateWindow, win)) {
          const [x, y, w, h] = inWindow(view);
          if (Math.abs(x + w / 2 - rec.cx) <= 3 && Math.abs(y + h / 2 - rec.cy) <= 3)
            decorations.push(view);
        }
      }
      if (first >= boxes.length) continue;
      const frame = inWindow(view);
      if (gray) {
        if (boxes.some((box,i)=>i>=first && box.every((n,k)=>Math.abs(n-frame[k])<=1.5))) decorations.push(view);
        continue;
      }
      if (fits(frame) && boxes.some((box, i) => {
        if (i < first) return false;
        if (box.every((n, k) => Math.abs(n - frame[k]) <= 2)) return true;
        // Compact center plate can persist under a wider music presentation.
        const [x, y, w, h] = frame;
        return h >= 16 && h <= 52 && w >= h * 1.8 && w < box[2] && h <= box[3] + 2 &&
          Math.abs(x + w / 2 - box[0] - box[2] / 2) <= 3 &&
          Math.abs(y + h / 2 - box[1] - box[3] / 2) <= 3 && !view.isUserInteractionEnabled();
      })) {
        decorations.push(view);
        if (!view.isUserInteractionEnabled()) {
          const rec = findRecord(view, "hidden") || (!view.isHidden() && rememberHidden(view));
          if (rec) {
            rec.plateWindow = win;
            rec.cx = frame[0] + frame[2] / 2;
            rec.cy = frame[1] + frame[3] / 2;
          }
        }
      }
    }
  }
  const limited = depthLimited || budget<=0;
  if (limited && !original) {
    for (const r of records) {
      if (r.kind!=="glass" || !same(r.win,win) || !same(islandWindow(r.view),win) ||
          hosts.some(h=>same(h.view,r.view))) continue;
      const box=r.view.bounds();
      if (fits(box)) hosts.push({view:r.view,box,win,media:r.media || {}});
    }
  }
  return { hosts, fills, decorations, groups, parents, lines, waves, waveRoots, torches, parts, limited };
}

let fixTorch=true, cachedTorches=[];
let windows = [], mode = "Original", tint = 25, diagnostic = false, fixWave = true, deepWave = true;
let generation = 0, queued = false, dirty = false, source = null;
let rediscover = false, switching = false, arriving = null, cachedFills = [];
let fading = null, queuedAt = 0, layoutTicket = 0, dragAt = 0;
let sleeping=false, lastHeartbeat=null, emptyUntil=0;

function islandEnabled() {
  return enabled && (mode!=="Original" || edge.style!=="Tắt");
}

function active() {
  return !busy && !sleeping && islandEnabled();
}

// A window that vanished from discovery can still be onscreen. Do not put
// black paint back into it while the compositor finishes the app transition.
function stillLeaving(rec) {
  try {
    if (!rec.win && !rec.owner && !rec.view.respondsToSelector_("window")) return false;
    const win = islandWindow(rec.owner || rec.view);
    return !!win && !win.isHidden() && !windows.some(w => same(w, win));
  } catch (_) { return false; }
}

function finishHandoff() {
  const ticket = fading;
  if (!ticket || ticket.scheduled) return;
  ticket.scheduled = true;
  ticket.at=Date.now();
  const delays = [0.10, 0.20, 0.35, 0.50, 0.70];
  function step() {
    if (fading !== ticket || !active()) return;
    if (!queued) {
      try { repairKnown(); } catch (_) { /* the old window may have gone */ }
    }
    if (delays.length) { after(delays.shift(), step); return; }
    fading = null;
    if (!queued) {
      busy = true;
      try { sweep(false); }
      finally { busy = false; }
    }
  }
  after(delays.shift(), step);
}

function applyBackgrounds(result) {
  if (mode==="Original") return;
  for (const t of result.torches) {
    try { repairTorch(t); } catch (_) { /* a detached accessory must not abort the Island */ }
  }
  for (const group of result.groups) {
    muteParent(group);
    const rec = findRecord(group, "parent");
    if (rec && result.parents.some(v => same(v, group))) rec.controllerParent = true;
  }
  for (const host of result.hosts) clearHostShadow(host.view);
  for (const v of result.fills) {
    clearBackdrop(v);
    // The new content view may arrive before full window discovery.
    if (!cachedFills.some(old=>same(old,v))) cachedFills.push(v);
  }
  for (const v of result.decorations) hideDecoration(v);
}

// Prepare the arriving player and its rim in the very same callback as
// background removal. Leave media discovery to the normal settled pass.
function prepareIsland(host, box, win) {
  const prior = findRecord(host, "glass");
  addGlass(host, box, mode, tint, win, prior?.media || {});
}

// The walk is bounded for SE devices. Failure to reach an already attached
// native Island is not a removal event. Revalidate its identity and window
// before allowing the normal sweep to restore or detach its visual state.
function retainAttachedIsland(win, fills, parents) {
  for (const rec of records) {
    if (rec.live) continue;
    const view = rec.owner || rec.view;
    if (!same(readUI(view,"window"),win)) continue;
    const type = nameOf(view);
    if (type===CONTAINER || type===CONTENT) {
      if (rec.kind==="glass" && !same(rec.win,win)) continue;
      rec.live = true;
      if (!fills.some(v=>same(v,view))) fills.push(view);
    } else if (rec.kind==="hidden" && namedDecor.test(type) && !(view.subviews() || []).length) {
      rec.live = true;
    } else if (rec.kind==="parent" && (namedDecor.test(type) || parents.some(p=>same(p,view))) && stillBackground(view)) {
      rec.live = true;
    }
  }
}

function refresh(discover = false, hint = null) {
  if (busy) return;
  busy = true;
  try {
    if (!islandEnabled()) {
      sweep(true);
      cachedTorches = [];
      cachedFills = [];
      windows = [];
      report("Original");
      return;
    }
    if (discover || !windows.length) {
      const found = views(WINDOW) || [];
      // The previous window may remain visible through several missed
      // enumerations. Keep updating its real paint until it leaves the screen.
      windows = found.slice();
      for (const r of records) {
        if (r.kind !== "glass" || !stillLeaving(r)) continue;
        if (same(islandWindow(r.view),r.win)) windows.push(r.win);
      }
    }
    // A newly attached aperture can be ahead of the system window list.
    if (hint && !hint.isHidden() && !windows.some(w => same(w, hint))) windows = windows.concat([hint]);
    const tree = [], hosts = [], fills = [], torches = [], parts = [];
    let waveViews = 0;
    for (const rec of records) rec.live = false;
    for (const win of windows) {
      const result = inspect(win, diagnostic, fixWave);
      hosts.push(...result.hosts);
      parts.push(...result.parts);
      torches.push(...result.torches);
      waveViews += result.waves.length;
      // The system can put the center plate in another aperture window.
      // Original compares plates across all windows once all hosts are known.
      applyBackgrounds(result);
      fills.push(...result.fills);
      if (result.limited && mode!=="Original") {
        retainAttachedIsland(win,fills,result.parents);
        if (diagnostic) tree.push("bounded Island layout");
      }
      for (const v of result.waves) {
        try {
          clearWave(v);
          if (deepWave && !v.backgroundColor()) clearBlackLayer(v.layer());
        }
        catch (_) { if (diagnostic) log("[T-Glass] Waveform backing unavailable"); }
      }
      if (deepWave) for (const root of result.waveRoots) {
        try { deepBacking(root, result.lines); }
        catch (_) { if (diagnostic) log("[T-Glass] Optional dim layer unavailable"); }
      }
      tree.push(...result.lines);
    }
    cachedFills = fills;
    cachedTorches = torches;
    originalParts = parts;
    for (const h of hosts) addGlass(h.view, h.box, mode, tint, h.win, h.media);
    // Keep both windows intact for as long as they are being composited.
    // Original must renew the smaller plate before sweeping, or every
    // discovery briefly restores black and then clears it again.
    if (!switching && mode!=="Original") sweep(false);
    paintEdges();
    if (!switching && mode==="Original") sweep(false);
    const current = records.filter(r => r.live);
    const glass = current.find(r => r.kind === "glass");
    emptyUntil=glass?0:Date.now()+2000;
    const parents = current.filter(r => r.kind === "parent").length;
    const shadows = current.filter(r => r.kind === "shadow").length;
    const count = parents + current.filter(r => r.kind === "hidden" || r.kind === "fill").length;
    const native = current.filter(r => r.kind === "glass" && r.direct).length;
    const rims = current.filter(r => r.decoration === "rim" || r.systemRim).length;
    const materials = current.filter(r => r.decoration === "material").length;
    report((glass ? glass.type : mode) + " | windows=" + windows.length +
      " hosts=" + hosts.length + " backgrounds=" + count + " waveViews=" + waveViews +
      " native=" + native + " rims=" + rims + " materials=" + materials +
      " parents=" + parents + " shadows=" + shadows + " torch=" + torches.length +
      (count || native ? "" : " | no background matched"));
    const layout = tree.join(" / ");
    if (diagnostic && layout !== lastTree) {
      for (let i = 0; i < tree.length; i += 6) log("[T-Glass] " + tree.slice(i, i + 6).join(" / "));
    }
    lastTree = layout;
  } catch (error) {
    // A transient read error must not restore every native black background.
    // Preserve the last good frame and retry discovery on the next tick.
    verifyEdit = true;
    report("Retrying: " + String(error).slice(0, 160));
  } finally { busy = false; }
}

// didMoveToWindow names a real incoming host even when it is beyond the
// window walk's limit and has never been seen on this device before.
function attachKnownHost(view,win) {
  if (mode==="Original" || nameOf(view)!==CONTAINER || findRecord(view,"glass")) return;
  const box=view.bounds();
  if (!fits(box)) return;
  busy=true;
  try { prepareIsland(view,box,win); paintEdges(); }
  finally { busy=false; }
}

function attached() {
  try {
    let found = false;
    for (const r of records) {
      if (!r.live || r.kind !== "glass") continue;
      if (!same(islandWindow(r.view), r.win) || (r.overlay && !same(r.overlay.superview(), r.view))) return false;
      if (!r.win.isHidden() && !r.view.isHidden()) found = true;
    }
    return found;
  } catch (_) { return false; }
}

function preferences() {
  const next = pref("mode");
  const value = Number(pref("tint") ?? 25);
  return {
    mode: ["Liquid Glass", "Glass Lite", "Transparent"].includes(next) ? next : "Original",
    tint: Number.isFinite(value) ? Math.max(0, Math.min(80, value)) : 25,
    wave: pref("wave") !== false, deep: pref("deepWave") !== false, torch:pref("torch")!==false,
    debug: !!pref("diagnostics"), edge: options(next)
  };
}

let savedSettings = "", retryEdit = null, verifyEdit = false;
// Retry only while an edit has no visible destination. Rapid selections
// share the same callbacks, which always read the latest settings.
function waitForSurface() {
  if (!active() || retryEdit || attached()) return;
  const retry = { delays: [0.08, 0.24, 0.60] };
  retryEdit = retry;
  function check() {
    if (retry !== retryEdit || !active()) return;
    if (!attached()) refresh(true, arriving);
    if (attached() || !retry.delays.length) retryEdit = null;
    else after(retry.delays.shift(), check);
  }
  after(retry.delays.shift(), check);
}

function configure(force = false, poll = false) {
  const next = preferences();
  const signature = JSON.stringify(next);
  if (poll && signature === savedSettings) return false;
  const {wave, deep, debug, edge: nextEdge} = next;
  if (debug && !diagnostic) lastReport = lastTree = "";
  const switchNative = (mode==="Original") !== (next.mode==="Original");
  const rebuild = force || !enabled || next.mode !== mode ||
    (mode==="Original" && (edge.style==="Tắt" || nextEdge.style==="Tắt"));
  const choice = rebuild || wave !== fixWave || deep !== deepWave || next.torch !== fixTorch || debug !== diagnostic ||
    edge.style !== nextEdge.style || edge.color !== nextEdge.color || edge.minimal !== nextEdge.minimal;
  const changed = JSON.stringify(edge) !== JSON.stringify(nextEdge);
  savedSettings = signature;
  tint = next.tint;
  // A style/color choice must reach the current Island before onPrefs
  // returns, even if no layout event follows. Only sliders can skip discovery.
  if (!choice && attached()) {
    try {
      for (const r of records) if (r.kind === "glass" && r.live) applyTint(r, tint);
      if (changed) { dragAt = Date.now(); editBorder(nextEdge); }
      else paintEdges();
      verifyEdit = true;
      return true;
    } catch (_) { /* rebuild if an old view disappeared */ }
  }
  const hint = arriving;
  if (rebuild) {
    generation++;
    fallbackTicket=null;
    layoutTicket++;
    retryEdit = null;
    fading = null;
    queued = dirty = rediscover = switching = false;
    source = arriving = null;
  }
  // Restore every old paint/edge before crossing the native-mode boundary.
  // No stale timer can repaint the previous style after this point.
  if (switchNative) {
    busy=true;
    try { sweep(true); cachedFills=[]; cachedTorches=[]; }
    finally { busy=false; }
  }
  drag = null;
  mode = next.mode;
  fixWave = wave;
  fixTorch = next.torch;
  deepWave = deep;
  edge = nextEdge;
  diagnostic = debug;
  borderTimer();
  if (diagnostic) log("[T-Glass] " + (poll ? "sync " : "prefs ") + mode + " / " + edge.style + " / " + edge.color);
  refresh(true, hint);
  verifyEdit = !force && active();
  if (verifyEdit) waitForSurface();
  return true;
}

function islandWindow(view) {
  if (!view) return null;
  const win = view.window();
  return win && nameOf(win) === WINDOW ? win : null;
}

// A plain UIView can be recycled for artwork or controls. Revalidate just
// the identified background branch before suppressing a new opacity write.
function stillBackground(view) {
  let budget=32;
  function pure(parent,depth) {
    if (depth>8) return false;
    for (const v of parent.subviews() || []) {
      if (--budget<0) return false;
      const name=nameOf(v);
      if (name!=="UIView" && name!=="SBFTouchPassThroughView" &&
          !materialPart.test(name) && !namedDecor.test(name)) return false;
      if (!pure(v,depth+1)) return false;
    }
    return true;
  }
  return pure(view,0);
}

// Also cover the background which sits behind the native container. Updating
// only the host misses both the material's opacity and the inner black fill.
// Never search the media tree or recreate the decoration on a resize.
function repairUnderlay(win, except) {
  for (const view of cachedFills) {
    if (same(view,except)) continue;
    const current = islandWindow(view);
    if (current && (!win || same(win,current))) clearBackdrop(view);
  }
  for (const r of records) {
    if (!r.live || r.kind !== "parent") continue;
    const current = islandWindow(r.view);
    if (!current || (win && !same(win,current))) continue;
    if (r.view.alpha() > 0) {
      if (stillBackground(r.view)) muteParent(r.view);
      else { r.live=false; verifyEdit=true; }
    } else finishParentFade(r.view);
  }
}

function repairKnown() {
  if (mode==="Original") return;
  busy = true;
  try {
    repairUnderlay(null,null);
    if (fixTorch) for (const t of cachedTorches) {
      try { repairTorch(t); } catch (_) { verifyEdit=true; }
    }
    for (const r of records) {
      if (r.live && r.kind === "glass" && islandWindow(r.view)) clearHostShadow(r.view);
      if (r.kind !== "hidden" || !r.live || r.view.isHidden()) continue;
      const type = nameOf(r.view);
      if (namedDecor.test(type) && islandWindow(r.view) && !(r.view.subviews() || []).length) {
        r.view.setHidden_(true);
      } else if (type === "UIView" && r.plateWindow && same(islandWindow(r.view), r.plateWindow) &&
          !r.view.isUserInteractionEnabled() && blackBackdrop(r.view.backgroundColor()) &&
          !(r.view.subviews() || []).length) {
        const frame = r.view.convertRect_toView_(r.view.bounds(), r.plateWindow);
        const [x, y, w, h] = frame;
        if (fits(frame) && Math.abs(x + w / 2 - r.cx) <= 3 && Math.abs(y + h / 2 - r.cy) <= 3)
          r.view.setHidden_(true);
      }
    }
  } finally { busy = false; }
}

// App handoffs can swap the idle pill and the player before another layout.
// Keep the current media reference across the handoff so Music Tint does
// not flash its fallback color while the player subtree is being rebuilt.
function handoff(win, reason, sender = null) {
  if (!active()) return;
  const fresh = win && !same(arriving, win) && !windows.some(w => same(w, win));
  if (fresh) arriving = win;
  const content = reason === "player" || reason === "idle";
  if (mode!=="Original" && (content || fresh || reason === "appear" || reason === "visible" ||
      (reason === "container" && !fading))) fading = {};
  if (content || fresh || !win) rediscover = true;
  if (!switching || content || fresh || sender || reason === "container" ||
      reason === "visible" || reason === "plate") {
    busy = true;
    try {
      const targets = arriving && !windows.some(w=>same(w,arriving)) ? windows.concat([arriving]) : windows;
      const incoming = [], parts = [];
      for (const w of targets) {
        const result = inspect(w, false, false, true, sender);
        applyBackgrounds(result);
        incoming.push(...result.hosts);
        parts.push(...result.parts);
      }
      originalParts=parts;
      for (const h of incoming) prepareIsland(h.view, h.box, h.win);
      if (incoming.length || mode==="Original") paintEdges();
      if (diagnostic) log("[T-Glass] handoff " + reason + " windows=" + targets.length);
    } catch (_) { rediscover = true; }
    finally { busy = false; }
  }
  switching = true;
  layoutChanged(null);
}

function layoutChanged(view) {
  if (!active()) return;
  if (view) source = view;
  // A container can attach with empty bounds. Its first usable layout
  // must not wait behind the outgoing window's queued resize.
  if (view && nameOf(view) === CONTAINER) {
    const ring = findRecord(view, "glass");
    if (!ring || (!queued && ring.overlay && !same(ring.overlay.superview(), view))) {
      const win = islandWindow(view);
      if (win && fits(view.bounds())) {
        handoff(win,"container");
        attachKnownHost(view,win);
      }
    } else if (ring.originalRim) {
      // UIKit drives the intermediate sizes. Coalesce geometry reads and
      // border writes instead of doing them on every frame of a gesture.
      if (!queued) paintEdges();
    } else if (islandWindow(view)) {
      // A layer-only repaint does not go through setBackgroundColor:.
      // Repair the host on this layout without walking the player tree.
      busy = true;
      try {
        updateNative(ring);
        if (queued && (switching || fading)) {
          repairUnderlay(ring.win,view);
          clearHostShadow(view);
        }
      }
      finally { busy = false; }
    }
  }
  if (queued) { dirty = true; return; }
  // Check the first and settled geometry. Flexible width/height and UIKit's
  // capsule follow intermediate frames without synchronous per-frame work.
  if (view) {
    const rec = findRecord(view, "glass");
    if (rec && rec.live) {
      busy = true;
      try {
        const box = view.bounds();
        if (fits(box)) fitSurface(rec, box);
      } catch (_) { rediscover = true; }
      finally { busy = false; }
    }
  }
  queued = true;
  queuedAt = Date.now();
  if (!switching) {
    try { repairKnown(); } catch (_) { rediscover = true; }
  }
  const ticket = ++layoutTicket;
  let attempts = 0;
  function needsDiscovery() {
    const requested = rediscover;
    rediscover = false;
    const changed = source;
    source = null;
    if (requested) return true;
    try {
      const win = islandWindow(changed);
      return !!win && !windows.some(w => same(w, win));
    } catch (_) { return true; }
  }
  function settle() {
    if (ticket !== layoutTicket || !queued) return;
    if (dirty && ++attempts < 5) {
      dirty = false;
      after(0.12, settle);
      return;
    }
    queued = dirty = switching = false;
    const hint = arriving;
    arriving = null;
    refresh(needsDiscovery() || !!hint, hint);
    finishHandoff();
  }
  after(0.02, () => {
    if (ticket !== layoutTicket || !queued) return;
    const changed=dirty;
    dirty = false;
    if (needsDiscovery()) {
      refresh(true, arriving);
    }
    else try {
      if (changed && mode==="Original") paintEdges();
      else repairKnown();
    } catch (_) { rediscover = true; }
    after(0.16, settle);
  });
}

function watch(name, selector, didChange, before = null) {
  try {
    return !!cls(name) && hook(name, selector, (view, orig, arg) => {
      if (before && active()) {
        try { before(view,arg); } catch (_) { rediscover=true; }
      }
      const result = orig();
      if (active()) try { didChange(view, arg); }
      catch (_) { layoutChanged(view); }
      return result;
    });
  } catch (_) { return false; }
}

onPrefs(() => configure());
onSwitch(on => { enabled = !!on; configure(true); });
configure(true);
const followsLayout = watch(CONTAINER, "layoutSubviews", layoutChanged);
// A reused window may already be black while hidden. Clear its verified
// backgrounds before presentation; UIKit can then replace them inside orig,
// so the normal post-appearance pass still runs.
function beforeShow(win, sender) {
  if (mode==="Original" || !win || nameOf(win)!==WINDOW) return;
  busy=true;
  try { applyBackgrounds(inspect(win,false,false,true,sender)); }
  finally { busy=false; }
}

// A controller can replace its backdrop without replacing its window or
// changing containsAnyContent. Resolve the current group on both sides of
// the transition. Only visit an explicitly identified decorative branch.
function prepareController(vc) {
  if (!vc || !active() || mode==="Original") return;
  const view = readUI(vc,"viewIfLoaded");
  const win = islandWindow(view);
  if (!win) return;
  busy = true;
  try {
    const group = controllerBackdrop(vc);
    if (group && group.isDescendantOfView_(win)) {
      const type = nameOf(group);
      if ((type==="UIView" || type==="SBFTouchPassThroughView" ||
           namedDecor.test(type) || materialPart.test(type)) && stillBackground(group)) {
        muteParent(group);
        const record = findRecord(group,"parent");
        if (record) record.controllerParent = true;
      }
    }
    if (nameOf(view)===CONTAINER || nameOf(view)===CONTENT) clearBackdrop(view);
    for (const fill of cachedFills) {
      if (same(fill,view)) continue;
      const type = nameOf(fill);
      if ((type===CONTENT || type===CONTAINER) && same(islandWindow(fill),win)) clearBackdrop(fill);
    }
  } finally { busy = false; }
}
watch(WINDOW, "setHidden:", (win, hide) => {
  if (!hide && nameOf(win) === WINDOW) handoff(win, "visible");
  else if (hide && mode==="Original" && nameOf(win)===WINDOW) paintEdges();
}, (win,hide)=>{
  if (!hide && win.isHidden()) beforeShow(win,null);
});
for (const selector of ["viewWillAppear:", "viewDidAppear:"]) {
  watch("SBSystemApertureViewController", selector, controller => {
    handoff(islandWindow(readUI(controller, "viewIfLoaded")), "appear", controller);
  }, selector==="viewWillAppear:" ? vc=>beforeShow(islandWindow(readUI(vc,"viewIfLoaded")),vc) : null);
}
watch("SBSystemApertureViewController","viewWillDisappear:",prepareController,prepareController);

// A first tap on an idle Island can replace its visual host without a
// player-state change. Prepare the actual receiving window on the gesture
// boundary, including a newly attached material that is not in records yet.
function prepareTouch(win) {
  busy = true;
  try {
    const result = inspect(win,false,false,true);
    applyBackgrounds(result);
    let needsEdges = false;
    for (const host of result.hosts) {
      const record = findRecord(host.view,"glass");
      if (!record || (!record.overlay && mode==="Liquid Glass" && !record.noGlass) ||
          (record.overlay && !same(record.overlay.superview(),host.view))) {
        prepareIsland(host.view,host.box,win);
        needsEdges = true;
      } else if (record.overlay) {
        if (record.box.some((n,i)=>n!==host.box[i])) fitSurface(record,host.box);
        if (!!record.overlay.isHidden() !== (edge.minimal && activity===false)) needsEdges=true;
      }
    }
    if (needsEdges) paintEdges();
    if (diagnostic) return "hosts="+result.hosts.length+" groups="+result.groups.length+" reattached="+Number(needsEdges);
  } finally { busy = false; }
}
try {
  if (cls(WINDOW)) hook(WINDOW,"sendEvent:",(win,orig,event)=>{
    let boundary = false, phase, before;
    if (active() && mode!=="Original") try {
      if (nameOf(win)===WINDOW && readUI(event,"type")===0) {
        const touches = readUI(event,"allTouches");
        const touch = Array.isArray(touches) ? touches[0] : readUI(touches,"anyObject");
        phase = readUI(touch,"phase");
        boundary = (phase===0 || phase===3 || phase===4) && same(readUI(touch,"window"),win);
        if (boundary) before=prepareTouch(win);
      }
    } catch (_) { rediscover=true; }
    const result = orig();
    if (boundary && active() && mode!=="Original") try {
      const afterTouch=prepareTouch(win);
      if (diagnostic) log("[T-Glass] touch phase="+phase+" "+mode+" before "+before+" after "+afterTouch);
    } catch (_) { rediscover=true; }
    return result;
  });
} catch (_) { /* other Island callbacks remain available */ }
try {
  const controller = "SBSystemApertureController";
  if (cls(controller)) hook(controller, "systemApertureViewController:containsAnyContent:",
    (self, orig, vc, hasContent) => {
      try { prepareController(vc); } catch (_) { rediscover=true; }
      const result = orig();
      const changed = activity !== !!hasContent;
      activity = !!hasContent;
      if ((changed || !queued) && active()) {
        const reason = changed ? (activity ? "player" : "idle") : "content";
        try { handoff(islandWindow(readUI(vc, "viewIfLoaded")), reason, vc); }
        catch (_) { layoutChanged(null); }
      } else if (active()) {
        // A repeated containsAnyContent value can still accompany a repaint.
        // Resolve the replacement group even if a discovery is already queued.
        try { prepareController(vc); repairKnown(); } catch (_) { rediscover=true; }
      }
      return result;
    });
} catch (_) {}
// Observe only Island-specific types. A newly inserted leaf or an initially
// hidden one may not yet be in records when iOS requests it be shown.
for (const type of backdropTypes) {
  try {
    if (cls(type)) hook(type,"setAlpha:",(view,orig,alpha)=>{
      if (!active() || mode==="Original" || !Number.isFinite(alpha) || alpha<0 || alpha>1)
        return orig();
      if (alpha===0) {
        const previous = findRecord(view,"parent");
        if (previous?.live) previous.alpha=0;
        return orig();
      }
      let suppress = false;
      try {
        if (nameOf(view)===type && islandWindow(view) && stillBackground(view)) {
          rememberParent(view,alpha).alpha=alpha;
          suppress=true;
        }
      } catch (_) { rediscover=true; }
      if (!suppress) return orig();
      busy = true;
      try {
        if (view.alpha()>0) view.setAlpha_(0);
        finishParentFade(view);
      } finally { busy=false; }
    });
  } catch (_) { /* optional class on this build */ }
  // A gain map can be reused without another window or visibility event.
  // Keep the native view attached so its geometry and undo state survive.
  if (/GainMapView$/.test(type)) watch(type,"setFrame:",view=>{
    if (mode==="Original") return;
    if (view.isHidden() || nameOf(view)!==type || !islandWindow(view)) return;
    if (!(view.subviews() || []).length) hideDecoration(view);
  });
  watch(type, "didMoveToWindow", view => {
    if (mode==="Original") return;
    const win = islandWindow(view);
    if (!win) return;
    if (type === nameOf(view) && !(view.subviews() || []).length) hideDecoration(view);
    handoff(win, "plate");
  });
  try {
    if (cls(type)) hook(type, "setHidden:", (view, orig, hide) => {
      let suppress = false;
      if (!hide && active() && mode!=="Original") try {
        if (type === nameOf(view) && islandWindow(view) && !(view.subviews() || []).length) {
          rememberHidden(view);
          suppress = true;
        }
      } catch (_) {}
      if (!suppress) return orig();
      try { if (!view.isHidden()) view.setHidden_(true); } catch (_) {}
    });
  } catch (_) {}
}

for (const type of [CONTAINER, CONTENT]) {
  watch(type,"didAddSubview:",(parent,child)=>{
    if (mode!=="Original") torchAttached(parent,child);
  });
  watch(type, "didMoveToWindow", view => {
    const win = islandWindow(view);
    if (!win) { layoutChanged(null); return; }
    if (mode==="Original") { handoff(win,"container"); return; }
    busy = true;
    try { clearBackdrop(view); }
    finally { busy = false; }
    handoff(win, "container");
    attachKnownHost(view,win);
  });
  try {
    if (cls(type)) hook(type, "setBackgroundColor:", (view, orig, color) => {
      let suppress = false;
      let direct;
      if (active() && mode!=="Original") try {
        if (nameOf(view) === type && islandWindow(view)) {
          const surface = type === CONTAINER && findRecord(view, "glass");
          if (surface && surface.direct) {
            surface.original = color;
            if (!color || same(color, clear) || islandFill(color)) {
              direct = surface;
              suppress = true;
            }
          } else if (islandFill(color)) {
            rememberFill(view, color);
            suppress = true;
          } else {
            // A later explicit clear or tint supersedes the old black fill.
            const rec = findRecord(view, "fill");
            if (rec) rec.color = color;
          }
        }
      } catch (_) {}
      if (!suppress) return orig();
      const replacement = direct ? nativePaint(direct,view.layer()) : clear;
      // These UIKit setters return void. A bridge may ignore arguments to
      // orig() and replay the incoming black before the corrective write.
      // Issue only the desired write, and skip it if the view already matches.
      try {
        busy = true;
        if (!same(view.backgroundColor(), replacement)) view.setBackgroundColor_(replacement);
        finishBlackFade(view.layer());
      } catch (_) {}
      finally { busy = false; }
    });
  } catch (_) {}
}
// A missed preference event or a suspended one-shot callback must not
// leave an edit waiting for the next gesture. Most ticks only need the
// saved preferences and the identified, visible native containers.
let ticks = 0;
every(1, () => {
  if (!enabled || busy) return;
  const now=Date.now();
  const resumed=sleeping || (lastHeartbeat!==null && (now-lastHeartbeat>2500 || now<lastHeartbeat));
  lastHeartbeat=now;
  if (!displayOn()) {
    if (!sleeping) {
      sleeping=true;
      ++layoutTicket;
      queued=dirty=rediscover=switching=false;
      source=arriving=fading=fallbackTicket=retryEdit=drag=null;
      if(islandEnabled())paintEdges();
    }
    return;
  }
  sleeping=false;
  if (configure(false, true) || !islandEnabled()) return;
  if(resumed){
    ++layoutTicket;
    queued=dirty=rediscover=switching=false;
    source=arriving=fading=fallbackTicket=retryEdit=drag=null;
    verifyEdit=false;
    refresh(true);
    return;
  }
  if(fading?.scheduled && now-fading.at>2500){
    fading=null;
    verifyEdit=true;
  }
  if (drag && Date.now() - dragAt >= 500) {
    drag = null;
    paintEdges();
  }
  if (fallbackTicket && Date.now() - fallbackTicket.at >= 500) {
    fallbackTicket = null;
    runFallback();
  }
  if (queued) {
    if (Date.now() - queuedAt < 1000) return;
    queued = dirty = rediscover = switching = false;
    const hint = arriving;
    source = arriving = null;
    refresh(true, hint);
    finishHandoff();
    return;
  }
  ++ticks;
  if (verifyEdit) {
    // One check after an edit for a surface replaced just after onPrefs.
    verifyEdit = false;
    retryEdit = null;
    refresh(true, arriving);
    if(!windows.length)emptyUntil=now+15000;
  } else if (ticks % 20 === 0) refresh(!followsLayout || !attached() || windows.some(w=>w.isHidden()));
  else if (!followsLayout && ticks % 2 === 0) refresh();
  else {
    try {
      if (now>=emptyUntil && !attached()) {
        refresh(true);
        if(emptyUntil)emptyUntil=now+3000;
        return;
      }
      if (mode==="Original") {
        // An idle iOS layout can reset a static border without a new view.
        // Animated rims already have a separate status timer.
        if (!cancelStatus && !verifyEdit) paintEdges();
      } else repairKnown();
    } catch (_) { verifyEdit = true; }
  }
});
