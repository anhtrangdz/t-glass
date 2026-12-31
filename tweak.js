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
const Color = cls("UIColor");
const black = Color.blackColor(), clear = Color.clearColor();
const nameOf = v => String(v.class());
// JS wrappers for one native view are not guaranteed to be identical.
const same = (a, b) => a === b || !!(a && b && a.isEqual_(b));
const records = [];
const spare = {};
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
    removeEdge(record);
    if (record.direct) restoreNative(record);
    record.overlay.removeFromSuperview();
    if (record.minimal) record.overlay.setHidden_(false);
    record.minimal = false;
    record.win = record.media = null;
    record.view = null;
    record.geometry = null;
    record.direct = false;
    record.rounded = false;
    record.original = record.applied = record.backing = record.tint = null;
    // whenGone retains each registered view. Reuse detached views on mode changes.
    if (!spare[record.mode]) spare[record.mode] = record;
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
      if (!all && fading && stillLeaving(rec)) continue;
      try { undo(rec); } catch (_) { log("[T-Glass] Could not restore " + rec.kind); }
      records.splice(i, 1);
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

// A fade during an app switch can briefly use translucent black. Only accept
// it on the Island's own background, never on media or on our tinted surface.
function blackBackdrop(color) {
  if (solidBlack(color)) return true;
  if (!color || same(color, clear)) return false;
  const match = /^UI(?:Extended)?(?:GrayColorSpace 0|SRGBColorSpace 0 0 0|DisplayP3ColorSpace 0 0 0) ([\d.]+)$/.exec(String(color));
  return !!match && Number(match[1]) > 0 && Number(match[1]) <= 1;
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
  if (!(backdrop ? blackBackdrop(color) : solidBlack(color))) return;
  rememberFill(view, color);
  view.setBackgroundColor_(clear);
}

// During a crossfade the presentation layer can still be black after UIKit
// has cleared the model value. Preserve all position, mask and size animations.
function finishBlackFade(layer) {
  try {
    if (!layer.animationForKey_("backgroundColor")) return;
    const shown = layer.presentationLayer();
    const cg = shown && shown.backgroundColor();
    if (cg && blackBackdrop(Color.colorWithCGColor_(cg))) layer.removeAnimationForKey_("backgroundColor");
  } catch (_) { /* optional presentation-layer access */ }
}

function clearBackdrop(view) {
  const direct = findRecord(view, "glass");
  if (direct && direct.direct) {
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
    if (opacity === 0 && !rec) return;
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
    if (rec) {
      rec.live = true;
      if (layer.animationForKey_("shadowOpacity")) layer.removeAnimationForKey_("shadowOpacity");
    }
  } catch (_) { /* shadow controls are optional */ }
}

// A rounded host can supply the fill. Always animate our own rim so UIKit
// can redraw or replace its layer without overwriting the selected effect.
function useNative(host, mode) {
  if (mode === "Liquid Glass") return null;
  try {
    const layer = host.layer();
    if (!(layer.cornerRadius() > 0)) return null;
    const width = layer.borderWidth();
    if (!Number.isFinite(width) || width > 0) return null;
    const original = host.backgroundColor();
    if (original && !same(original, clear) && !blackBackdrop(original)) return null;
    const fill = findRecord(host, "fill");
    const backing = findRecord(layer, "layerFill");
    if (fill) records.splice(records.indexOf(fill), 1);
    if (backing) records.splice(records.indexOf(backing), 1);
    return { direct: true, original: fill ? fill.color : original, backing: backing?.color };
  } catch (_) { return null; }
}

function restoreNative(rec) {
  const layer = rec.view.layer();
  if (same(rec.view.backgroundColor(), rec.applied)) rec.view.setBackgroundColor_(rec.original);
  if (rec.backing) {
    const cg = layer.backgroundColor();
    if (!cg || same(Color.colorWithCGColor_(cg), rec.applied)) layer.setBackgroundColor_(rec.backing.CGColor());
  }
}

