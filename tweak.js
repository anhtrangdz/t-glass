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
    record.overlay.removeFromSuperview();
    if (record.minimal) record.overlay.setHidden_(false);
    record.minimal = false;
    record.win = record.media = null;
    record.view = null;
    record.geometry = null;
    // whenGone retains each registered view. Reuse detached views on mode changes.
    if (!spare[record.mode]) spare[record.mode] = record;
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
  clearFill(view, true);
  // The backing layer can be repainted independently of the UIView.
  try {
    const color = view.backgroundColor();
    if (!color || same(color, clear)) {
      const layer = view.layer();
      if (clearBlackLayer(layer, true)) finishBlackFade(layer);
    }
  } catch (_) { /* some bridges expose only the UIView color */ }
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

function applyTint(rec, tint) {
  if (rec.tint === tint) return;
  const surface = rec.type === "Liquid Glass" ? rec.overlay.contentView() : rec.overlay;
  surface.setBackgroundColor_(tint ? Color.colorWithWhite_alpha_(0, tint / 100) : clear);
  rec.tint = tint;
}

function addGlass(host, box, mode, tint, win, media) {
  let rec = findRecord(host, "glass");
  if (rec && rec.mode !== mode) {
    undo(rec);
    records.splice(records.indexOf(rec), 1);
    rec = null;
  }
  if (!rec) {
    rec = spare[mode] || newSurface(mode);
    delete spare[mode];
    rec.view = host;
    records.push(rec);
  }
  rec.live = true;
  const glass = rec.overlay;
  const cap = Math.min(box[2], box[3]) / 2;
  const radius = Math.min(cap, host.layer().cornerRadius() || 40);
  rec.win = win;
  rec.media = media;
  rec.box = box;
  const geometry = box.join(",") + ":" + radius;
  if (rec.geometry !== geometry) {
    glass.setFrame_(box);
    glass.layer().setCornerRadius_(radius);
    rec.geometry = geometry;
  }
  applyTint(rec, tint);
  if (!same(glass.superview(), host)) host.insertSubview_atIndex_(glass, 0);
}

// Only use a background accessor if the controller actually implements it.
// Blind valueForKey: lookups can raise exceptions on other system versions.
function backgroundParents(win) {
  const list = [], root = win.rootViewController();
  const queue = root ? [root] : [];
  for (let i = 0; i < queue.length && i < 10; i++) {
    const vc = queue[i];
    if (/SystemApertureViewController$/.test(nameOf(vc))) {
      for (const key of ["containerBackgroundParent", "_containerBackgroundParent"]) {
        if (!vc.respondsToSelector_(key)) continue;
        const bg = vc.call(key);
        if (bg && bg.isDescendantOfView_(win)) list.push(bg);
        break;
      }
    }
    queue.push(...(vc.childViewControllers() || []));
  }
  return list;
}

const namedDecor = /^_?SB(?:SystemAperture)?GainMapView$|^_?SBSystemAperture(?:Container)?BackgroundView$|^_SBSystemApertureMagiciansCurtainView$/;
const skipTree = /(?:Label|Text|Button|Control$|ImageView|HostingView|ActivityView|IndicatorView|Privacy|Camera|Microphone|Glyph|RemoteView|Snapshot|IconView)/;
const waveName = /(?:Waveform|Equalizer|AudioVisualizer)View$/i;
const protectedContent = /Label|Text|Button|Control$|ImageView|Artwork|Privacy|Camera|Microphone|Glyph|Snapshot|IconView|Slider|Transport/i;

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

