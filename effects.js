// Animate only border properties. System layout, opacity and masks are untouched.
const ANIMATION = "tglass.rim";
const styles = ["Tắt", "Tĩnh", "Nhịp thở", "Nhịp đôi", "RGB", "Cực quang", "Gợn sóng"];
const palette = {
  Ice: [105, 226, 255], White: [255, 255, 255], Mint: [60, 247, 175],
  Blue: [56, 125, 255], Violet: [183, 122, 255], Rose: [255, 93, 174],
  Red: [255, 66, 65], Peach: [255, 150, 108], Gold: [255, 212, 72]
};
let edge = {}, activity = null, cancelStatus = null;
let processInfo, lightController, sampleLayer;
let fallbackTicket = null;
let drag = null;

function readUI(obj, key) {
  try { if (obj && obj.respondsToSelector_(key)) return obj.call(key); } catch (_) {}
  return null;
}
function displayOn() {
  try {
    if (lightController===undefined) lightController=readUI(cls("SBBacklightController"),"sharedInstance");
    const state=readUI(lightController,"screenIsOn") ?? readUI(lightController,"isScreenOn");
    return state==null || !!state;
  } catch (_) { return true; }
}

function options(mode) {
  const key = {"Transparent":"rimTransparent","Glass Lite":"rimLite","Liquid Glass":"rimLiquid"}[mode];
  const override = key && pref(key);
  const style = styles.includes(override) ? override : pref("rim"), color = pref("accent");
  function number(key, lo, hi, fallback) {
    const n = Number(pref(key) ?? fallback);
    return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback;
  }
  return {
    style: styles.includes(style) ? style : "Tĩnh",
    color: color === "Music Tint" || Object.prototype.hasOwnProperty.call(palette, color) ? color : "Ice",
    width: number("line", 0.5, 3, 1),
    alpha: number("strength", 10, 100, 85) / 100,
    seconds: number("seconds", 2, 10, 4), minimal: !!pref("minimal")
  };
}

function rgb(name, alpha) {
  const [r, g, b] = palette[name] || palette.Ice;
  return Color.colorWithRed_green_blue_alpha_(r / 255, g / 255, b / 255, alpha);
}

function musicTint(media) {
  if (edge.color !== "Music Tint" || edge.style === "Tắt") return null;
  try {
    const catalog = readUI(media.art, "catalog") || readUI(readUI(media.art, "artwork"), "catalog");
    const color = readUI(media.wave, "fillColor") || readUI(readUI(catalog, "imageAttachments"), "textColor");
    if (color && !solidBlack(color) && !same(color, clear)) return color;
  } catch (_) {}
  return null;
}

function borderColor(music, strength) {
  const alpha = edge.alpha * strength;
  if (music) {
    try { return music.colorWithAlphaComponent_(alpha); } catch (_) {}
  }
  return rgb(edge.color, alpha);
}

function removeEdge(rec) {
  const fx = rec.fx;
  rec.fx = null;
  if (fx && fx.native) {
    try { fx.layer.removeAnimationForKey_(ANIMATION); } catch (_) {}
  }
}

// The color setter takes a CGColorRef. Keyframe arrays instead need color
// objects. Read back this public property on a detached sample layer only.
// Never hand Core Animation an array of numeric pointer values.
function boxedColor(color) {
  if (!sampleLayer) sampleLayer = cls("CALayer").layer();
  sampleLayer.setBorderColor_(color.CGColor());
  const boxed = sampleLayer.valueForKey_("borderColor");
  if (!boxed || typeof boxed !== "object" ||
      !/^(CGColor|__NSCFType|__NSCFColor)$/.test(nameOf(boxed))) throw Error("unboxed color");
  return boxed;
}

function motion(fx) {
  const w = fx.width;
  switch (edge.style) {
    case "Nhịp thở":
      return { levels: [1, 0.82, 0.48, 0.22, 0.48, 0.82, 1] };
    case "Nhịp đôi":
      return { widths: [w, Math.min(4.5, w * 1.95), w, Math.min(3.8, w * 1.55), w, w, w, w, w, w, w, w, w] };
    case "RGB":
      return { colors: [edge.color, "Red", "Gold", "Mint", "Blue", "Violet", "Rose", edge.color] };
    case "Cực quang":
      return { colors: [edge.color, "Mint", "Violet", "Blue", edge.color], levels: [1, 0.55, 1, 0.55, 1] };
    case "Gợn sóng":
      return { widths: [w, Math.min(4.5, w * 2.4), w * 1.25, w * 0.8, w], once: true };
  }
}

