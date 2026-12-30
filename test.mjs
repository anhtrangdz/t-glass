// Offline behavioral tests. No phone, UIKit, network or third-party scripts.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { runInNewContext } from 'node:vm';

const read = name => readFileSync(new URL(name, import.meta.url));
const [entry] = JSON.parse(read('repo.json')).packages;
const bytes = read(entry.file);
const pkg = JSON.parse(bytes);
const defaults = Object.fromEntries(pkg.prefs.filter(p => p.key).map(p => [p.key, p.default]));

test('index integrity and reproducible contents', () => {
  assert.equal(createHash('sha256').update(bytes).digest('hex'), entry.sha256);
  const { script, ...manifest } = pkg;
  assert.deepEqual(manifest, JSON.parse(read('manifest.json')));
  assert.equal(script, ['effects.js', 'tweak.js'].map(n => read(n).toString().replaceAll('\r\n', '\n')).join('\n'));
  for (const key of ['id', 'version', 'name', 'only']) assert.equal(entry[key], pkg[key]);
  assert.equal(pkg.prefs[0].options.includes(defaults.mode), true);
});

const black = { isEqual_: v => v === black, CGColor: () => 1 };
const clear = { isEqual_: v => v === clear, CGColor: () => 2 };
class View {
  constructor(type, children = []) {
    this.type = type;
    this.children = children;
    for (const child of children) child.parent = this;
    this.box = [0, 0, 122, 36];
    this.hidden = false;
    this.fill = null;
    this.corner = 0;
    this.interactive = true;
    this.opaque = true;
    this.layers = [];
    this.animations = {};
  }
  class() { return this.type; }
  call(key) { return this[key](); }
  addSublayer_(v) { this.layers.push(v); v.owner = this; }
  sublayers() { return this.layers; }
  superlayer() { return this.owner; }
  mask() { return null; }
  removeFromSuperlayer() { this.owner.layers = this.owner.layers.filter(v => v !== this); this.owner = null; }
  addAnimation_forKey_(v, key) { this.animations[key] = v; }
  removeAllAnimations() { this.animations = {}; }
  setPath_(v) { this.path = v; }
  setFillColor_(v) { this.paint = v; }
  setStrokeColor_(v) { this.ink = v; }
  setLineCap_(v) { this.cap = v; }
  setLineWidth_(v) { this.width = v; }
  setStrokeStart_(v) { this.start = v; }
  setStrokeEnd_(v) { this.end = v; }
  setOpacity_(v) { this.opacity = v; }
  respondsToSelector_(s) { return typeof this[s.replaceAll(':', '_')] === 'function'; }
  convertRect_toView_() { return this.position || this.box; }
  isEqual_(v) { return v === this; }
  bounds() { return this.box; }
  layer() { return this; }
  cornerRadius() { return this.corner; }
  setCornerRadius_(n) { this.corner = n; }
  subviews() { this.scans = (this.scans || 0) + 1; return this.children.slice(); }
  superview() { return this.parent; }
  window() { return this.parent?.window() || (this.type === 'SBSystemApertureWindow' ? this : null); }
  rootViewController() { return this.controller || null; }
  isDescendantOfView_(v) { return this.parent === v || !!this.parent?.isDescendantOfView_(v); }
  tag() { return this.id || 0; }
  setTag_(id) { this.id = id; }
  isHidden() { return this.hidden; }
  setHidden_(b) { this.hidden = b; }
  isOpaque() { return this.opaque; }
  setOpaque_(b) { this.opaque = b; }
  setBorderColor_(c) { this.stroke = c; }
  setBorderWidth_(n) { this.width = n; }
  isUserInteractionEnabled() { return this.interactive; }
  setUserInteractionEnabled_(b) { this.interactive = b; }
  setAccessibilityElementsHidden_(b) { this.axHidden = b; }
  setAutoresizingMask_(n) { this.mask = n; }
  setClipsToBounds_(b) { this.clips = b; }
  setFrame_(f) { this.frame = [...f]; }
  setBackgroundColor_(c) { this.fill = c; }
  backgroundColor() { return this.fill; }
  contentView() { return this.children[0]; }
  insertSubview_atIndex_(v, i) { this.children.splice(i, 0, v); v.parent = this; }
  removeFromSuperview() {
    if (this.parent) this.parent.children = this.parent.children.filter(v => v !== this);
    this.parent = null;
  }
}