function updateNative(rec) {
  const view = rec.view;
  const current = view.backgroundColor();
  const own = same(current, rec.applied);
  if (!own && current && !same(current, clear) && !blackBackdrop(current)) return;
  if (!own && blackBackdrop(current)) rec.original = current;
  const level = edge.minimal && activity === false ? 0 : tint;
  if (rec.tint !== level) {
    rec.tint = level;
    rec.applied = level ? Color.colorWithWhite_alpha_(0, level / 100) : clear;
  }
  if (!same(current, rec.applied)) {
    const prior = busy;
    busy = true;
    try { view.setBackgroundColor_(rec.applied); }
    finally { busy = prior; }
  }
  const layer = view.layer();
  // Some transitions write to CALayer without changing UIView's cached color.
  // Do not let an opaque backing win while the selected tint stays unchanged.
  try {
    const cg = layer.backgroundColor();
    if (cg && view !== layer) {
      const shown = Color.colorWithCGColor_(cg);
      if (blackBackdrop(shown) && !same(shown, rec.applied)) {
        if (!rec.backing) rec.backing = shown;
        layer.setBackgroundColor_(rec.applied.CGColor());
      }
    }
  } catch (_) { /* use the UIView tint if the color is not bridged */ }
  finishBlackFade(layer);
}

function newSurface(mode) {
  let overlay = null, type = mode;
  if (mode === "Liquid Glass") {
    try {
      const glass = cls("UIGlassEffect");
      const effect = glass && glass.effectWithStyle_(1); // UIGlassEffectStyleClear
      if (effect) overlay = cls("UIVisualEffectView").alloc().initWithEffect_(effect);
    } catch (_) {}
    if (!overlay) type = "Glass Lite";
  }
  if (!overlay) overlay = cls("UIView").alloc().initWithFrame_([0, 0, 0, 0]);
  overlay.setTag_(TAG);
  overlay.setUserInteractionEnabled_(false);
  overlay.setOpaque_(false);
  if (overlay.respondsToSelector_("setAccessibilityElementsHidden:")) {
    overlay.setAccessibilityElementsHidden_(true);
  }
  overlay.setAutoresizingMask_(18);
  overlay.setClipsToBounds_(true);
  whenGone(overlay, "setHidden:", 1);
  return { overlay, type, mode, kind: "glass" };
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
  rec.box = box;
}

function applyTint(rec, tint) {
  if (rec.direct) { updateNative(rec); return; }
  if (rec.tint === tint) return;
  const surface = rec.type === "Liquid Glass" ? rec.overlay.contentView() : rec.overlay;
  surface.setBackgroundColor_(tint ? Color.colorWithWhite_alpha_(0, tint / 100) : clear);
  readUI(surface, "setNeedsDisplay");
  rec.tint = tint;
}

function addGlass(host, box, mode, tint, win, media) {
  let rec = findRecord(host, "glass");
  if (rec && rec.direct && mode !== "Liquid Glass") rec.mode = rec.type = mode;
  if (rec && rec.mode !== mode) {
    const native = rec.direct;
    undo(rec);
    records.splice(records.indexOf(rec), 1);
    if (native) clearBackdrop(host);
    rec = null;
  }
  if (!rec) {
    rec = spare[mode] || newSurface(mode);
    delete spare[mode];
    rec.view = host;
    records.push(rec);
  }
  rec.live = true;
  rec.win = win;
  rec.media = media;
  const glass = rec.overlay;
  const rounded = host.layer().cornerRadius() > 0;
  // A host can briefly report radius zero between two rounded states.
  // Transfer the tint in place. Undo would restore the original black fill,
  // detach the rim and restart its animation on each change.
  if (rec.direct && !rounded) {
    rec.direct = false;
    rememberFill(host, rec.original);
    if (rec.backing && !findRecord(host.layer(), "layerFill"))
      records.push({ kind:"layerFill", view:host.layer(), color:rec.backing, owner:host, live:true });
    if (same(host.backgroundColor(), rec.applied)) host.setBackgroundColor_(clear);
    rec.tint = null;
    clearBackdrop(host);
  } else if (!rec.direct && rounded && !rec.rounded && mode !== "Liquid Glass") {
    const native = useNative(host, mode);
    if (native) {
      Object.assign(rec, native);
      rec.tint = null;
      glass.setBackgroundColor_(clear);
    }
  }
  rec.rounded = rounded;
  if (!same(glass.superview(), host)) {
    rec.geometry = null;
    removeEdge(rec);
    host.insertSubview_atIndex_(glass, 0);
  }
  fitSurface(rec, box);
  applyTint(rec, tint);
}

