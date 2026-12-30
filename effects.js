// T-Glass perimeter effects. All motion is performed by Core Animation.
// There is no JS drawing loop. Only the selected live meter samples UI state.
let edge = { style: "Off", minimal: false };
let activity = null, statusBar = null, cancelMeter = null, glowTicket = -1;
let lightController, processInfo;
const palette = {
  Ice: [118, 220, 255], White: [255, 255, 255], Violet: [185, 151, 255],
  Mint: [92, 246, 183], Peach: [255, 165, 133], Rose: [255, 109, 180],
  Gold: [255, 212, 100], Blue: [92, 135, 255]
};
function rgb(name) {
  const [r, g, b] = palette[name] || palette.Ice;
  return Color.colorWithRed_green_blue_alpha_(r / 255, g / 255, b / 255, 1);
}

// Optional getters vary by system release. Do not probe missing keys via KVC.
function readUI(obj, key) {
  try { if (obj && obj.respondsToSelector_(key)) return obj.call(key); } catch (_) {}
  return null;
}

function options() {
  return {
    style: pref("edge") || "Off", eco: pref("power") === "Eco",
    color: pref("accent") || "Ice", minimal: !!pref("minimal"),
    width: Math.max(0.5, Math.min(2, Number(pref("line")) || 1)),
    seconds: Math.max(2, Math.min(10, Number(pref("seconds")) || 4))
  };
}

function timeSource(media) {
  const direct = readUI(media.time, "timeControls");
  if (direct) return direct;
  let item = media.wave;
  for (let i = 0; item && i < 5; i++) {
    item = readUI(item, "nextResponder");
    if (!item || !/WaveformViewController|NowPlayingViewController/.test(nameOf(item))) continue;
    const ctrl = readUI(item, "controller");
    const player = readUI(ctrl, "nowPlayingController") || ctrl;
    const clock = readUI(readUI(player, "metadataController"), "timeControls");
    if (clock) return clock;
  }
  return null;
}

function meterValue(media) {
  if (edge.style === "Music Progress") {
    const clock = timeSource(media);
    const duration = readUI(clock, "duration");
    let elapsed = readUI(clock, "elapsedTime");
    if (clock && clock.respondsToSelector_("elapsedTimeForDate:")) {
      const now = readUI(cls("NSDate"), "date");
      if (now) elapsed = clock.elapsedTimeForDate_(now);
    }
    if (!Number.isFinite(duration) || !Number.isFinite(elapsed) || duration <= 0 ||
        elapsed < 0 || elapsed > duration || duration > 86400) return null;
    const rate = readUI(clock, "rate");
    return { value: elapsed / duration, rate: rate > 0 && rate <= 8 ? rate / duration : 0 };
  }
  if (edge.style === "Music Glow") {
    const values = readUI(readUI(media.wave, "waveformData"), "amplitudes");
    if (!Array.isArray(values) || !values.length) return null;
    const valid = values.slice(0, 32).filter(Number.isFinite);
    if (!valid.length) return null;
    return { value: Math.min(1, Math.max(0, ...valid)) };
  }
  if (edge.style === "Battery Ring" || edge.style === "Charging Flow") {
    // Reuse the status bar's reading. Never enable device-wide battery monitoring.
    if (!statusBar) statusBar = views("STUIStatusBar")[0];
    const data = readUI(statusBar, "currentData") || readUI(statusBar, "currentAggregatedData");
    const battery = readUI(data, "mainBatteryEntry");
    const level = readUI(battery, "capacity"), state = readUI(battery, "state");
    if (!Number.isFinite(level) || level < 0 || level > 100) { statusBar = null; return null; }
    if (edge.style === "Charging Flow" && state !== 1) return null;
    return { value: level / 100 };
  }
  return {};
}

function mediaTint(media) {
  if (edge.color !== "Music Tint" || ["Rainbow Flow", "Aurora", "Charging Flow"].includes(edge.style)) return null;
  const catalog = readUI(media.art, "catalog") || readUI(readUI(media.art, "artwork"), "catalog");
  const tint = readUI(media.wave, "fillColor") || readUI(readUI(catalog, "imageAttachments"), "textColor");
  return tint && !solidBlack(tint) && !same(tint, clear) ? tint : null;
}