function fixture(mode = 'Liquid Glass', opts = {}) {
  const prefs = { ...defaults, mode };
  const gain = new View('_SBGainMapView');
  const content = new View('_SBSystemApertureContainerViewContentView', [new View('UILabel')]);
  const host = new View('SBSystemApertureContainerView', [content]);
  const win = new View('SBSystemApertureWindow', [gain, host]);
  const windows = opts.empty ? [] : [win];
  const logs = [], gone = new Map();
  const queue = [], hooks = new Map();
  const session = { gain, content, host, win, windows, logs, prefs, queue, hooks, searches: 0, timers: new Map() };
  const classes = {
    SBBacklightController: opts.backlight,
    NSProcessInfo: opts.power,
    SBSystemApertureContainerView: {},
    SBSystemApertureController: {},
    CAShapeLayer: { layer: () => new View('CAShapeLayer') },
    CALayer: { layer: () => new View('CALayer') },
    UIBezierPath: { bezierPathWithRoundedRect_cornerRadius_: (box, radius) => ({
      box, radius, CGPath() { return this; }, appendPath_() { this.double = true; }
    }) },
    CABasicAnimation: { animationWithKeyPath_: key => ({
      key, setFromValue_(v) { this.from = v; }, setToValue_(v) { this.to = v; },
      setDuration_(v) { this.duration = v; }, setRepeatCount_(v) { this.repeat = v; },
      setAutoreverses_(v) { this.reverse = v; }
    }) },
    _SBGainMapView: {},
    UIView: { alloc: () => ({ initWithFrame_: () => new View('UIView') }) },
    UIColor: {
      blackColor: () => black, clearColor: () => clear,
      colorWithCGColor_: value => value === 1 ? black : clear,
      colorWithRed_green_blue_alpha_: (...rgba) => ({ CGColor: () => rgba }),
      colorWithWhite_alpha_: (w, a) => ({ w, a, CGColor: () => [w, a] })
    },
    UIGlassEffect: opts.noGlass ? null : { effectWithStyle_: n => 'glass-' + n },
    UIBlurEffect: opts.noBlur ? null : { effectWithStyle_: n => 'blur-' + n },
    UIVisualEffectView: { alloc: () => ({
      initWithEffect_(effect) {
        const view = new View('UIVisualEffectView', [new View('UIView')]);
        view.effect = effect;
        return view;
      }
    }) }
  };
  runInNewContext(pkg.script, {
    device: { width: 375, height: 667 },
    cls: n => classes[n], pref: key => prefs[key],
    views: n => {
      if (n === 'STUIStatusBar') return opts.status ? [opts.status] : [];
      session.searches++; return windows.filter(w => w.type === n);
    },
    hook: (cls, method, fn) => {
      if (opts.noHook) return false;
      hooks.set(cls + ':' + method, fn);
      return true;
    },
    after: (delay, fn) => queue.push({ delay, fn }),
    log: line => logs.push(line),
    onSwitch: fn => { session.toggle = fn; },
    onPrefs: fn => { session.change = fn; },
    every: (time, fn) => {
      if (time === 20 || time === 2) { session.interval = time; session.tick = fn; }
      session.timers.set(time, fn);
      return () => session.timers.delete(time);
    },
    whenGone: (v, method, n) => {
      assert.ok(['setHidden:', 'setOpaque:'].includes(method));
      gone.set(v, () => v[method.replace(':', '_')](!!n));
    }
  }, { timeout: 1500 });
  session.exit = () => { for (const fn of gone.values()) fn(); };
  return session;
}