// Only use a background accessor if the controller actually implements it.
// Blind valueForKey: lookups can raise exceptions on other system versions.
function backgroundParents(win, sender) {
  const list = [], root = win.rootViewController();
  const queue = sender && !same(sender, root) ? [sender] : [];
  if (root) queue.push(root);
  for (let i = 0; i < queue.length && i < 10; i++) {
    const vc = queue[i];
    if (/SystemApertureViewController$/.test(nameOf(vc))) {
      for (const key of ["containerBackgroundParent", "_containerBackgroundParent",
        "getContainerBackgroundParent", "containerBackgroundView"]) {
        const bg = readUI(vc, key);
        if (bg && bg.isDescendantOfView_(win)) {
          if (!list.some(v => same(v, bg))) list.push(bg);
          break;
        }
      }
    }
    if (vc !== sender || same(vc, root)) queue.push(...(vc.childViewControllers() || []));
  }
  return list;
}

const namedDecor = /^_?SB(?:SystemAperture)?GainMapView$|^_?SBSystemAperture(?:Container)?BackgroundView$|^_SBSystemApertureMagiciansCurtainView$/;
const skipTree = /(?:Label|Text|Button|Control$|ImageView|HostingView|ActivityView|IndicatorView|Privacy|Camera|Microphone|Glyph|RemoteView|Snapshot|IconView)/;
const waveName = /(?:Waveform|Equalizer|AudioVisualizer)View$/i;
const protectedContent = /Label|Text|Button|Control$|ImageView|Artwork|Privacy|Camera|Microphone|Glyph|Snapshot|IconView|Slider|Transport/i;
const materialPart = /^(?:MTMaterialView|MTBackdropView|_UIBackdropView|UIVisualEffectView|_UIVisualEffect(?:Backdrop|Content|Subview|Filter|Tint|Host)View|_UIVisualEffectSubview)$/;

