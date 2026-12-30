// T-Glass for jinsb. Work only inside an existing system aperture window.
// See README.md for references, limitations and device test steps.
const WINDOW = "SBSystemApertureWindow";
const CONTAINER = "SBSystemApertureContainerView";
const CONTENT = "_SBSystemApertureContainerViewContentView";
const TAG = 0x54474c53;
const nameOf = v => String(v.class());
// JS wrappers for one native view are not guaranteed to be identical.
const same = (a, b) => a === b || !!(a && b && a.isEqual_(b));
const records = [];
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

function material() {
  const glass = cls("UIGlassEffect");
  if (glass) {
    try {
      const effect = glass.effectWithStyle_(1); // UIGlassEffectStyleClear
      if (effect) return { effect, type: "Liquid Glass" };
    } catch (_) {}
  }
  const blur = cls("UIBlurEffect");
  const effect = blur && blur.effectWithStyle_(16); // systemUltraThinMaterialDark
  if (!effect) throw Error("No available material");
  return { effect, type: "Blur" };
}

function undo(record) {
  const v = record.view;
  if (record.kind === "glass") {
    record.overlay.removeFromSuperview();
  } else if (record.kind === "hidden") {
    v.setHidden_(false);
  } else if (same(v.backgroundColor(), record.clear)) {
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
  if (same(color, cls("UIColor").blackColor())) return true;
  return /^(?:UIExtendedGrayColorSpace 0 1|UIExtendedSRGBColorSpace 0 0 0 1)$/.test(String(color));
}

// A container can draw its own fill. Never hide it or change its alpha.
function clearFill(view) {
  let rec = findRecord(view, "fill");
  const color = view.backgroundColor();
  if (rec && same(color, rec.clear)) { rec.live = true; return; }
  if (!solidBlack(color)) return;
  if (!rec) {
    rec = { kind: "fill", view, color, clear: cls("UIColor").clearColor() };
    records.push(rec);
  }
  rec.live = true;
  view.setBackgroundColor_(rec.clear);
}

function addGlass(host, tint) {
  const box = host.bounds();
  if (!fits(box)) return;
  let rec = findRecord(host, "glass");
  if (!rec) {
    const { effect, type } = material();
    const overlay = cls("UIVisualEffectView").alloc().initWithEffect_(effect);
    if (!overlay) throw Error("Cannot create effect view");
    overlay.setTag_(TAG);
    overlay.setUserInteractionEnabled_(false);
    if (overlay.respondsToSelector_("setAccessibilityElementsHidden:")) {
      overlay.setAccessibilityElementsHidden_(true);
    }
    overlay.setAutoresizingMask_(18); // flexible width and height
    overlay.setClipsToBounds_(true);
    whenGone(overlay, "setHidden:", 1);
    rec = { kind: "glass", view: host, overlay, type };
    records.push(rec);
  }
  rec.live = true;
  const glass = rec.overlay;
  const cap = Math.min(box[2], box[3]) / 2;
  const radius = Math.min(cap, host.layer().cornerRadius() || 40);
  const geometry = box.join(",") + ":" + radius;
  if (rec.geometry !== geometry) {
    glass.setFrame_(box);
    glass.layer().setCornerRadius_(radius);
    rec.geometry = geometry;
  }
  if (rec.tint !== tint) {
    const color = cls("UIColor").colorWithWhite_alpha_(0, tint / 100);
    glass.contentView().setBackgroundColor_(color);
    rec.tint = tint;
  }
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

function inspect(win, diagnostic) {
  const parents = backgroundParents(win);
  const hosts = [], fills = [], decorations = [], lines = [];
  const plates = [];
  let budget = 80;
  function visit(view, depth, inside, background, legacy) {
    if (depth > 10 || budget-- <= 0) return false;
    const name = nameOf(view);
    if (name === "UIVisualEffectView" && view.tag() === TAG) {
      // A prior jinsb session may have left a hidden effect behind.
      if (view.isHidden() && !records.some(r => same(r.overlay, view))) view.removeFromSuperview();
      return true;
    }
    const rect = view.bounds();
    if (diagnostic) lines.push(depth + ":" + name + " " + Math.round(rect[2]) + "x" + Math.round(rect[3]));
    if (skipTree.test(name)) return false;
    const host = name === CONTAINER;
    const content = name === CONTENT;
    if (host && fits(rect)) hosts.push(view);
    if ((host || content) && fits(rect)) fills.push(view);
    if (content) return false;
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
    if (budget <= 0 || !pure) return false;
    // No positional match alone may hide a system view. Retain all content,
    // buttons, privacy indicators and unknown subtrees.
    const plain = name === "UIView" && !view.isUserInteractionEnabled();
    const blackLeaf = !subs.length && name === "UIView" && fits(rect) &&
      solidBlack(view.backgroundColor());
    if (known || parent || (blackLeaf && (inside || isBackground)) ||
        (legacy && plain && fits(rect) && !subs.length)) {
      decorations.push(view);
    } else if (blackLeaf && !inside) {
      // Some versions put the opaque plate in a separate branch behind the
      // container. Only compare it to containers visited later in paint order.
      plates.push({ view, first: hosts.length });
    }
    return true;
  }
  visit(win, 0, false, false, false);
  if (plates.length && hosts.length) {
    const inWindow = v => v.convertRect_toView_(v.bounds(), win);
    const boxes = hosts.map(inWindow);
    for (const { view, first } of plates) {
      if (first >= boxes.length) continue;
      const frame = inWindow(view);
      if (fits(frame) && boxes.some((box, i) => i >= first &&
          box.every((n, k) => Math.abs(n - frame[k]) <= 2))) decorations.push(view);
    }
  }
  return { hosts, fills, decorations, lines };
}

function refresh() {
  if (busy) return;
  busy = true;
  try {
    const mode = pref("mode") || "Liquid Glass";
    if (!enabled || !["Transparent", "Liquid Glass"].includes(mode)) {
      sweep(true);
      report("Original");
      return;
    }
    const tint = Math.max(0, Math.min(80, Number(pref("tint")) || 0));
    const diagnostic = !!pref("diagnostics");
    const windows = views(WINDOW);
    const tree = [];
    let hosts = 0;
    for (const rec of records) rec.live = false;
    for (const win of windows) {
      const result = inspect(win, diagnostic);
      tree.push(...result.lines);
      hosts += result.hosts.length;
      if (mode === "Liquid Glass") {
        if (!result.hosts.length) continue;
        for (const host of result.hosts) addGlass(host, tint);
      }
      for (const v of result.fills) clearFill(v);
      for (const v of result.decorations) hideDecoration(v);
    }
    sweep(false);
    const glass = records.find(r => r.kind === "glass");
    const count = records.filter(r => r.kind !== "glass").length;
    report((glass ? glass.type : mode) + " | windows=" + windows.length +
      " hosts=" + hosts + " backgrounds=" + count + (count ? "" : " | no background matched"));
    const layout = tree.join(" / ");
    if (diagnostic && layout !== lastTree) {
      for (let i = 0; i < tree.length; i += 6) log("[T-Glass] " + tree.slice(i, i + 6).join(" / "));
    }
    lastTree = layout;
  } catch (error) {
    sweep(true);
    report("Reverted: " + String(error).slice(0, 160));
  } finally { busy = false; }
}

onPrefs(refresh);
onSwitch(on => { enabled = !!on; refresh(); });
refresh();
every(5, refresh);
