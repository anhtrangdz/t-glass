// T-Glass for jinsb. Work only inside an existing system aperture window.
// See README.md for references, limitations and device test steps.
const WINDOW = "SBSystemApertureWindow";
const CONTAINER = "SBSystemApertureContainerView";
const CONTENT = "_SBSystemApertureContainerViewContentView";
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
    record.win = record.media = record.expanded = null;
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

function hideDecoration(view) {
  let rec = findRecord(view, "hidden");
  const hidden = view.isHidden();
  if (!rec) {
    if (hidden) return;
    whenGone(view, "setHidden:", 0);
    rec = { kind: "hidden", view };
    records.push(rec);
  }
  rec.live = true;
  if (!hidden) view.setHidden_(true);
}

function solidBlack(color) {
  if (!color) return false;
  if (same(color, black)) return true;
  return /^UI(?:Extended)?(?:GrayColorSpace 0|SRGBColorSpace 0 0 0) 1$/.test(String(color));
}

// A container can draw its own fill. Never hide it or change its alpha.
function clearFill(view) {
  let rec = findRecord(view, "fill");
  const color = view.backgroundColor();
  if (rec && same(color, clear)) { rec.live = true; return; }
  if (!solidBlack(color)) return;
  if (!rec) {
    rec = { kind: "fill", view, color };
    records.push(rec);
  }
  rec.live = true;
  view.setBackgroundColor_(clear);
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
  if (type === "Glass Lite") {
    const layer = overlay.layer();
    layer.setBorderColor_(Color.colorWithWhite_alpha_(1, 0.36).CGColor());
    layer.setBorderWidth_(1 / (device.scale || 2));
  }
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
  rec.radius = radius;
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

const namedDecor = /^_?SB(?:SystemAperture)?GainMapView$|^_?SBSystemAperture(?:Container)?BackgroundView$/;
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

// A waveform can carry a black CALayer even if UIView.backgroundColor is nil.
// Keep the old color via UIColor, never a borrowed CGColor across refreshes.
function clearWaveLayer(layer) {
  if (!layer) return;
  const rec = findRecord(layer, "layerFill");
  const cg = layer.backgroundColor();
  if (!cg) { if (rec) rec.live = true; return; }
  const color = Color.colorWithCGColor_(cg);
  if (!solidBlack(color)) return;
  if (rec) rec.live = true;
  else records.push({ kind: "layerFill", view: layer, color, live: true });
  layer.setBackgroundColor_(null);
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
    } else clearWaveLayer(layer);
  }
}

function inspect(win, diagnostic, fixWave) {
  const parents = backgroundParents(win);
  const hosts = [], fills = [], decorations = [], lines = [], waves = [];
  const plates = [], waveRoots = [];
  const wantsMedia = edge.style.startsWith("Music") || (edge.style !== "Off" && edge.color === "Music Tint");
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
    if (name === "MRUNowPlayingTimeControlsView") context.time = v;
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
      solidBlack(view.backgroundColor());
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
  if (plates.length && hosts.length) {
    const inWindow = v => v.convertRect_toView_(v.bounds(), win);
    const boxes = hosts.map(h => inWindow(h.view));
    for (const { view, first } of plates) {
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
      })) decorations.push(view);
    }
  }
  return { hosts, fills, decorations, lines, waves, waveRoots };
}

let windows = [], mode = "Original", tint = 25, diagnostic = false, fixWave = true, deepWave = true;
let generation = 0, queued = false, dirty = false, source = null;