function animate(layer, key, start, end, seconds, repeat, reverse) {
  const anim = cls("CABasicAnimation").animationWithKeyPath_(key);
  anim.setFromValue_(start);
  anim.setToValue_(end);
  anim.setDuration_(seconds);
  if (repeat) anim.setRepeatCount_(1000000);
  if (reverse) anim.setAutoreverses_(true);
  const timing = cls("CAMediaTimingFunction");
  if (timing) anim.setTimingFunction_(timing.functionWithName_(reverse ? "easeInEaseOut" : "linear"));
  layer.addAnimation_forKey_(anim, "tg." + key);
}

function removeEdge(rec) {
  if (!rec.fx) return;
  const fx = rec.fx;
  rec.fx = null;
  fx.root.removeFromSuperlayer();
  for (const part of fx.parts) part.removeAllAnimations();
}

function buildEdge(rec, key, tintColor, moving, reading, expanded) {
  const [,, w, h] = rec.box, inset = edge.width / 2 + 0.5;
  const rect = [inset, inset, w - 2 * inset, h - 2 * inset];
  const radius = Math.max(0, rec.radius - inset);
  const Path = cls("UIBezierPath"), Shape = cls("CAShapeLayer");
  const path = Path.bezierPathWithRoundedRect_cornerRadius_(rect, radius);
  const root = cls("CALayer").layer();
  root.setFrame_([0, 0, w, h]);
  const parts = [];
  function stroke(color, from, to, opacity, width = edge.width) {
    const layer = Shape.layer();
    layer.setFrame_([0, 0, w, h]);
    layer.setPath_(path.CGPath());
    layer.setFillColor_(clear.CGColor());
    layer.setStrokeColor_(color.CGColor());
    layer.setLineCap_("round");
    layer.setLineWidth_(width);
    layer.setStrokeStart_(from);
    layer.setStrokeEnd_(to);
    layer.setOpacity_(opacity);
    root.addSublayer_(layer);
    parts.push(layer);
    return layer;
  }
  const color = tintColor || rgb(edge.style === "Charging Flow" ? "Mint" : edge.color);
  const style = edge.style;
  if (style === "Battery Ring" || style === "Music Progress") {
    stroke(color, 0, 1, 0.16);
    const running = moving && reading.rate > 0 && reading.value < 1;
    const ring = stroke(color, 0, running ? 1 : reading.value, 0.98);
    if (running) animate(ring, "strokeEnd", reading.value, 1, (1 - reading.value) / reading.rate);
  } else if (!moving) {
    stroke(color, 0, 1, 0.7);
  } else if (style === "Breathing" || style === "Music Glow") {
    const ring = stroke(color, 0, 1, style === "Music Glow" ? 0.2 + 0.8 * reading.value : 0.3);
    if (style === "Breathing") animate(ring, "opacity", 0.25, 1, edge.seconds / 2, true, true);
  } else if (style === "Expand Ripple") {
    const ring = stroke(color, 0, 1, 0);
    if (rec.expanded != null && rec.expanded !== expanded) {
      animate(ring, "lineWidth", edge.width * 4, edge.width, 0.48);
      animate(ring, "opacity", 0.95, 0, 0.48);
    }
  } else {
    // Two copies of the same closed path let a stroke cross the seam continuously.
    path.appendPath_(Path.bezierPathWithRoundedRect_cornerRadius_(rect, radius));
    function arc(c, a, b, opacity, width) {
      const part = stroke(c, a / 2, b / 2, opacity, width);
      animate(part, "strokeStart", a / 2, (a + 1) / 2, edge.seconds, true);
      animate(part, "strokeEnd", b / 2, (b + 1) / 2, edge.seconds, true);
    }
    if (style === "Rainbow Flow" || style === "Aurora") {
      const colors = style === "Aurora" ? ["Mint", "Ice", "Violet"] : ["Rose", "Gold", "Mint", "Ice", "Blue", "Violet"];
      colors.forEach((name, i) => arc(rgb(name), i / colors.length, (i + 1) / colors.length,
        style === "Aurora" ? [0.48, 0.92, 0.65][i] : 0.9));
    } else if (style === "Comet") {
      arc(color, 0, 0.09, 0.18);
      arc(color, 0.09, 0.145, 0.42);
      arc(color, 0.145, 0.18, 0.78);
      arc(rgb("White"), 0.18, 0.188, 1, edge.width + 0.65);
    } else {
      arc(color, 0, 0.24, 0.95);
      if (style === "Charging Flow") arc(color, 0.5, 0.74, 0.95);
    }
  }
  rec.overlay.layer().addSublayer_(root);
  rec.fx = { root, parts, key, moving, tintColor, value: reading.value, rate: reading.rate, stamp: Date.now() };
}