function clearWave(view) {
  clearFill(view);
  // A view with a transparent fill but opaque backing can still draw a black tile.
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

// Keep the old color via UIColor, never a borrowed CGColor across refreshes.
function clearBlackLayer(layer, backdrop = false) {
  if (!layer) return;
  const rec = findRecord(layer, "layerFill");
  const cg = layer.backgroundColor();
  if (!cg) { if (rec) rec.live = true; return true; }
  const color = Color.colorWithCGColor_(cg);
  if (!(backdrop ? blackBackdrop(color) : solidBlack(color))) return same(color, clear);
  if (rec) { rec.live = true; rec.color = color; }
  else records.push({ kind: "layerFill", view: layer, color, live: true });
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

function inspect(win, diagnostic, fixWave, backgroundOnly = false) {
  const parents = backgroundParents(win);
  const hosts = [], fills = [], decorations = [], lines = [], waves = [];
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
    const parent = parents.some(p => same(p, view));
    if (parent && !host && !content) fills.push(view);
    const isBackground = background || parent || known;
    const subs = view.subviews() || [];
    const group = name === "SBFTouchPassThroughView" && subs.length === 4 &&
      nameOf(subs[0]) === "MTMaterialView";
    let pure = !host && !content && (known || parent || name === "UIView" ||
      name === "SBFTouchPassThroughView" || name === "MTMaterialView");
    for (let i = 0; i < subs.length && budget > 0; i++) {
      const ok = visit(subs[i], depth + 1, host || (inside && name === "UIView"),
        isBackground || legacy, group && i === 2);
      pure = pure && ok;
    }
    context = prior;
    if (budget <= 0 || !pure) return false;
    // No positional match alone may hide a system view. Retain all content,
    // buttons, privacy indicators and unknown subtrees.
    const plain = name === "UIView" && !subs.length;
    const blackLeaf = plain && fits(view.bounds()) &&
      blackBackdrop(view.backgroundColor());
    if (known || parent || (blackLeaf && (inside || isBackground)) ||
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
  return { hosts, fills, decorations, lines, waves, waveRoots };
}

let windows = [], mode = "Original", tint = 25, diagnostic = false, fixWave = true, deepWave = true;
let generation = 0, queued = false, dirty = false, source = null;
let rediscover = false, switching = false, arriving = null, cachedFills = [];

function active() {
  return !busy && enabled && mode !== "Original";
}

function applyBackgrounds(result) {
  for (const v of result.fills) clearBackdrop(v);
  for (const v of result.decorations) hideDecoration(v);
}

function refresh(discover = false) {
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
    if (discover || !windows.length) windows = views(WINDOW);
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
    const glass = records.find(r => r.kind === "glass");
    const count = records.filter(r => r.kind === "hidden" || r.kind === "fill").length;
    report((glass ? glass.type : mode) + " | windows=" + windows.length +
      " hosts=" + hosts.length + " backgrounds=" + count + " waveViews=" + waveViews +
      (count ? "" : " | no background matched"));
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

function configure() {
  const next = pref("mode");
  const wave = pref("wave") !== false;
  const deep = pref("deepWave") !== false;
  const nextEdge = options();
  const changed = JSON.stringify(edge) !== JSON.stringify(nextEdge);
  const debug = !!pref("diagnostics");
  const value = Number(pref("tint") ?? 25);
  tint = Number.isFinite(value) ? Math.max(0, Math.min(80, value)) : 25;
  // Reuse existing surfaces for all appearance controls. Only media tint may
  // need a first lookup when the normal waveform pass is disabled.
  const needsMedia = !wave && edge.color !== "Music Tint" && nextEdge.color === "Music Tint";
  if (enabled && !needsMedia && next === mode && wave === fixWave && deep === deepWave && debug === diagnostic &&
      records.some(r => r.kind === "glass")) {
    try {
      for (const r of records) if (r.kind === "glass") applyTint(r, tint);
      if (changed) editBorder(nextEdge);
      return;
    } catch (_) { /* rebuild if an old view disappeared */ }
  }
  generation++;
  queued = dirty = rediscover = switching = false;
  source = arriving = null;
  mode = ["Liquid Glass", "Glass Lite", "Transparent"].includes(next) ? next : "Original";
  fixWave = wave;
  deepWave = deep;
  edge = nextEdge;
  diagnostic = debug;
  borderTimer();
  refresh();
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
      if (r.kind === "hidden" && r.view.isHidden() === false &&
          namedDecor.test(nameOf(r.view)) && islandWindow(r.view) &&
          !(r.view.subviews() || []).length) r.view.setHidden_(true);
    }
  } finally { busy = false; }
}

// App handoffs can swap the idle pill and the player before another layout.
// Do one background-only pass in the callback, before returning to UIKit.
// Keep the existing glass and media until the normal settled pass.
function handoff(win, reason) {
  if (!active()) return;
  const fresh = win && !same(arriving, win) && !windows.some(w => same(w, win));
  if (fresh) arriving = win;
  const content = reason === "player" || reason === "idle";
  if (content || fresh || !win) rediscover = true;
  if (!switching || content || fresh) {
    busy = true;
    try {
      const targets = arriving ? windows.concat([arriving]) : windows;
      for (const w of targets) applyBackgrounds(inspect(w, false, false, true));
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
  if (queued) { dirty = true; return; }
  queued = true;
  if (!switching) {
    try { repairKnown(); } catch (_) { rediscover = true; }
  }
  const ticket = generation;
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
    if (ticket !== generation) return;
    if (dirty && ++attempts < 5) {
      dirty = false;
      after(0.12, settle);
      return;
    }
    queued = dirty = switching = false;
    const retry = arriving && !windows.some(w => same(w, arriving));
    arriving = null;
    refresh(needsDiscovery() || !!retry);
  }
  after(0.02, () => {
    if (ticket !== generation) return;
    dirty = false;
    if (needsDiscovery()) {
      refresh(true);
      if (arriving && windows.some(w => same(w, arriving))) arriving = null;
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

onPrefs(configure);
onSwitch(on => { enabled = !!on; configure(); });
configure();
const followsLayout = watch(CONTAINER, "layoutSubviews", layoutChanged);
watch(WINDOW, "setHidden:", (win, hide) => {
  if (!hide && nameOf(win) === WINDOW) handoff(win, "visible");
});
for (const selector of ["viewWillAppear:", "viewDidAppear:"]) {
  watch("SBSystemApertureViewController", selector, controller => {
    handoff(islandWindow(readUI(controller, "viewIfLoaded")), "appear");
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
        try { handoff(islandWindow(readUI(vc, "viewIfLoaded")), reason); }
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
      if (active()) try {
        if (nameOf(view) === type && islandWindow(view)) {
          if (blackBackdrop(color)) {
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
      const result = orig(clear);
      try {
        busy = true;
        if (blackBackdrop(view.backgroundColor())) view.setBackgroundColor_(clear);
        finishBlackFade(view.layer());
      } catch (_) {}
      finally { busy = false; }
      return result;
    });
  } catch (_) {}
}
// Full SpringBoard discovery is expensive. Use it only as a recovery path.
let fallbackTicks = 0;
every(followsLayout ? 20 : 2, () => {
  if (!enabled || mode === "Original" || queued) return;
  refresh(followsLayout || ++fallbackTicks % 10 === 0);
});