test('native glass stays behind content, resizes and never accumulates', () => {
  const f = fixture();
  const overlay = f.host.children[0];
  assert.equal(overlay.effect, 'glass-1');
  assert.equal(overlay.interactive, false);
  assert.equal(overlay.axHidden, true);
  assert.equal(overlay.mask, 18);
  assert.equal(overlay.corner, 18);
  assert.equal(overlay.contentView().fill.a, 0.25);
  assert.equal(f.gain.hidden, true);
  f.host.box = [0, 0, 355, 150];
  f.host.corner = 36;
  f.prefs.tint = 50;
  f.change();
  for (let i = 0; i < 5; i++) f.tick();
  assert.equal(overlay.corner, 36);
  assert.deepEqual(overlay.frame, f.host.box);
  assert.equal(overlay.contentView().fill.a, 0.5);
  assert.deepEqual(f.host.children, [overlay, f.content]);
  assert.equal(f.content.hidden, false);
  f.exit();
  assert.equal(overlay.hidden, true);
  assert.equal(f.gain.hidden, false);
});

test('Transparent, Original and the master switch restore fills and decorations', () => {
  const f = fixture();
  f.content.fill = black;
  f.host.fill = black;
  f.prefs.mode = 'Transparent';
  f.change();
  assert.equal(f.host.children[0].type, 'UIView');
  assert.equal(f.host.children[0].fill.a, 0.25);
  assert.equal(f.host.children[1], f.content);
  assert.equal(f.host.fill, clear);
  assert.equal(f.content.fill, clear);
  assert.equal(f.gain.hidden, true);
  f.prefs.mode = 'Original';
  f.change();
  assert.equal(f.gain.hidden, false);
  assert.equal(f.host.fill, black);
  assert.equal(f.content.fill, black);
  f.prefs.mode = 'Liquid Glass';
  f.change();
  f.toggle(false);
  assert.equal(f.host.children.length, 1);
  assert.equal(f.gain.hidden, false);
  assert.equal(f.host.fill, black);
  f.toggle(true);
  assert.equal(f.gain.hidden, true);
  f.host.fill = { red: true };
  f.toggle(false);
  assert.equal(f.host.fill.red, true);
});

test('missing glass falls back to a single noninteractive tinted surface', () => {
  const f = fixture('Liquid Glass', { noGlass: true });
  const surface = f.host.children[0];
  assert.equal(surface.type, 'UIView');
  assert.equal(surface.width, 0.5);
  assert.equal(surface.interactive, false);
  assert.equal(f.gain.hidden, true);
  assert.match(f.logs.at(-1), /Glass Lite/);
});

test('no window, late window and disappearing window', () => {
  const f = fixture('Transparent', { empty: true });
  assert.match(f.logs[0], /windows=0/);
  const foreign = new View('UIWindow', [new View('_SBGainMapView')]);
  f.windows.push(foreign, f.win);
  f.tick();
  assert.equal(foreign.children[0].hidden, false);
  assert.equal(f.gain.hidden, true);
  f.windows.pop();
  f.tick();
  assert.equal(f.gain.hidden, false);
});

test('do not unhide originally hidden views or touch privacy or artwork', () => {
  const f = fixture('Original');
  f.gain.hidden = true;
  const privacy = new View('_SBSystemApertureBackgroundView', [new View('SBPrivacyIndicatorView')]);
  const artwork = new View('UIView');
  artwork.fill = black;
  f.content.insertSubview_atIndex_(artwork, 0);
  f.host.insertSubview_atIndex_(privacy, 0);
  f.prefs.mode = 'Transparent';
  f.change();
  assert.equal(privacy.hidden, false);
  assert.equal(artwork.hidden, false);
  assert.equal(artwork.fill, black);
  f.toggle(false);
  assert.equal(f.gain.hidden, true);
});