function updateEdge(rec, lowPower, refreshColor) {
  const hidden = edge.minimal && activity === false;
  if (!!rec.minimal !== hidden) {
    rec.overlay.setHidden_(hidden);
    rec.minimal = hidden;
  }
  const expanded = rec.box[3] > 64;
  const moving = !edge.eco && !lowPower;
  if (hidden || edge.style === "Off" || rec.win.isHidden() || rec.view.isHidden()) {
    removeEdge(rec);
    rec.expanded = expanded;
    return;
  }
  const reading = meterValue(rec.media);
  if (!reading) {
    removeEdge(rec);
    if (diagnostic && !rec.noData) log("[T-Glass] No live data for " + edge.style);
    rec.noData = true;
    return;
  }
  rec.noData = false;
  const key = [rec.geometry, edge.style, edge.color, edge.seconds, edge.width, moving].join("|");
  const old = rec.fx;
  const color = refreshColor || !old ? mediaTint(rec.media) : old.tintColor;
  if (old && key === old.key && same(color, old.tintColor)) {
    if (edge.style === "Music Glow") {
      if (moving && Math.abs(old.value - reading.value) > 0.04) {
        old.parts[0].setOpacity_(0.2 + 0.8 * reading.value);
        old.value = reading.value;
      }
      return;
    }
    if (edge.style === "Music Progress") {
      const predicted = old.value + (moving ? old.rate * (Date.now() - old.stamp) / 1000 : 0);
      if (reading.rate === old.rate && Math.abs(predicted - reading.value) < 0.005) return;
    } else if (edge.style !== "Battery Ring" || reading.value === old.value) return;
  }
  removeEdge(rec);
  buildEdge(rec, key, color, moving, reading, expanded);
  rec.expanded = expanded;
}

function paintEdges(refreshColor = true) {
  if (edge.style === "Off" && !edge.minimal && !records.some(r => r.fx || r.minimal)) return;
  if (refreshColor && edge.style !== "Off") {
    if (lightController === undefined) lightController = readUI(cls("SBBacklightController"), "sharedInstance");
    if (processInfo === undefined) processInfo = readUI(cls("NSProcessInfo"), "processInfo");
    if ((readUI(lightController, "screenIsOn") ?? readUI(lightController, "isScreenOn")) === false) {
      for (const r of records) if (r.fx) removeEdge(r);
      return;
    }
  }
  const low = edge.eco || (refreshColor && !!readUI(processInfo, "isLowPowerModeEnabled"));
  for (const rec of records) {
    if (rec.kind !== "glass") continue;
    try { updateEdge(rec, low, refreshColor); }
    catch (_) {
      removeEdge(rec);
      if (!rec.failed) log("[T-Glass] Edge unavailable: " + edge.style);
      rec.failed = true;
    }
  }
  scheduleGlow();
}

// Keep the faster check alive only while there is a native, visible waveform.
function scheduleGlow() {
  if (edge.style !== "Music Glow" || glowTicket === generation ||
      !records.some(r => r.fx && r.fx.moving)) return;
  const ticket = generation;
  glowTicket = ticket;
  after(0.4, () => {
    if (generation !== ticket) return;
    glowTicket = -1;
    if (!enabled || busy || queued || !records.some(r => r.fx && r.fx.moving)) return;
    paintEdges(false);
  });
}

function meterTimer() {
  if (!["Battery Ring", "Charging Flow"].includes(edge.style)) statusBar = null;
  if (!enabled || mode === "Original" || edge.style === "Off") {
    if (cancelMeter) cancelMeter();
    cancelMeter = statusBar = null;
    return;
  }
  if (cancelMeter) return;
  cancelMeter = every(4, () => {
    if (busy || queued || !enabled || mode === "Original") return;
    paintEdges();
  });
}