function sample(fx, pos) {
  const { widths, colors, levels } = fx.motion;
  const a = Math.floor(pos), t = pos - a;
  const blend = arr => t ? arr[a] * (1 - t) + arr[a + 1] * t : arr[a];
  if (widths) return blend(widths);
  const alpha = levels ? blend(levels) : 1;
  if (!colors) return borderColor(fx.music, alpha);
  if (!t) {
    if (a === 0 || a === colors.length - 1) return fx.color;
    return rgb(colors[a], alpha * edge.alpha);
  }
  const p = palette[colors[a]] || palette.Ice, q = palette[colors[a + 1]] || palette.Ice;
  const components = p.map((v, i) => (v * (1 - t) + q[i] * t) / 255);
  return Color.colorWithRed_green_blue_alpha_(...components, alpha * edge.alpha);
}

function nativeMotion(fx) {
  const m = fx.motion;
  const anim = cls("CAKeyframeAnimation").animationWithKeyPath_(m.widths ? "borderWidth" : "borderColor");
  anim.setValues_(m.widths || (m.colors || m.levels).map((_, i) => boxedColor(sample(fx, i))));
  anim.setDuration_(fx.duration);
  if (!m.once) anim.setRepeatCount_(1000000);
  fx.layer.addAnimation_forKey_(anim, ANIMATION);
  fx.native = true;
}

// Compatibility path for bridges that cannot marshal Core Animation values.
// One shared, capped timer, no view lookups, no display-link or audio sampling.
function fallbackStep(fx, now) {
  const { colors, widths, levels, once } = fx.motion;
  const phase = (now - fx.start) / (1000 * fx.duration);
  if (once && phase >= 1) {
    fx.layer.setBorderWidth_(fx.width);
    fx.fallback = false;
    return;
  }
  const frames = colors || widths || levels;
  const pos = (phase - Math.floor(phase)) * (frames.length - 1);
  if (widths) {
    fx.layer.setBorderWidth_(sample(fx, pos));
  } else {
    // Cache a small, finite palette for the fallback, including alpha ramps.
    const slot = Math.round(pos * 5);
    if (fx.slot === slot) return;
    fx.slot = slot;
    if (!fx.steps[slot]) fx.steps[slot] = sample(fx, slot / 5);
    fx.layer.setBorderColor_(fx.steps[slot].CGColor());
  }
}

function runFallback() {
  if (sleeping || fallbackTicket?.generation === generation || !records.some(r => r.live && r.fx?.fallback)) return;
  const ticket = { generation, at: Date.now() };
  fallbackTicket = ticket;
  after(0.125, () => {
    if (fallbackTicket !== ticket || generation !== ticket.generation) return;
    fallbackTicket = null;
    if (sleeping || !islandEnabled()) return;
    if (!busy) {
      const now = Date.now();
      for (const r of records) {
        if (!r.live || !r.fx?.fallback) continue;
        try { fallbackStep(r.fx, now); }
        catch (_) { r.fx.fallback = false; }
      }
    }
    runFallback();
  });
}

// Original borrows a border on a layer that iOS already rounds.
// Keep the original CGColor alive as a UIColor through layer replacement.
function restoreRim(rec) {
  removeEdge(rec);
  const saved = rec.systemRim;
  if (!saved) return;
  rec.systemRim = null;
  saved.layer.setBorderColor_(saved.color ? saved.color.CGColor() : null);
  saved.layer.setBorderWidth_(saved.width);
}

function nativeRimLayer(rec) {
  const host = rec.view, layer = host.layer();
  if (layer.cornerRadius()>0) return layer;
  // Some builds round the native content or its background instead.
  for (const v of host.subviews() || []) {
    const name=nameOf(v);
    if ((name!==CONTENT && !/^_?SBSystemAperture(?:Container)?BackgroundView$/.test(name)) || v.isHidden()) continue;
    const inner=v.layer();
    if (inner.cornerRadius()<=0) continue;
    const frame=v.convertRect_toView_(v.bounds(),host);
    if (frame.every((n,i)=>Math.abs(n-rec.box[i])<=1)) return inner;
  }
  return null;
}