// A dedicated system background can stay alive and change its own children
// during a handoff. Muting this group also covers new material sublayers.
// Never change alpha on the actual container or its player.
function muteParent(view) {
  try {
    if (!view.respondsToSelector_("alpha") || !view.respondsToSelector_("setAlpha:")) {
      hideDecoration(view);
      return;
    }
    let rec = findRecord(view, "parent");
    const current = view.alpha();
    if (!Number.isFinite(current) || current < 0 || current > 1) return;
    if (!rec && !current) return;
    if (!rec) {
      rec = { view, kind: "parent", alpha: current };
      records.push(rec);
    }
    rec.live = true;
    if (current > 0) {
      rec.alpha = current;
      view.setAlpha_(0);
    }
    // Prevent UIKit from interpolating the old black group's alpha back to 0.
    const layer = view.layer();
    if (layer.animationForKey_("opacity")) layer.removeAnimationForKey_("opacity");
  } catch (_) { hideDecoration(view); }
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
  if (!(backdrop ? blackBackdrop(color) : solidBlack(color))) return same(color, clear);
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

function inspect(win, diagnostic, fixWave, backgroundOnly = false, sender = null) {
  const parents = backgroundParents(win, sender);
  const hosts = [], fills = [], decorations = [], groups = [], lines = [], waves = [];
  const plates = [], waveRoots = [];
  const wantsMedia = !backgroundOnly && edge.style !== "Tắt" && edge.color === "Music Tint";
  const sharedMedia = {};
  let context = sharedMedia;
  let budget = 80, mediaBudget = 40;
  function trace(depth, name, view) {
    if (!diagnostic) return;
    const rect = view.bounds();
    lines.push(depth + ":" + name + " " + Math.round(rect[2]) + "x" + Math.round(rect[3]));
  }
  function observe(v, name) {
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
    if (depth > 8 || mediaBudget <= 0 || (!fixWave && !diagnostic && !wantsMedia)) return;
    for (const v of root.subviews() || []) {
      if (--mediaBudget < 0) return;
      const name = nameOf(v);
      trace(depth, name, v);
      if (observe(v, name)) {
        // MediaControls.WaveformView can wrap MRUWaveformView. Stop at
        // the native renderer, before entering its individual bar views.
        if (!/^MRU/.test(name)) media(v, depth + 1);
      } else if (!protectedContent.test(name)) media(v, depth + 1);
    }
  }
  function visit(view, depth, inside, background, legacy) {
    if (depth > 10 || budget-- <= 0) return false;
    const name = nameOf(view);
    if ((name === "UIVisualEffectView" || name === "UIView") && view.tag() === TAG) {
      // A prior jinsb session may have left a hidden effect behind.
      if (view.isHidden() && !records.some(r => same(r.overlay, view))) view.removeFromSuperview();
      return true;
    }
    trace(depth, name, view);
    if (observe(view, name)) {
      if (!/^MRU/.test(name)) media(view, 0);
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
      fills.push(view);
      if (content) { media(view, 0); return false; }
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
    for (const { view, first } of plates) {
      // A previously matched plate can outlive its host for a few frames.
      // Keep it covered only while it is still the same centered decoration.
      if (!boxes.length && !view.isUserInteractionEnabled()) {
        const rec = findRecord(view, "hidden");
        if (rec && same(rec.plateWindow, win)) {
          const [x, y, w, h] = inWindow(view);
          if (Math.abs(x + w / 2 - rec.cx) <= 3 && Math.abs(y + h / 2 - rec.cy) <= 3)
            decorations.push(view);
        }
      }
      if (first >= boxes.length) continue;
      const frame = inWindow(view);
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
  return { hosts, fills, decorations, groups, parents, lines, waves, waveRoots };
}

let windows = [], mode = "Original", tint = 25, diagnostic = false, fixWave = true, deepWave = true;
let generation = 0, queued = false, dirty = false, source = null;
let rediscover = false, switching = false, arriving = null, cachedFills = [];
let fading = null, queuedAt = 0, layoutTicket = 0, dragAt = 0;

function active() {
  return !busy && enabled && mode !== "Original";
}

// A window that vanished from discovery can still be onscreen. Do not put
// black paint back into it while the compositor finishes the app transition.
function stillLeaving(rec) {
  try {
    if (!rec.win && !rec.owner && !rec.view.respondsToSelector_("window")) return false;
    const win = rec.win || islandWindow(rec.owner || rec.view);
    return !!win && !win.isHidden() && !windows.some(w => same(w, win));
  } catch (_) { return false; }
}

function finishHandoff() {
  const ticket = fading;
  if (!ticket || ticket.scheduled) return;
  ticket.scheduled = true;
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
  for (const group of result.groups) {
    muteParent(group);
    const rec = findRecord(group, "parent");
    if (rec && result.parents.some(v => same(v, group))) rec.controllerParent = true;
  }
  for (const host of result.hosts) clearHostShadow(host.view);
  for (const v of result.fills) clearBackdrop(v);
  for (const v of result.decorations) hideDecoration(v);
}

// Prepare the arriving player and its rim in the very same callback as
// background removal. Leave media discovery to the normal settled pass.
function prepareIsland(host, box, win) {
  const prior = findRecord(host, "glass");
  addGlass(host, box, mode, tint, win, prior?.media || {});
  if (!cachedFills.some(v => same(v, host))) cachedFills.push(host);
}

function refresh(discover = false, hint = null, editing = false) {
  if (busy) return;
  busy = true;
  try {
    if (!enabled || mode === "Original") {
      sweep(true);
      cachedFills = [];
      windows = [];
      report("Original");
      return;
    }
    if (discover || !windows.length) {
      const found = views(WINDOW) || [];
      // A transient empty list during a preference change should not remove
      // a still-attached surface. Normal discovery can release it later.
      if (found.length || !(editing || fading) || !attached()) windows = found;
    }
    // A newly attached aperture can be ahead of the system window list.
    if (hint && !hint.isHidden() && !windows.some(w => same(w, hint))) windows = windows.concat([hint]);
    const tree = [], hosts = [], fills = [];
    let waveViews = 0;
    for (const rec of records) rec.live = false;
    for (const win of windows) {
      const result = inspect(win, diagnostic, fixWave);
      hosts.push(...result.hosts);
      waveViews += result.waves.length;
      // The system can put the center plate in another aperture window.
      // Remove it in all modes, before creating any backdrop-sampling material.
      applyBackgrounds(result);
      fills.push(...result.fills);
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
    for (const h of hosts) addGlass(h.view, h.box, mode, tint, h.win, h.media);
    // Both windows may still be composited. Do not paint the outgoing
    // plate black again while it is fading away underneath the new one.
    if (!switching) sweep(false);
    paintEdges();
    const current = records.filter(r => r.live);
    const glass = current.find(r => r.kind === "glass");
    const parents = current.filter(r => r.kind === "parent").length;
    const shadows = current.filter(r => r.kind === "shadow").length;
    const count = parents + current.filter(r => r.kind === "hidden" || r.kind === "fill").length;
    const native = current.filter(r => r.kind === "glass" && r.direct).length;
    report((glass ? glass.type : mode) + " | windows=" + windows.length +
      " hosts=" + hosts.length + " backgrounds=" + count + " waveViews=" + waveViews +
      " native=" + native + " parents=" + parents + " shadows=" + shadows +
      (count || native ? "" : " | no background matched"));
    const layout = tree.join(" / ");
    if (diagnostic && layout !== lastTree) {
      for (let i = 0; i < tree.length; i += 6) log("[T-Glass] " + tree.slice(i, i + 6).join(" / "));
    }
    lastTree = layout;
  } catch (error) {
    sweep(true);
    cachedFills = [];
    windows = [];
    report("Reverted: " + String(error).slice(0, 160));
  } finally { busy = false; }
}

function attached() {
  try {
    let found = false;
    for (const r of records) {
      if (!r.live || r.kind !== "glass") continue;
      if (!same(islandWindow(r.view), r.win) || !same(r.overlay.superview(), r.view)) return false;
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
    wave: pref("wave") !== false, deep: pref("deepWave") !== false,
    debug: !!pref("diagnostics"), edge: options()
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
  const rebuild = force || !enabled || next.mode !== mode || mode === "Original";
  const choice = rebuild || wave !== fixWave || deep !== deepWave || debug !== diagnostic ||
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
    retryEdit = null;
    fading = null;
    queued = dirty = rediscover = switching = false;
    source = arriving = null;
  }
  drag = null;
  mode = next.mode;
  fixWave = wave;
  deepWave = deep;
  edge = nextEdge;
  diagnostic = debug;
  borderTimer();
  if (diagnostic) log("[T-Glass] " + (poll ? "sync " : "prefs ") + mode + " / " + edge.style + " / " + edge.color);
  refresh(true, hint, !force);
  verifyEdit = !force && active();
  if (verifyEdit) waitForSurface();
  return true;
}

function islandWindow(view) {
  if (!view) return null;
  const win = view.window();
  return win && nameOf(win) === WINDOW ? win : null;
}

// Repair only the cached views at the start of a normal resize. No view
// search or animation rebuild on the remaining layout callbacks.
function repairKnown() {
  busy = true;
  try {
    for (const view of cachedFills) if (islandWindow(view)) clearBackdrop(view);
    for (const r of records) {
      if (r.live && r.kind === "parent" && islandWindow(r.view) && r.view.alpha() > 0) muteParent(r.view);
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
  if (content || fresh || reason === "appear" || reason === "visible" ||
      (reason === "container" && !fading)) fading = {};
  if (content || fresh || !win) rediscover = true;
  if (!switching || content || fresh || sender || reason === "container") {
    busy = true;
    try {
      const targets = arriving ? windows.concat([arriving]) : windows;
      const incoming = [];
      for (const w of targets) {
        const result = inspect(w, false, false, true, sender);
        applyBackgrounds(result);
        incoming.push(...result.hosts);
      }
      for (const h of incoming) prepareIsland(h.view, h.box, h.win);
      if (incoming.length) paintEdges();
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
  if (view && (!queued || switching || fading) && nameOf(view) === CONTAINER) {
    const ring = findRecord(view, "glass");
    if (!ring || (!queued && !same(ring.overlay.superview(), view))) {
      const win = islandWindow(view);
      if (win && fits(view.bounds())) handoff(win, "container");
    } else if (queued && Date.now() - (ring.checkedAt || 0) >= 32) {
      ring.checkedAt = Date.now();
      busy = true;
      try { clearBackdrop(view); clearHostShadow(view); }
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
    dirty = false;
    if (needsDiscovery()) {
      refresh(true, arriving);
    }
    else try { repairKnown(); } catch (_) { rediscover = true; }
    after(0.16, settle);
  });
}

function watch(name, selector, didChange) {
  try {
    return !!cls(name) && hook(name, selector, (view, orig, arg) => {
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
watch(WINDOW, "setHidden:", (win, hide) => {
  if (!hide && nameOf(win) === WINDOW) handoff(win, "visible");
});
for (const selector of ["viewWillAppear:", "viewDidAppear:"]) {
  watch("SBSystemApertureViewController", selector, controller => {
    handoff(islandWindow(readUI(controller, "viewIfLoaded")), "appear", controller);
  });
}
try {
  const controller = "SBSystemApertureController";
  if (cls(controller)) hook(controller, "systemApertureViewController:containsAnyContent:",
    (self, orig, vc, hasContent) => {
      const result = orig();
      const changed = activity !== !!hasContent;
      activity = !!hasContent;
      if ((changed || !queued) && active()) {
        const reason = changed ? (activity ? "player" : "idle") : "content";
        try { handoff(islandWindow(readUI(vc, "viewIfLoaded")), reason, vc); }
        catch (_) { layoutChanged(null); }
      }
      return result;
    });
} catch (_) {}
// Observe only Island-specific types. A newly inserted leaf or an initially
// hidden one may not yet be in records when iOS requests it be shown.
for (const type of backdropTypes) {
  watch(type, "didMoveToWindow", view => {
    const win = islandWindow(view);
    if (!win) return;
    if (type === nameOf(view) && !(view.subviews() || []).length) hideDecoration(view);
    handoff(win, "plate");
  });
  try {
    if (cls(type)) hook(type, "setHidden:", (view, orig, hide) => {
      let suppress = false;
      if (!hide && active()) try {
        if (type === nameOf(view) && islandWindow(view) && !(view.subviews() || []).length) {
          rememberHidden(view);
          suppress = true;
        }
      } catch (_) {}
      if (!suppress) return orig();
      const result = orig(true);
      // Also support a bridge that calls the original with its initial arguments.
      try { if (!view.isHidden()) view.setHidden_(true); } catch (_) {}
      return result;
    });
  } catch (_) {}
}

for (const type of [CONTAINER, CONTENT]) {
  watch(type, "didMoveToWindow", view => {
    const win = islandWindow(view);
    if (!win) { layoutChanged(null); return; }
    busy = true;
    try { clearBackdrop(view); }
    finally { busy = false; }
    handoff(win, "container");
  });
  try {
    if (cls(type)) hook(type, "setBackgroundColor:", (view, orig, color) => {
      let suppress = false;
      let direct;
      if (active()) try {
        if (nameOf(view) === type && islandWindow(view)) {
          const surface = type === CONTAINER && findRecord(view, "glass");
          if (surface && surface.direct) {
            surface.original = color;
            if (!color || same(color, clear) || blackBackdrop(color)) {
              direct = surface;
              suppress = true;
            }
          } else if (blackBackdrop(color)) {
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
      const replacement = direct ? direct.applied : clear;
      const result = orig(replacement);
      try {
        busy = true;
        if (!same(view.backgroundColor(), replacement)) view.setBackgroundColor_(replacement);
        finishBlackFade(view.layer());
      } catch (_) {}
      finally { busy = false; }
      return result;
    });
  } catch (_) {}
}
// A missed preference event or a suspended one-shot callback must not
// leave an edit waiting for the next gesture. Check local values only on
// normal ticks. Keep full discovery at the previous 20-second interval.
let ticks = 0;
every(1, () => {
  if (!enabled || busy) return;
  if (configure(false, true) || mode === "Original") return;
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
    refresh(true, arriving, true);
  } else if (ticks % 20 === 0) refresh(true);
  else if (!followsLayout && ticks % 2 === 0) refresh();
});