function refresh(discover = false) {
  if (busy) return;
  busy = true;
  try {
    if (!enabled || mode === "Original") {
      sweep(true);
      windows = [];
      report("Original");
      return;
    }
    if (discover || !windows.length) windows = views(WINDOW);
    const tree = [], hosts = [];
    let waveViews = 0;
    for (const rec of records) rec.live = false;
    for (const win of windows) {
      const result = inspect(win, diagnostic, fixWave);
      hosts.push(...result.hosts);
      waveViews += result.waves.length;
      // The system can put the center plate in another aperture window.
      // Remove it in all modes, before creating any backdrop-sampling material.
      for (const v of result.fills) clearFill(v);
      for (const v of result.decorations) hideDecoration(v);
      for (const v of result.waves) {
        try {
          clearWave(v);
          if (deepWave && !v.backgroundColor()) clearWaveLayer(v.layer());
        }
        catch (_) { if (diagnostic) log("[T-Glass] Waveform backing unavailable"); }
      }
      if (deepWave) for (const root of result.waveRoots) {
        try { deepBacking(root, result.lines); }
        catch (_) { if (diagnostic) log("[T-Glass] Optional dim layer unavailable"); }
      }
      tree.push(...result.lines);
    }
    for (const h of hosts) addGlass(h.view, h.box, mode, tint, h.win, h.media);
    sweep(false);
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
  // A slider drag must not walk the view tree or rebuild the effect.
  if (enabled && !changed && next === mode && wave === fixWave && deep === deepWave && debug === diagnostic &&
      records.some(r => r.kind === "glass")) {
    try {
      for (const r of records) if (r.kind === "glass") applyTint(r, tint);
      return;
    } catch (_) { /* rebuild if an old view disappeared */ }
  }
  generation++;
  queued = dirty = false;
  source = null;
  mode = ["Liquid Glass", "Glass Lite", "Transparent"].includes(next) ? next : "Original";
  fixWave = wave;
  deepWave = deep;
  edge = nextEdge;
  diagnostic = debug;
  meterTimer();
  refresh();
}

// Let UIKit resize the background. Keep the bridge idle during the morph.
function layoutChanged(view) {
  if (busy || !enabled || mode === "Original") return;
  source = view;
  if (queued) { dirty = true; return; }
  queued = true;
  const ticket = generation;
  let attempts = 0;
  function settle() {
    if (ticket !== generation) return;
    if (dirty && ++attempts < 5) {
      dirty = false;
      after(0.12, settle);
      return;
    }
    queued = false;
    const changed = source;
    source = null;
    dirty = false;
    let discover = false;
    try {
      const win = changed && changed.window();
      discover = !!win && !windows.some(w => same(w, win)) && nameOf(win) === WINDOW;
    } catch (_) {}
    refresh(discover);
  }
  after(0.02, () => {
    if (ticket !== generation) return;
    dirty = false;
    // A new window has no styling yet. Otherwise repair only cached plates,
    // without searching the whole hierarchy during the animation.
    try {
      const win = source && source.window();
      if (win && !windows.some(w => same(w, win)) && nameOf(win) === WINDOW) refresh(true);
      else for (const r of records) {
        if (r.kind === "hidden" && r.view.isHidden() === false) r.view.setHidden_(true);
        if (!r.fx) continue;
        const bounds = r.view.bounds();
        if (bounds[2] !== r.box[2] || bounds[3] !== r.box[3]) removeEdge(r);
      }
    } catch (_) { /* always let the final pass reconcile the window */ }
    after(0.16, settle);
  });
}

function watch(name, selector) {
  try {
    return !!cls(name) && hook(name, selector, (view, orig) => {
      const result = orig();
      layoutChanged(view);
      return result;
    });
  } catch (_) { return false; }
}

onPrefs(configure);
onSwitch(on => { enabled = !!on; configure(); });
configure();
const followsLayout = watch(CONTAINER, "layoutSubviews");
watch("_SBGainMapView", "didMoveToWindow");
try {
  const controller = "SBSystemApertureController";
  if (cls(controller)) hook(controller, "systemApertureViewController:containsAnyContent:",
    (self, orig, vc, hasContent) => {
      const result = orig();
      activity = !!hasContent;
      if (edge.minimal) layoutChanged(null);
      return result;
    });
} catch (_) {}
// iOS can unhide an existing plate without resizing the island. Suppress
// only that transition for plates already identified in an aperture window.
try {
  if (cls("_SBGainMapView")) hook("_SBGainMapView", "setHidden:", (view, orig, hide) => {
    if (!hide && !busy && enabled && mode !== "Original" && findRecord(view, "hidden")) {
      const win = view.window();
      if (windows.some(w => same(w, win))) return orig(true);
    }
    return orig();
  });
} catch (_) {}
// Full SpringBoard discovery is expensive. Use it only as a recovery path.
let fallbackTicks = 0;
every(followsLayout ? 20 : 2, () => {
  if (!enabled || mode === "Original" || queued) return;
  refresh(followsLayout || ++fallbackTicks % 10 === 0);
});