function renderBorder(rec, pause) {
  const hidden = edge.minimal && activity === false;
  if (!!rec.minimal !== hidden) {
    if (rec.direct) updateNative(rec);
    rec.minimal = hidden;
  }
  let layer;
  if (rec.originalRim) {
    layer=rec.covered || hidden || edge.style==="Tắt" ? null : nativeRimLayer(rec);
    if (rec.systemRim && !same(rec.systemRim.layer,layer)) restoreRim(rec);
    if (!layer) return;
    if (!rec.systemRim) {
      const cg=layer.borderColor();
      rec.systemRim={layer,width:layer.borderWidth(),color:cg ? Color.colorWithCGColor_(cg) : null};
    }
  } else {
    if (!rec.overlay) return;
    if (!!rec.overlay.isHidden() !== hidden) rec.overlay.setHidden_(hidden);
    layer=rec.overlay.layer();
  }
  const expanded = rec.box[3] > 64;
  const ripple = edge.style === "Gợn sóng";
  const moving = !pause && !hidden && !["Tắt", "Tĩnh"].includes(edge.style) &&
    !rec.win.isHidden() && !rec.view.isHidden();
  const music = musicTint(rec.media);
  const key = [edge.style, edge.width, edge.color, edge.alpha, edge.seconds, moving,
    hidden, ripple && expanded].join("|");
  const old = rec.fx;
  if (old && key === old.key && same(music, old.music) && same(layer, old.layer)) {
    // UIKit may have reset a surface without changing our preference key.
    const current=layer.borderColor();
    const reset=rec.originalRim && current && !old.fallback &&
      !same(Color.colorWithCGColor_(current),old.color);
    if (!old.fallback && (layer.borderWidth() !== old.width || !current || reset)) {
      layer.setBorderColor_(old.color.CGColor());
      layer.setBorderWidth_(old.width);
      readUI(rec.overlay, "setNeedsDisplay");
    }
    if (old.native && !old.motion.once && old.layer.respondsToSelector_("animationForKey:")) {
      if (old.layer.animationForKey_(ANIMATION)) old.retried=false;
      else {
        // A window transfer can discard keyframes even on a working native
        // bridge. Retry once before paying for continuous script callbacks.
        old.native=false;
        if (!old.retried) {
          old.retried=true;
          try { nativeMotion(old); } catch (_) {}
        }
        old.fallback=!old.native;
      }
    }
    return;
  }
  removeEdge(rec);
  const width = hidden || edge.style === "Tắt" ? 0 : edge.width;
  const color = borderColor(music, 1);
  // Always commit the real model border first, including with motion disabled.
  layer.setBorderColor_(color.CGColor());
  layer.setBorderWidth_(width);
  readUI(rec.overlay, "setNeedsDisplay");
  const fx = { layer, key, color, width, music };
  rec.fx = fx;
  if (!moving) return;
  fx.motion = motion(fx);
  fx.duration = fx.motion.once ? 0.6 : edge.seconds;
  fx.start = Date.now();
  fx.steps = [];
  try { nativeMotion(fx); }
  catch (_) { fx.fallback = true; }
  if (diagnostic) log("[T-Glass] " + edge.style + (fx.native ? " · Core Animation" : " · direct"));
}

function paintEdges() {
  const previous=busy;
  busy=true;
  try {
    if (mode==="Original") syncOriginal();
    paintCurrentEdges();
  } finally { busy=previous; }
}

function paintCurrentEdges() {
  let pause = !!drag && drag.generation === generation;
  if (!pause && !["Tắt", "Tĩnh"].includes(edge.style)) {
    try {
      if (processInfo === undefined) processInfo = readUI(cls("NSProcessInfo"), "processInfo");
      pause = !displayOn() || !!readUI(processInfo, "isLowPowerModeEnabled") ||
        Number(readUI(processInfo,"thermalState"))>=2;
    } catch (_) {}
  }
  for (const rec of records) {
    if (rec.kind !== "glass") continue;
    try { renderBorder(rec, pause); }
    catch (_) {
      if (!rec.failed) log("[T-Glass] Border unavailable");
      rec.failed = true;
    }
  }
  runFallback();
}

// Update the model border on every slider step, but install keyframes just
// once at the end of a drag. Never queue one delayed job per slider step.
function editBorder(next) {
  const animated = !["Tắt", "Tĩnh"].includes(next.style);
  const sliding = animated && edge.style === next.style && edge.color === next.color &&
    (edge.width !== next.width || edge.alpha !== next.alpha || edge.seconds !== next.seconds);
  edge = next;
  borderTimer();
  if (sliding && (!drag || drag.generation !== generation)) {
    const ticket = { generation, adjusting: false };
    drag = ticket;
    function finish() {
      if (ticket !== drag || ticket.generation !== generation) return;
      if (ticket.adjusting) { ticket.adjusting = false; after(0.1, finish); return; }
      drag = null;
      paintEdges();
    }
    after(0.1, finish);
  } else if (sliding) drag.adjusting = true;
  else drag = null;
  paintEdges();
}

function borderTimer() {
  const active = enabled && edge.style !== "Tắt" &&
    (edge.style !== "Tĩnh" || edge.color === "Music Tint");
  if (!active) {
    if (cancelStatus) cancelStatus();
    cancelStatus = null;
    return;
  }
  if (!cancelStatus) cancelStatus = every(4, () => {
    if (!busy && !sleeping && islandEnabled()) paintEdges();
  });
}