test('legacy aperture group requires a material sibling and a decorative view', () => {
  const f = fixture('Transparent');
  const front = new View('UIView');
  const group = new View('SBFTouchPassThroughView', [
    new View('UIView'), new View('UIView'), front, new View('UIView')
  ]);
  f.win.insertSubview_atIndex_(group, 0);
  front.interactive = false;
  f.tick();
  assert.equal(front.hidden, false);
  group.children[0].type = 'MTMaterialView';
  f.tick();
  assert.equal(front.hidden, true);
  front.insertSubview_atIndex_(new View('UIButton'), 0);
  f.tick();
  assert.equal(front.hidden, false);
});

test('controller backdrop must be local and free of content', () => {
  const f = fixture('Transparent');
  const plate = new View('UIView');
  f.win.controller = {
    class: () => 'SBSystemApertureViewController',
    childViewControllers: () => [], respondsToSelector_: name => name === 'containerBackgroundParent',
    call: () => plate
  };
  f.tick();
  assert.equal(plate.hidden, false);
  f.win.insertSubview_atIndex_(plate, 0);
  f.tick();
  assert.equal(plate.hidden, true);
  plate.insertSubview_atIndex_(new View('UILabel'), 0);
  f.tick();
  assert.equal(plate.hidden, false);
});

test('diagnostics log only geometry and names once per layout', () => {
  const f = fixture();
  f.host.text = 'private text';
  f.prefs.diagnostics = true;
  f.change();
  const count = f.logs.length;
  f.tick();
  assert.equal(f.logs.length, count);
  assert.match(f.logs.join(' '), /SBSystemApertureWindow 122x36/);
  assert.doesNotMatch(f.logs.join(' '), /private text/);
});

test('on a bridge error, undo changes already made', () => {
  const f = fixture();
  f.win.subviews = () => { throw Error('test'); };
  f.tick();
  assert.equal(f.gain.hidden, false);
  assert.equal(f.host.children.length, 1);
  assert.match(f.logs.at(-1), /Reverted/);
});

test('separate plate must be black, behind the host and aligned in window coordinates', () => {
  const f = fixture('Transparent');
  const behind = new View('UIView'), above = new View('UIView'), offset = new View('UIView');
  behind.fill = above.fill = offset.fill = black;
  f.win.insertSubview_atIndex_(behind, 0);
  f.win.insertSubview_atIndex_(offset, 0);
  f.win.insertSubview_atIndex_(above, 4);
  f.host.position = behind.position = above.position = [126, 8, 122, 36];
  offset.position = [150, 8, 122, 36];
  f.tick();
  assert.equal(behind.hidden, true);
  assert.equal(above.hidden, false);
  assert.equal(offset.hidden, false);
  f.host.position = [10, 8, 355, 150];
  f.tick();
  assert.equal(behind.hidden, false);
});

test('an unrecognized window layout keeps visible content in place', () => {
  const f = fixture('Original');
  f.host.type = 'UnknownSystemView';
  f.gain.type = 'UnrecognizedBackdrop';
  f.prefs.mode = 'Liquid Glass';
  f.change();
  assert.equal(f.gain.hidden, false);
  assert.equal(f.host.children.length, 1);
  assert.match(f.logs.at(-1), /no background matched/);
});

test('tint slider reuses a noninteractive surface and never rescans on drag', () => {
  for (const mode of ['Transparent', 'Glass Lite', 'Liquid Glass']) {
    const f = fixture(mode);
    const surface = f.host.children[0];
    const scans = f.win.scans;
    for (let i = 0; i < 100; i++) {
      const value = (i * 5) % 85;
      f.prefs.tint = value;
      f.change();
      const fill = mode === 'Liquid Glass' ? surface.contentView().fill : surface.fill;
      if (value === 0) assert.equal(fill, clear);
      else assert.equal(fill.a, value / 100);
      assert.equal(surface, f.host.children[0]);
      assert.equal(surface.interactive, false);
    }
    assert.equal(f.win.scans, scans);
    assert.equal(f.searches, 1);
    assert.equal(f.gain.hidden, true);
    assert.equal(f.host.children.length, 2);
  }
});

