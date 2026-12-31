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
  animationForKey_(key) { return this.animations[key]; }
  removeAnimationForKey_(key) { delete this.animations[key]; }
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
  borderColor() { return this.stroke ?? null; }
  borderWidth() { return this.width ?? 0; }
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
  if (opts.rounded) {
    host.corner = 18;
    host.width = opts.borderWidth ?? 0;
    host.fill = black;
  }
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
    SBSystemApertureWindow: {},
    SBSystemApertureViewController: {},
    _SBSystemApertureContainerViewContentView: {},
    _SBSystemApertureMagiciansCurtainView: {},
    _SBSystemApertureGainMapView: {},
    _SBSystemApertureBackgroundView: {},
    _SBSystemApertureContainerBackgroundView: {},
    CALayer: { layer: () => ({
      setBorderColor_(c) { this.c = c; },
      valueForKey_(key) {
        assert.equal(key, 'borderColor');
        return opts.unboxed ? 123 : { class: () => 'CGColor', rgba: this.c };
      }
    }) },
    CAKeyframeAnimation: opts.noAnimation ? null : { animationWithKeyPath_: key => ({
      key, setValues_(values) { this.values = Array.from(values); },
      setDuration_(v) { this.duration = v; }, setRepeatCount_(v) { this.repeat = v; }
    }) },
    _SBGainMapView: {},
    UIView: { alloc: () => ({ initWithFrame_: () => new View('UIView') }) },
    UIColor: {
      blackColor: () => black, clearColor: () => clear,
      colorWithCGColor_: value => value === 1 ? black : clear,
      colorWithRed_green_blue_alpha_: (...rgba) => ({ CGColor: () => rgba }),
      colorWithWhite_alpha_: (w, a) => ({
        w, a, CGColor: () => [w, a], isEqual_: other => other?.w === w && other?.a === a,
        toString: () => 'UIExtendedGrayColorSpace ' + w + ' ' + a
      })
    },
    UIGlassEffect: opts.noGlass ? null : { effectWithStyle_: n => 'glass-' + n },
    UIVisualEffectView: { alloc: () => ({
      initWithEffect_(effect) {
        const view = new View('UIVisualEffectView', [new View('UIView')]);
        view.effect = effect;
        return view;
      }
    }) }
  };
  runInNewContext(pkg.script, {
    Date: { now: () => session.time || 0 },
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
  assert.equal(surface.width, 1);
  assert.equal(surface.stroke[3], 0.85);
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
  Object.assign(f.prefs, { rim: style }, extra);
  f.change();
  return f.host.children[0];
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

const motionStyles = ['Nhịp thở', 'Nhịp đôi', 'RGB', 'Cực quang', 'Gợn sóng'];
const animation = surface => surface.animations['tglass.rim'];

test('five effects plus static and disabled have their own key for 0.3 upgrades', () => {
  assert.deepEqual(pkg.prefs.find(p => p.key === 'rim').options, ['Tắt', 'Tĩnh', ...motionStyles]);
  assert.equal(defaults.rim, 'Tĩnh');
  assert.equal(defaults.mode, 'Glass Lite');
  assert.equal(pkg.prefs.some(p => p.key === 'edge'), false);
  const f = fixture('Glass Lite');
  const surface = select(f, undefined, { edge: 'Off', power: 'Eco', accent: 'Violet' });
  assert.equal(surface.width, defaults.line);
  assert.equal(surface.stroke[0], 183 / 255);
  assert.equal(f.timers.size, 1);
});

test('color, width and opacity directly style the same flat border on all backgrounds', () => {
  for (const mode of ['Transparent', 'Glass Lite', 'Liquid Glass']) {
    const f = fixture(mode);
    const surface = f.host.children[0], before = f.win.scans;
    select(f, 'Tĩnh', { accent: 'Red', strength: 60, line: 2 });
    assert.deepEqual(surface.stroke, [1, 66/255, 65/255, 0.6]);
    assert.equal(surface.width, 2);
    const colors = new Set();
    for (const accent of pkg.prefs.find(p => p.key === 'accent').options) {
      select(f, 'Tĩnh', { accent });
      colors.add(String(surface.stroke));
    }
    assert.equal(colors.size, 9); // Music Tint without a player uses Ice
    for (let i = 0; i < 100; ++i) {
      select(f, 'Tĩnh', { line: ((i % 6) + 1) / 2, strength: 10 + 5 * (i % 19) });
      assert.equal(surface.width, f.prefs.line);
      assert.equal(surface.stroke[3], f.prefs.strength / 100);
    }
    assert.equal(f.win.scans, before);
    assert.equal(f.searches, 1);
    assert.equal(surface.layers.length, 0);
    assert.equal(surface, f.host.children[0]);
    select(f, 'Tắt');
    assert.equal(surface.width, 0);
    assert.equal(surface.interactive, false);
  }
});

test('all five animations target the existing surface, never its content or a second border', () => {
  const f = fixture('Glass Lite');
  const surface = f.host.children[0];
  surface.animations.system = {};
  for (const style of motionStyles) {
    select(f, style, { seconds: 6, line: 1.5, accent: 'Rose' });
    assert.equal(surface, f.host.children[0]);
    assert.deepEqual(Object.keys(surface.animations), ['system', 'tglass.rim']);
    assert.equal(surface.layers.length, 0);
    assert.equal(surface.width, 1.5);
    const anim = animation(surface);
    const ripple = style === 'Gợn sóng';
    assert.equal(anim.duration, ripple ? 0.6 : 6);
    assert.equal(!!anim.repeat, !ripple);
    if (style === 'Nhịp đôi' || ripple) {
      assert.equal(anim.key, 'borderWidth');
      assert.ok(anim.values.every(v => v > 0));
      assert.equal(anim.values.at(-1), 1.5);
      assert.ok(Math.max(...anim.values) > 1.5);
    } else {
      assert.equal(anim.key, 'borderColor');
      assert.deepEqual(anim.values[0].rgba, surface.stroke);
      assert.deepEqual(anim.values.at(-1).rgba, surface.stroke);
      assert.ok(new Set(anim.values.map(v => String(v.rgba))).size >= 3);
    }
    f.timers.get(4)();
    assert.equal(animation(surface), anim);
    assert.equal(f.searches, 1);
    assert.equal(f.queue.length, 0);
  }
  select(f, 'Tĩnh');
  assert.deepEqual(Object.keys(surface.animations), ['system']);
  assert.equal(f.timers.size, 1);
  assert.equal(f.content.layers.length, 0);
});

test('animation compatibility path changes real border values without rescanning', () => {
  for (const style of motionStyles) {
    const f = fixture('Glass Lite', { noAnimation: true });
    const v = select(f, style);
    const start = JSON.stringify([v.stroke, v.width]);
    const scans = f.win.scans;
    assert.equal(f.queue.length, 1);
    const seen = new Set([start]);
    for (let i = 0; i < 12 && f.queue.length; ++i) {
      f.time = (i+1) * 125;
      const pending = f.queue.shift();
      assert.equal(pending.delay, 0.125);
      pending.fn();
      seen.add(JSON.stringify([v.stroke, v.width]));
    }
    assert.ok(seen.size > 2, style);
    assert.equal(f.win.scans, scans);
    assert.equal(f.searches, 1);
    select(f, 'Tắt');
    while (f.queue.length) f.queue.shift().fn();
    assert.equal(v.width, 0);
    assert.equal(f.timers.size, 1);
  }
});

test('raw color references and missing native animations both activate fallback', () => {
  const f = fixture('Transparent', { unboxed: true });
  const surface = select(f, 'RGB');
  assert.equal(animation(surface), undefined);
  assert.equal(f.queue.length, 1);
  f.toggle(false);
  f.queue.length = 0; // jinsb cancels timers on switch-off
  f.toggle(true);
  assert.equal(f.queue.length, 1);
  const other = fixture('Transparent');
  const v = select(other, 'Nhịp đôi');
  v.removeAnimationForKey_('tglass.rim');
  other.timers.get(4)();
  assert.equal(other.queue.length, 1);
});

test('continuous resize preserves the border and rebuilds only the one-shot ripple', () => {
  for (const style of ['Nhịp thở', 'Gợn sóng']) {
    const f = fixture('Glass Lite');
    const v = select(f, style);
    const before = f.win.scans, first = animation(v);
    const layout = f.hooks.get('SBSystemApertureContainerView:layoutSubviews');
    f.host.box = [0, 0, 340, 122];
    layout(f.host, () => {});
    f.queue.shift().fn();
    for (let i = 0; i < 3; ++i) {
      layout(f.host, () => {});
      f.queue.shift().fn();
      assert.equal(f.win.scans, before);
      assert.equal(v.width, 1);
      assert.equal(animation(v), first);
    }
    f.queue.shift().fn();
    assert.equal(f.win.scans, before + 1);
    assert.equal(animation(v) === first, style !== 'Gợn sóng');
    const second = animation(v);
    f.tick();
    assert.equal(animation(v), second);
    f.toggle(false);
    assert.equal(animation(v), undefined);
    assert.equal(f.host.children.length, 1);
    assert.equal(f.timers.size, 1);
  }
});

test('Music Tint follows supplied color, falls back to Ice and leaves waveform intact', () => {
  const f = fixture();
  const wave = new View('MRUWaveformView');
  const tint = { isEqual_: other => other === tint,
    colorWithAlphaComponent_: a => ({ CGColor: () => ['music', a] }) };
  wave.fillColor = () => tint;
  f.content.insertSubview_atIndex_(wave, 0);
  const v = select(f, 'Tĩnh', { accent: 'Music Tint', wave: false });
  assert.deepEqual(v.stroke, ['music', 0.85]);
  wave.fillColor = () => null;
  f.timers.get(4)();
  assert.equal(v.stroke[0], 105/255);
  assert.equal(wave.opaque, true);
  assert.equal(f.content.children[0], wave);
});

test('minimal mode hides only our own decoration when the system confirms empty', () => {
  const f = fixture();
  select(f, 'Nhịp đôi', { minimal: true });
  const change = f.hooks.get('SBSystemApertureController:systemApertureViewController:containsAnyContent:');
  for (const active of [false, true]) {
    change(null, () => {}, null, active);
    while (f.queue.length) f.queue.shift().fn();
    assert.equal(f.host.children[0].hidden, !active);
    assert.equal(!!animation(f.host.children[0]), active);
    assert.equal(f.host.hidden, false);
    assert.equal(f.content.hidden, false);
  }
});

test('low power and screen-off stop motion but retain border color', () => {
  const power = new View('NSProcessInfo'), backlight = new View('SBBacklightController');
  power.processInfo = () => power;
  power.isLowPowerModeEnabled = () => true;
  backlight.sharedInstance = () => backlight;
  backlight.screenIsOn = () => true;
  const f = fixture('Transparent', { power, backlight });
  const surface = select(f, 'Nhịp thở', { accent: 'Red' });
  const scans = f.win.scans;
  assert.equal(surface.stroke[0], 1);
  assert.deepEqual(surface.animations, {});
  backlight.screenIsOn = () => false;
  power.isLowPowerModeEnabled = () => false;
  f.timers.get(4)();
  assert.equal(animation(surface), undefined);
  backlight.screenIsOn = () => true;
  f.timers.get(4)();
  assert.equal(animation(surface).key, 'borderColor');
  assert.equal(f.win.scans, scans);
});

test('100 animated slider events apply immediately but queue only one animation rebuild', () => {
  const f = fixture('Glass Lite');
  const surface = select(f, 'RGB');
  const before = f.win.scans;
  for (let i = 0; i < 100; i++) {
    const strength = 10 + 5 * (i % 19);
    select(f, 'RGB', { strength });
    assert.equal(surface.stroke[3], strength / 100);
    assert.equal(animation(surface), undefined);
    assert.equal(f.queue.length, 1);
  }
  f.queue.shift().fn();
  f.queue.shift().fn();
  assert.equal(animation(surface).key, 'borderColor');
  assert.equal(f.queue.length, 0);
  assert.equal(f.win.scans, before);
  assert.equal(f.searches, 1);
});

test('changing style or disabling during a drag cannot restore a previous animation', () => {
  const f = fixture();
  const surface = select(f, 'Nhịp đôi');
  select(f, 'Nhịp đôi', { line: 2 });
  select(f, 'Tĩnh');
  f.queue.shift().fn();
  assert.equal(animation(surface), undefined);
  select(f, 'RGB');
  select(f, 'RGB', { seconds: 6 });
  f.toggle(false);
  f.queue.shift().fn();
  assert.equal(animation(surface), undefined);
  assert.equal(f.host.children.length, 1);
});

const curtainName = '_SBSystemApertureMagiciansCurtainView';
function setActivity(f, playing, original = () => {}, vc = null) {
  return f.hooks.get('SBSystemApertureController:systemApertureViewController:containsAnyContent:')(
    null, original, vc, playing
  );
}
function drain(f) {
  let turns = 0;
  while (f.queue.length) {
    assert.ok(++turns < 20, 'transition should settle without continuous polling');
    f.queue.shift().fn();
  }
}

test('player to idle and back clears black in the same callback, before any timer', () => {
  for (const mode of ['Glass Lite', 'Transparent', 'Liquid Glass']) {
    const f = fixture(mode);
    const surface = select(f, 'Cực quang', { wave: false, minimal: false });
    const originalAnimation = animation(surface);
    const album = new View('UIImageView');
    album.fill = black;
    f.content.insertSubview_atIndex_(album, 0);
    const curtain = new View(curtainName);
    f.win.insertSubview_atIndex_(curtain, 0);
    for (const active of [true, false, true, false, true]) {
      const before = f.searches, mediaScans = f.content.scans;
      const ret = setActivity(f, active, () => {
        f.host.fill = f.content.fill = black;
        curtain.hidden = f.gain.hidden = false;
        return 'original result';
      });
      assert.equal(ret, 'original result');
      assert.equal(f.host.fill, clear);
      assert.equal(f.content.fill, clear);
      assert.equal(f.gain.hidden, true);
      assert.equal(curtain.hidden, true);
      assert.equal(f.searches, before);
      assert.equal(f.content.scans, mediaScans);
      assert.equal(album.fill, black);
      assert.equal(f.host.children[0], surface);
      assert.equal(animation(surface), originalAnimation);
      drain(f);
      assert.equal(f.searches, before + 1);
      assert.equal(animation(surface), originalAnimation);
    }
    f.toggle(false);
    assert.equal(curtain.hidden, false);
    assert.equal(f.content.fill, black);
    assert.equal(f.host.fill, black);
  }
});

test('rapid tap, back and tap coalesce discovery but each switch clears its new plate', () => {
  const f = fixture('Glass Lite');
  const before = f.searches;
  for (let i = 0; i < 12; i++) {
    const plate = new View('UIView');
    plate.interactive = false;
    plate.fill = black;
    f.win.insertSubview_atIndex_(plate, 0);
    f.host.fill = black;
    setActivity(f, !!(i % 2));
    assert.equal(plate.hidden, true);
    assert.equal(f.host.fill, clear);
    assert.equal(f.queue.length, 1);
    plate.removeFromSuperview();
  }
  drain(f);
  assert.equal(f.searches, before + 1);
  assert.equal(f.host.children.length, 2);
  assert.equal(f.interval, 20);
});

test('new window is protected before window discovery and after a stale layout callback', () => {
  const f = fixture('Transparent');
  const newContent = new View(f.content.type), newHost = new View(f.host.type, [newContent]);
  const newWin = new View(f.win.type, [new View(curtainName), newHost]);
  newHost.fill = newContent.fill = black;
  const controller = new View('SBSystemApertureViewController');
  controller.viewIfLoaded = () => newHost;
  f.windows.splice(0, 1, newWin);
  setActivity(f, false, () => {}, controller);
  assert.equal(newHost.fill, clear);
  assert.equal(newContent.fill, clear);
  assert.equal(newWin.children[0].hidden, true);
  f.hooks.get(f.host.type + ':layoutSubviews')(f.host, () => {});
  drain(f);
  assert.equal(newHost.children.length, 2);
  assert.equal(f.gain.hidden, false);
  assert.equal(f.host.children.length, 1);
});

test('a hidden or newly attached black curtain cannot flash and controls remain untouched', () => {
  const f = fixture('Glass Lite');
  for (const type of [curtainName, '_SBGainMapView', '_SBSystemApertureGainMapView', '_SBSystemApertureBackgroundView']) {
    const moved = f.hooks.get(type + ':didMoveToWindow');
    const show = f.hooks.get(type + ':setHidden:');
    const plate = new View(type);
    f.win.insertSubview_atIndex_(plate, 0);
    moved(plate, () => {});
    assert.equal(plate.hidden, true);
    const hidden = new View(type);
    hidden.hidden = true;
    f.win.insertSubview_atIndex_(hidden, 0);
    show(hidden, (value = false) => hidden.setHidden_(value), false);
    assert.equal(hidden.hidden, true);
    for (const child of ['SBPrivacyIndicatorView', 'UIButton', 'UIImageView', 'UnknownWidget']) {
      const mixed = new View(type, [new View(child)]);
      f.win.insertSubview_atIndex_(mixed, 0);
      moved(mixed, () => {});
      show(mixed, (value = false) => mixed.setHidden_(value), false);
      assert.equal(mixed.hidden, false);
    }
    const foreign = new View(type);
    new View('UIWindow', [foreign]);
    moved(foreign, () => {});
    show(foreign, (value = false) => foreign.setHidden_(value), false);
    assert.equal(foreign.hidden, false);
    drain(f);
    assert.equal(plate.hidden, true);
    assert.equal(hidden.hidden, true);
  }
  f.toggle(false);
  for (const view of f.win.children) assert.equal(view.hidden, false);
});

test('layout-free repaints of a black or fading black container are suppressed in both directions', () => {
  const f = fixture();
  const faded = { isEqual_: v => v === faded, toString: () => 'UIExtendedSRGBColorSpace 0 0 0 0.45' };
  const red = { isEqual_: v => v === red, toString: () => 'UIExtendedSRGBColorSpace 1 0 0 1' };
  for (const view of [f.host, f.content]) {
    const setter = f.hooks.get(view.type + ':setBackgroundColor:');
    const foreign = new View(view.type);
    new View('UIWindow', [foreign]);
    for (const color of [black, faded, red, null, black]) {
      setter(view, (v = color) => view.setBackgroundColor_(v), color);
      assert.equal(view.fill, color === black || color === faded ? clear : color);
      setter(foreign, (v = color) => foreign.setBackgroundColor_(v), color);
      assert.equal(foreign.fill, color);
    }
  }
  assert.equal(f.queue.length, 0);
  f.prefs.mode = 'Original';
  f.change();
  assert.equal(f.host.fill, black);
  assert.equal(f.content.fill, black);
  const setter = f.hooks.get(f.host.type + ':setBackgroundColor:');
  setter(f.host, (v = faded) => f.host.setBackgroundColor_(v), faded);
  assert.equal(f.host.fill, faded);
});

test('only the black presentation fade is removed, independent layer colors restore on disable', () => {
  const f = fixture();
  const backing = new View('CALayer');
  backing.fill = 1;
  backing.presentationLayer = () => ({ backgroundColor: () => 1 });
  backing.animations = { backgroundColor: {}, position: {}, bounds: {}, opacity: {} };
  f.content.layer = () => backing;
  setActivity(f, false);
  assert.equal(backing.fill, null);
  assert.deepEqual(Object.keys(backing.animations), ['position', 'bounds', 'opacity']);
  backing.animations.backgroundColor = {};
  backing.presentationLayer = () => ({ backgroundColor: () => 2 });
  setActivity(f, true);
  assert.ok(backing.animations.backgroundColor);
  f.toggle(false);
  drain(f);
  assert.equal(backing.fill, 1);
  assert.equal(f.gain.hidden, false);
});

test('a centered plate survives a missing host, but stops matching after it moves', () => {
  const f = fixture('Transparent');
  const plate = new View('UIView');
  plate.fill = black;
  plate.interactive = false;
  f.win.insertSubview_atIndex_(plate, 0);
  f.tick();
  assert.equal(plate.hidden, true);
  f.host.removeFromSuperview();
  plate.hidden = false;
  plate.position = [16, 3, 90, 30];
  setActivity(f, false);
  assert.equal(plate.hidden, true);
  drain(f);
  assert.equal(plate.hidden, true);
  plate.position = [120, 3, 90, 30];
  f.tick();
  assert.equal(plate.hidden, false);
});

test('the outgoing player does not turn black while its window is still fading out', () => {
  const f = fixture('Glass Lite');
  const incoming = new View(f.host.type);
  const win = new View(f.win.type, [incoming]);
  f.host.fill = incoming.fill = black;
  f.windows.splice(0, 1, win);
  f.hooks.get(f.win.type + ':setHidden:')(win, () => {}, false);
  assert.equal(incoming.fill, clear);
  assert.equal(f.host.fill, clear);
  f.queue.shift().fn();
  assert.equal(incoming.fill, clear);
  assert.equal(f.gain.hidden, true);
  assert.equal(f.host.fill, clear);
  drain(f);
  assert.equal(f.gain.hidden, false);
  assert.equal(f.host.fill, black);
  assert.equal(incoming.fill, clear);
  assert.equal(incoming.children.length, 1);
});

test('late attachment, delayed window enumeration and a repaint after settlement', () => {
  const f = fixture('Glass Lite');
  setActivity(f, false);
  const incoming = new View(f.host.type);
  const win = new View(f.win.type, [incoming]);
  const attach = f.hooks.get(incoming.type + ':didMoveToWindow');
  attach(incoming, () => { incoming.fill = black; });
  assert.equal(incoming.fill, clear);
  f.queue.shift().fn(); // the arriving window has not been listed yet
  assert.equal(incoming.fill, clear);
  f.windows.splice(0, 1, win);
  const content = new View(f.content.type);
  incoming.insertSubview_atIndex_(content, 0);
  f.hooks.get(content.type + ':didMoveToWindow')(content, () => { content.fill = black; });
  assert.equal(content.fill, clear);
  drain(f);
  assert.equal(incoming.children.length, 2);
  const setter = f.hooks.get(content.type + ':setBackgroundColor:');
  setter(content, () => { content.fill = black; }, black); // bridge ignores replacement argument
  assert.equal(content.fill, clear);
  setter(content, () => { content.fill = clear; }, clear);
  f.toggle(false);
  assert.equal(content.fill, clear);
  assert.equal(incoming.fill, black);
});

test('late view appearance alone is sufficient even when the activity callback is missing', () => {
  const f = fixture('Transparent');
  const vc = new View('SBSystemApertureViewController');
  vc.viewIfLoaded = () => f.host;
  for (const selector of ['viewWillAppear:', 'viewDidAppear:']) {
    f.hooks.get(vc.type + ':' + selector)(vc, () => { f.host.fill = black; });
    assert.equal(f.host.fill, clear);
    drain(f);
  }
  const plate = new View(curtainName);
  f.win.insertSubview_atIndex_(plate, 0);
  f.hooks.get(curtainName + ':setHidden:')(plate, () => { plate.hidden = false; }, false);
  assert.equal(plate.hidden, true);
  assert.equal(f.searches, 1);
});

function withAlpha(view, alpha = 1) {
  view.opacity = alpha;
  view.alpha = () => view.opacity;
  view.setAlpha_ = value => { view.opacity = value; };
  return view;
}

test('a rounded Island uses its real layer with no extra views, frames, transforms or corner writes', () => {
  for (const mode of ['Glass Lite', 'Transparent']) {
    const f = fixture(mode, { rounded: true });
    const host = f.host;
    assert.match(f.logs[0], /native=1/);
    assert.deepEqual(host.children, [f.content]);
    assert.equal(host.fill.a, 0.25);
    assert.equal(host.width, 1);
    const geometry = { bounds: {}, position: {}, transform: {}, cornerRadius: {}, opacity: {} };
    Object.assign(host.animations, geometry);
    const scans = f.win.scans;
    select(f, 'Nhịp thở', { accent: 'Mint', line: 1.5, strength: 90 });
    const fx = animation(host);
    assert.equal(fx.key, 'borderColor');
    const layout = f.hooks.get(host.type + ':layoutSubviews');
    let calls = 0;
    for (let i = 0; i < 240; ++i) {
      const radius = 18 + (i % 21);
      const box = [0, 0, 122 + (i % 170), radius * 2 + (i % 50)];
      layout(host, () => { host.corner = radius; host.box = box; calls++; });
      assert.equal(host.frame, undefined);
      assert.equal(host.corner, radius);
      assert.equal(host.hidden, false);
      assert.equal(animation(host), fx);
    }
    assert.equal(calls, 240);
    assert.equal(f.win.scans, scans);
    assert.equal(f.queue.length, 1);
    drain(f);
    assert.equal(f.win.scans, scans + 1);
    assert.equal(animation(host), fx);
    assert.equal(host.layers.length, 0);
    assert.deepEqual(host.children, [f.content]);
    f.toggle(false);
    assert.deepEqual(host.animations, geometry);
    assert.equal(host.fill, black);
    assert.equal(host.width, 0);
    assert.equal(host.stroke, null);
    assert.equal(host.parent, f.win);
    assert.deepEqual(host.children, [f.content]);
  }
});

test('native background and all five effects survive rapid player and idle transitions', () => {
  const f = fixture('Glass Lite', { rounded: true });
  const { host, content } = f;
  const setter = f.hooks.get(host.type + ':setBackgroundColor:');
  for (const style of motionStyles) {
    select(f, style, { tint: 30, line: 1, strength: 100 });
    const fx = animation(host);
    assert.ok(fx);
    for (const active of [true, false, true, false]) {
      const ret = setActivity(f, active, () => {
        setter(host, (value = black) => host.setBackgroundColor_(value), black);
        assert.equal(host.fill.a, 0.3);
        content.fill = black;
        return 23;
      });
      assert.equal(ret, 23);
      assert.equal(host.fill.a, 0.3);
      assert.equal(content.fill, clear);
      assert.equal(animation(host), fx);
      assert.deepEqual(host.children, [content]);
    }
    drain(f);
    assert.equal(animation(host), fx);
  }
  f.prefs.mode = 'Original';
  f.change();
  assert.equal(host.fill, black);
  assert.equal(content.fill, black);
  assert.equal(host.width, 0);
});

test('hide when empty clears only our tint and border, never the actual Island', () => {
  const f = fixture('Transparent', { rounded: true });
  select(f, 'RGB', { minimal: true, tint: 45 });
  for (const active of [false, true, false]) {
    setActivity(f, active);
    drain(f);
    assert.equal(f.host.fill === clear, !active);
    assert.equal(f.host.width, active ? 1 : 0);
    assert.equal(f.host.hidden, false);
    assert.equal(f.host.interactive, true);
    assert.equal(f.content.hidden, false);
    assert.equal(!!animation(f.host), active);
  }
  select(f, 'Tĩnh', { minimal: false, tint: 0 });
  assert.equal(f.host.width, 1);
  assert.equal(f.host.fill, clear);
  f.toggle(false);
  assert.equal(f.host.fill, black);
});

test('native mode changes preserve the system fill and reuse at most one blur view', () => {
  const f = fixture('Glass Lite', { rounded: true });
  const host = f.host;
  let blur;
  for (let i = 0; i < 9; ++i) {
    for (const mode of ['Transparent', 'Liquid Glass', 'Glass Lite']) {
      f.prefs.mode = mode;
      f.prefs.tint = i * 5;
      f.change();
      if (mode === 'Liquid Glass') {
        assert.equal(host.children.length, 2);
        assert.equal(host.fill, clear);
        assert.equal(host.width, 0);
        blur ??= host.children[0];
        assert.equal(host.children[0], blur);
      } else {
        assert.deepEqual(host.children, [f.content]);
        assert.equal(host.fill.a ?? 0, i * 5 / 100);
        assert.equal(host.width, 1);
      }
    }
  }
  f.toggle(false);
  assert.equal(host.fill, black);
  assert.equal(host.width, 0);
  assert.equal(host.parent, f.win);
});

test('never take over an existing system rim and never overwrite a later nonblack tint on undo', () => {
  const f = fixture('Transparent', { rounded: true, borderWidth: 2 });
  assert.equal(f.host.width, 2);
  assert.equal(f.host.children.length, 2);
  f.toggle(false);
  assert.equal(f.host.width, 2);
  const g = fixture('Transparent', { rounded: true });
  const red = { isEqual_: v => v === red };
  g.host.fill = red;
  g.tick();
  g.toggle(false);
  assert.equal(g.host.fill, red);
});

test('mute the real background parent, including materials added later, not the player or its controls', () => {
  const f = fixture('Glass Lite', { rounded: true });
  const bg = withAlpha(new View('UIView', [new View('MTMaterialView')]), 0.75);
  bg.animations = { opacity: {}, transform: {}, bounds: {} };
  const vc = new View('SBSystemApertureViewController');
  vc.viewIfLoaded = () => f.host;
  vc.containerBackgroundParent = () => bg;
  f.win.insertSubview_atIndex_(bg, 0);
  setActivity(f, false, () => {}, vc);
  assert.equal(bg.alpha(), 0);
  assert.equal(bg.hidden, false);
  assert.deepEqual(Object.keys(bg.animations), ['transform', 'bounds']);
  const late = new View('_UIVisualEffectBackdropView');
  late.fill = black;
  bg.insertSubview_atIndex_(late, 0);
  drain(f);
  assert.equal(bg.alpha(), 0);
  assert.equal(late.fill, black);
  assert.equal(f.host.hidden, false);
  assert.equal(f.content.hidden, false);
  setActivity(f, true, () => { bg.opacity = 0.9; }, vc);
  assert.equal(bg.alpha(), 0);
  drain(f);
  f.toggle(false);
  assert.equal(bg.alpha(), 0.9);
});

test('a structural material group is isolated even without a background getter', () => {
  const f = fixture('Transparent');
  const group = withAlpha(new View('SBFTouchPassThroughView', [
    new View('MTMaterialView', [new View('_UIBackdropView')]), new View('_SBSystemApertureGainMapView')
  ]));
  f.win.insertSubview_atIndex_(group, 0);
  f.tick();
  assert.equal(group.alpha(), 0);
  group.insertSubview_atIndex_(new View('SBPrivacyIndicatorView'), 0);
  f.tick();
  assert.equal(group.alpha(), 1);
  assert.equal(group.hidden, false);
  assert.equal(group.children[0].hidden, false);
});

test('a controller with a mixed subtree cannot dim music, privacy, captures or arbitrary content', () => {
  for (const type of ['UIImageView', 'SBPrivacyIndicatorView', 'UIButton', 'MRUWaveformView',
    'SBSystemApertureContainerView', 'UnknownContent', 'CameraIndicatorView', 'SnapshotView']) {
    const f = fixture('Transparent');
    const parent = withAlpha(new View('UIView', [new View('MTMaterialView'), new View(type)]));
    const vc = new View('SBSystemApertureViewController');
    vc.containerBackgroundParent = () => parent;
    vc.viewIfLoaded = () => f.host;
    f.win.insertSubview_atIndex_(parent, 0);
    setActivity(f, false, () => {}, vc);
    drain(f);
    assert.equal(parent.alpha(), 1);
    assert.equal(parent.hidden, false);
  }
});

test('only a black container shadow is muted and restored; geometry and artwork shadows are unchanged', () => {
  for (const color of [1, 2]) {
    const f = fixture('Glass Lite', { rounded: true });
    for (const v of [f.host, f.content]) {
      v.shadow = 0.7;
      v.shadowOpacity = () => v.shadow;
      v.shadowColor = () => color;
      v.setShadowOpacity_ = opacity => { v.shadow = opacity; };
      v.animations = { shadowOpacity: {}, bounds: {}, position: {} };
    }
    setActivity(f, false);
    assert.equal(f.host.shadow, color === 1 ? 0 : 0.7);
    assert.equal(f.content.shadow, 0.7);
    assert.ok(f.host.animations.bounds && f.host.animations.position);
    assert.equal(!!f.host.animations.shadowOpacity, color !== 1);
    drain(f);
    f.toggle(false);
    assert.equal(f.host.shadow, 0.7);
  }
});

test('outgoing window stays transparent beyond initial layout, then releases all old state', () => {
  const f = fixture('Transparent', { rounded: true });
  select(f, 'RGB', { tint: 0 });
  const incoming = new View(f.host.type);
  incoming.corner = 18;
  incoming.fill = black;
  const win = new View(f.win.type, [incoming]);
  f.windows.splice(0, 1, win);
  f.hooks.get(f.win.type + ':setHidden:')(win, () => {}, false);
  f.queue.shift().fn();
  f.queue.shift().fn();
  assert.equal(f.host.fill, clear);
  assert.equal(f.gain.hidden, true);
  assert.equal(f.host.opaque, false);
  assert.equal(incoming.fill, clear);
  assert.equal(incoming.opaque, false);
  const searches = f.searches, before = win.scans;
  let elapsed = 0;
  while (f.queue.length) {
    const { delay, fn } = f.queue.shift();
    elapsed += delay;
    fn();
    if (elapsed < 1.6) assert.equal(f.host.fill, clear);
  }
  assert.ok(elapsed >= 1.8 && elapsed <= 2.1);
  assert.equal(win.scans, before);
  assert.equal(f.searches, searches);
  assert.equal(f.host.fill, black);
  assert.equal(f.gain.hidden, false);
  assert.equal(f.host.opaque, true);
  assert.equal(animation(f.host), undefined);
  assert.equal(incoming.fill, clear);
  f.toggle(false);
  assert.equal(incoming.fill, black);
  assert.equal(incoming.opaque, true);
});

test('delayed repaint in a layer alone is corrected without re-scanning the player', () => {
  const f = fixture('Original');
  const backing = new View('CALayer');
  backing.corner = 18;
  backing.fill = 1;
  f.host.layer = () => backing;
  f.prefs.mode = 'Transparent';
  f.prefs.tint = 0;
  f.change();
  assert.equal(f.host.fill, clear);
  assert.equal(backing.fill, null);
  setActivity(f, false);
  f.queue.shift().fn();
  f.queue.shift().fn();
  const before = f.win.scans;
  backing.fill = 1;
  f.queue.shift().fn();
  assert.equal(backing.fill, 2);
  assert.equal(f.host.fill, clear);
  drain(f);
  assert.equal(f.win.scans, before);
  f.toggle(false);
  assert.equal(backing.fill, 1);
});

test('switching off mid-transition invalidates the entire repair chain', () => {
  const f = fixture('Glass Lite', { rounded: true });
  setActivity(f, false);
  f.queue.shift().fn();
  f.queue.shift().fn();
  assert.ok(f.queue.length > 0);
  f.toggle(false);
  const searches = f.searches;
  drain(f);
  assert.equal(f.host.fill, black);
  assert.equal(f.host.width, 0);
  assert.equal(f.host.opaque, true);
  assert.equal(f.gain.hidden, false);
  assert.equal(f.searches, searches);
  assert.deepEqual(f.host.children, [f.content]);
});

test('Liquid Glass uses the supplied UIKit corner configuration and never writes the host geometry', () => {
  const f = fixture('Liquid Glass', { rounded: true });
  const shape = {}, glass = f.host.children[0];
  f.host.cornerConfiguration = () => shape;
  glass.setCornerConfiguration_ = config => { glass.config = config; };
  f.host.box = [0, 0, 346, 150];
  f.host.corner = 36;
  f.tick();
  assert.equal(glass.config, shape);
  assert.equal(glass.mask, 18);
  assert.equal(f.host.corner, 36);
  assert.equal(f.host.frame, undefined);
  assert.equal(f.host.hidden, false);
  assert.equal(f.host.interactive, true);
  f.toggle(false);
  assert.equal(f.host.fill, black);
});

test('a host that switches between flat and rounded layouts never has two visible tints', () => {
  const f = fixture('Glass Lite', { rounded: true });
  for (const radius of [0, 18, 0, 22, 0, 20]) {
    f.host.corner = radius;
    f.tick();
    assert.equal(f.host.corner, radius);
    if (radius) {
      assert.equal(f.host.fill.a, 0.25);
      assert.deepEqual(f.host.children, [f.content]);
    } else {
      assert.equal(f.host.fill, clear);
      assert.equal(f.host.children.length, 2);
      assert.equal(f.host.children[0].fill.a, 0.25);
    }
  }
  f.toggle(false);
  assert.equal(f.host.fill, black);
});

test('late unhide of a matched plate is corrected only while its position and contents are unchanged', () => {
  const f = fixture('Transparent');
  const center = new View('UIView');
  center.fill = black;
  center.interactive = false;
  center.position = [16, 3, 90, 30];
  f.win.insertSubview_atIndex_(center, 0);
  setActivity(f, false);
  f.queue.shift().fn();
  f.queue.shift().fn();
  assert.equal(center.hidden, true);
  center.hidden = false;
  f.queue.shift().fn();
  assert.equal(center.hidden, true);
  center.hidden = false;
  center.position = [130, 3, 90, 30];
  f.queue.shift().fn();
  assert.equal(center.hidden, false);
  center.position = [16, 3, 90, 30];
  center.insertSubview_atIndex_(new View('UIImageView'), 0);
  drain(f);
  assert.equal(center.hidden, false);
});