test('all modes clear a separate gain map window and a compact center plate', () => {
  const f = fixture('Original');
  const gain = new View('_SBGainMapView');
  f.windows.push(new View('SBSystemApertureWindow', [gain]));
  const center = new View('UIView');
  center.position = [26, 3, 70, 30];
  center.fill = black;
  center.interactive = false;
  f.win.insertSubview_atIndex_(center, 0);
  const old = new Map();
  for (const mode of ['Transparent', 'Glass Lite', 'Liquid Glass', 'Transparent', 'Liquid Glass']) {
    f.prefs.mode = mode;
    f.change();
    assert.equal(center.hidden, true);
    assert.equal(gain.hidden, true);
    assert.equal(f.host.children.length, 2);
    if (old.has(mode)) assert.equal(old.get(mode), f.host.children[0]);
    old.set(mode, f.host.children[0]);
  }
  f.toggle(false);
  assert.equal(gain.hidden, false);
  assert.equal(center.hidden, false);
});

test('waveform fix clears black tile, wrappers and backing only, then restores them', () => {
  for (const type of ['MRUWaveformView', 'MediaControls.WaveformView', 'MRUEqualizerView']) {
    const f = fixture('Transparent');
    const bar = new View('UIView');
    const bars = new View('UIView', [bar]);
    const wave = new View(type, [bars]);
    wave.respondsToSelector_ = key => key === 'barsContainerView';
    wave.call = () => bars;
    const tile = new View('UIView');
    tile.interactive = false;
    const wrapper = new View('UIView', [tile, wave]);
    const artwork = new View('UIImageView');
    for (const v of [bar, bars, wave, tile, wrapper, artwork]) {
      v.box = [0, 0, 24, 24];
      v.fill = black;
    }
    f.content.insertSubview_atIndex_(new View('MediaHostingView', [artwork, wrapper]), 0);
    f.tick();
    for (const v of [bars, wave, tile, wrapper]) {
      assert.equal(v.fill, clear);
      assert.equal(v.opaque, false);
      assert.equal(v.hidden, false);
    }
    assert.equal(artwork.fill, black);
    assert.equal(bar.fill, black);
    assert.equal(bar.opaque, true);
    f.prefs.wave = false;
    f.change();
    for (const v of [bars, wave, tile, wrapper]) {
      assert.equal(v.fill, black);
      assert.equal(v.opaque, true);
    }
    assert.equal(f.gain.hidden, true);
  }
});

test('gain map can be re-shown only outside an active matched window', () => {
  const f = fixture('Transparent');
  const show = f.hooks.get('_SBGainMapView:setHidden:');
  function attempt(v) { show(v, (hidden = false) => v.setHidden_(hidden), false); }
  attempt(f.gain);
  assert.equal(f.gain.hidden, true);
  const other = new View('_SBGainMapView');
  other.hidden = true;
  attempt(other);
  assert.equal(other.hidden, false);
  f.toggle(false);
  f.gain.hidden = true;
  attempt(f.gain);
  assert.equal(f.gain.hidden, false);
});

test('120 layout callbacks repair known backgrounds without scanning until settled', () => {
  const f = fixture('Transparent');
  const layout = f.hooks.get('SBSystemApertureContainerView:layoutSubviews');
  f.gain.hidden = false;
  f.host.box = [0, 0, 340, 150];
  let calls = 0;
  const before = f.win.scans;
  for (let i = 0; i < 120; i++) layout(f.host, () => { calls++; });
  assert.equal(calls, 120);
  assert.equal(f.win.scans, before);
  assert.equal(f.queue.length, 1);
  assert.equal(f.queue[0].delay, 0.02);
  f.queue.shift().fn();
  assert.equal(f.gain.hidden, true);
  assert.equal(f.win.scans, before);
  f.gain.hidden = false;
  assert.equal(f.queue[0].delay, 0.16);
  f.queue.shift().fn();
  assert.deepEqual(f.host.children[0].frame, f.host.box);
  assert.equal(f.gain.hidden, true);
  assert.equal(f.queue.length, 0);
  assert.equal(f.win.scans - before, 1);
  assert.equal(f.searches, 1);
  assert.equal(f.interval, 20);
});

test('a replaced window is discovered, stale callbacks after switch-off do nothing', () => {
  const f = fixture('Liquid Glass');
  const newHost = new View('SBSystemApertureContainerView');
  const newWin = new View('SBSystemApertureWindow', [newHost]);
  f.windows.splice(0, 1, newWin);
  const layout = f.hooks.get('SBSystemApertureContainerView:layoutSubviews');
  layout(newHost, () => {});
  f.queue.shift().fn();
  assert.equal(f.gain.hidden, false);
  assert.equal(newHost.children.length, 1);
  f.toggle(false);
  f.queue.shift().fn();
  assert.equal(newHost.children.length, 0);
  assert.equal(f.queue.length, 0);
  assert.equal(f.searches, 2);
});

test('polling fallback recovers when layout events are unavailable', () => {
  const f = fixture('Transparent', { noHook: true });
  f.gain.hidden = false;
  assert.equal(f.interval, 2);
  f.tick();
  assert.equal(f.gain.hidden, true);
  assert.equal(f.searches, 1);
  for (let i = 1; i < 10; i++) f.tick();
  assert.equal(f.searches, 2);
  f.prefs.mode = 'Original';
  f.change();
  f.tick();
  assert.equal(f.searches, 2);
  assert.equal(f.gain.hidden, false);
});

test('optional waveform accessors cannot break the main tint', () => {
  const f = fixture('Transparent');
  const wave = new View('MRUWaveformView');
  wave.respondsToSelector_ = () => true;
  wave.call = () => { throw Error('getter unavailable'); };
  wave.fill = black;
  f.content.insertSubview_atIndex_(wave, 0);
  f.tick();
  assert.equal(wave.fill, clear);
  assert.equal(f.gain.hidden, true);
  assert.equal(f.host.children[0].fill.a, 0.25);
});

test('mode change during animation cancels both pending and trailing passes', () => {
  const f = fixture('Transparent');
  const layout = f.hooks.get('SBSystemApertureContainerView:layoutSubviews');
  layout(f.host, () => {});
  f.queue.shift().fn();
  layout(f.host, () => {});
  f.prefs.mode = 'Original';
  f.change();
  const before = f.win.scans;
  f.queue.shift().fn();
  assert.equal(f.win.scans, before);
  assert.equal(f.queue.length, 0);
  assert.equal(f.host.children.length, 1);
  assert.equal(f.gain.hidden, false);
});

function select(f, style, extra = {}) {
  Object.assign(f.prefs, { edge: style }, extra);
  f.change();
  return f.host.children[0].layers[0];
}

test('nested native wave, opaque black content and dim layer restore without altering any bars', () => {
  const f = fixture('Transparent');
  const bar = new View('UIView');
  bar.fill = black;
  const wave = new View('MRUWaveformView', [bar]);
  const outer = new View('MediaControls.WaveformView', [wave]);
  const content = new View('CALayer'), dim = new View('CALayer');
  wave.contentLayer = () => content;
  wave.artworkDimLayer = () => dim;
  content.fill = 1;
  wave.addSublayer_(content);
  content.addSublayer_(dim);
  wave.box = outer.box = content.box = dim.box = [0, 0, 22, 22];
  wave.fill = black;
  f.content.insertSubview_atIndex_(outer, 0);
  f.tick();
  assert.equal(wave.fill, clear);
  assert.equal(content.fill, null);
  assert.equal(dim.hidden, true);
  assert.equal(content.hidden, false);
  assert.equal(bar.fill, black);
  assert.equal(bar.opaque, true);
  assert.equal(wave.children[0], bar);
  f.tick();
  f.prefs.deepWave = false;
  f.change();
  assert.equal(content.fill, 1);
  assert.equal(dim.hidden, false);
  assert.equal(wave.fill, clear);
  f.toggle(false);
  assert.equal(wave.fill, black);
});

test('do not hide masked layers or a sublayer that is much smaller than the waveform', () => {
  const f = fixture();
  const wave = new View('MRUWaveformView');
  const content = new View('CALayer'), dim = new View('CALayer');
  wave.contentLayer = () => content;
  wave.artworkDimLayer = () => dim;
  content.fill = 1;
  content.mask = () => new View('CALayer');
  dim.box = [0, 0, 3, 12];
  wave.addSublayer_(dim);
  f.content.insertSubview_atIndex_(wave, 0);
  f.tick();
  assert.equal(content.fill, 1);
  assert.equal(dim.hidden, false);
});

test('one native edge group, bounded stroke positions, no overlays or timers left after Off', () => {
  const f = fixture('Transparent');
  assert.equal(f.timers.size, 1);
  for (const style of ['Comet', 'Edge Light', 'Breathing', 'Rainbow Flow', 'Aurora']) {
    const root = select(f, style);
    assert.ok(root, f.logs.join(' '));
    assert.ok(root.layers.length <= 6);
    assert.equal(f.host.children[0].layers.length, 1);
    for (const part of root.layers) {
      const anim = part.animations[style === 'Breathing' ? 'tg.opacity' : 'tg.strokeEnd'];
      assert.ok(anim.repeat > 100);
      assert.ok(anim.from >= 0 && anim.to <= 1);
      assert.equal(anim.duration, style === 'Breathing' ? 2 : 4);
      if (style !== 'Breathing') assert.equal(part.path.double, true);
    }
    const scans = f.win.scans;
    f.timers.get(4)();
    assert.equal(f.win.scans, scans);
    assert.equal(f.host.children[0].layers[0], root);
  }
  select(f, 'Off');
  assert.equal(f.host.children[0].layers.length, 0);
  assert.equal(f.timers.size, 1);
});

test('Eco is static, and the edge is detached during resizing and rebuilt once', () => {
  const f = fixture();
  const root = select(f, 'Comet', { power: 'Eco' });
  assert.equal(root.layers.length, 1);
  assert.deepEqual(root.layers[0].animations, {});
  const layout = f.hooks.get('SBSystemApertureContainerView:layoutSubviews');
  f.host.box = [0, 0, 355, 170];
  layout(f.host, () => {});
  f.queue.shift().fn();
  assert.equal(f.host.children[0].layers.length, 0);
  const before = f.win.scans;
  for (let i = 0; i < 3; ++i) {
    layout(f.host, () => {});
    f.queue.shift().fn();
    assert.equal(f.win.scans, before);
  }
  f.queue.shift().fn();
  assert.equal(f.win.scans, before + 1);
  assert.equal(f.host.children[0].layers.length, 1);
  assert.deepEqual(f.host.children[0].layers[0].frame, [0, 0, 355, 170]);
  f.toggle(false);
  assert.equal(f.timers.size, 1);
});

test('expand ripple triggers only on a transition, not a periodic refresh', () => {
  const f = fixture();
  const root = select(f, 'Expand Ripple');
  assert.equal(root.layers[0].opacity, 0);
  assert.deepEqual(root.layers[0].animations, {});
  f.host.box = [0, 0, 310, 120];
  f.tick();
  const ripple = f.host.children[0].layers[0];
  assert.equal(ripple.layers[0].animations['tg.opacity'].duration, 0.48);
  f.tick();
  assert.equal(f.host.children[0].layers[0], ripple);
});

test('live meters show nothing when data is unavailable', () => {
  const f = fixture();
  for (const style of ['Music Glow', 'Music Progress', 'Charging Flow', 'Battery Ring']) {
    assert.equal(select(f, style), undefined);
    assert.equal(f.gain.hidden, true);
  }
});

test('music progress follows play, pause and seek from existing time controls', () => {
  const f = fixture();
  const view = new View('MRUNowPlayingTimeControlsView');
  const clock = new View('MRUTimeControls');
  clock.rate = () => 1;
  clock.elapsedTime = () => 50;
  clock.duration = () => 200;
  view.timeControls = () => clock;
  f.content.insertSubview_atIndex_(view, 0);
  const root = select(f, 'Music Progress');
  const progress = root.layers[1].animations['tg.strokeEnd'];
  assert.equal(progress.from, 0.25);
  assert.equal(progress.duration, 150);
  clock.rate = () => 0;
  clock.elapsedTime = () => 110;
  f.timers.get(4)();
  const paused = f.host.children[0].layers[0].layers[1];
  assert.equal(paused.end, 0.55);
  assert.deepEqual(paused.animations, {});
  clock.duration = () => NaN;
  f.timers.get(4)();
  assert.equal(f.host.children[0].layers.length, 0);
});

test('Music Tint and Glow use the existing renderer, never replace it', () => {
  const f = fixture();
  const wave = new View('MRUWaveformView');
  const data = new View('MRUWaveformData');
  data.amplitudes = () => [0.1, 0.6, 0.4];
  wave.waveformData = () => data;
  const tint = { CGColor: () => 'from-media', isEqual_: other => other === tint };
  wave.fillColor = () => tint;
  f.content.insertSubview_atIndex_(wave, 0);
  const fx = select(f, 'Music Glow', { accent: 'Music Tint', wave: false });
  assert.equal(fx.layers[0].ink, 'from-media');
  assert.equal(fx.layers[0].opacity, 0.2 + 0.8 * 0.6);
  data.amplitudes = () => [1];
  assert.equal(f.queue[0].delay, 0.4);
  f.queue.shift().fn();
  assert.equal(fx.layers[0].opacity, 1);
  data.amplitudes = () => [];
  f.queue.shift().fn();
  assert.equal(f.queue.length, 0);
  assert.equal(f.host.children[0].layers.length, 0);
  assert.equal(f.content.children[0], wave);
  assert.equal(wave.opaque, true);
});

test('battery and charging reflect the actual status and stop on disconnect', () => {
  const status = new View('STUIStatusBar'), data = new View('Data'), battery = new View('Battery');
  status.currentData = () => data;
  data.mainBatteryEntry = () => battery;
  battery.capacity = () => 59;
  battery.state = () => 1;
  const f = fixture('Transparent', { status });
  assert.equal(select(f, 'Battery Ring').layers[1].end, 0.59);
  assert.equal(select(f, 'Charging Flow').layers.length, 2);
  battery.state = () => 0;
  f.timers.get(4)();
  assert.equal(f.host.children[0].layers.length, 0);
});

test('minimal mode hides only our own decoration when the system confirms empty', () => {
  const f = fixture();
  select(f, 'Comet', { minimal: true });
  const change = f.hooks.get('SBSystemApertureController:systemApertureViewController:containsAnyContent:');
  for (const active of [false, true]) {
    change(null, () => {}, null, active);
    while (f.queue.length) f.queue.shift().fn();
    assert.equal(f.host.children[0].hidden, !active);
    assert.equal(f.host.hidden, false);
    assert.equal(f.content.hidden, false);
  }
});

test('low power and screen-off stop motion, wake resumes without additional scans', () => {
  const power = new View('NSProcessInfo'), backlight = new View('SBBacklightController');
  power.processInfo = () => power;
  power.isLowPowerModeEnabled = () => true;
  backlight.sharedInstance = () => backlight;
  backlight.screenIsOn = () => true;
  const f = fixture('Transparent', { power, backlight });
  const eco = select(f, 'Comet');
  const scans = f.win.scans;
  assert.equal(eco.layers.length, 1);
  assert.deepEqual(eco.layers[0].animations, {});
  backlight.screenIsOn = () => false;
  f.timers.get(4)();
  assert.equal(f.host.children[0].layers.length, 0);
  power.isLowPowerModeEnabled = () => false;
  backlight.screenIsOn = () => true;
  f.timers.get(4)();
  assert.equal(f.host.children[0].layers[0].layers.length, 4);
  assert.equal(f.win.scans, scans);
});
