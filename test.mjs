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
  clipsToBounds() { return this.clips; }
  setNeedsDisplay() { this.displays = (this.displays || 0) + 1; }
  setFrame_(f) { this.frame = [...f]; this.frameWrites = (this.frameWrites || 0) + 1; }
  setBackgroundColor_(c) { this.paintLog?.push(c); this.fill = c; }
  backgroundColor() { return this.fill; }
  contentView() { return this.children[0]; }
  insertSubview_atIndex_(v, i) { this.children.splice(i, 0, v); v.parent = this; }
  removeFromSuperview() {
    if (this.parent) this.parent.children = this.parent.children.filter(v => v !== this);
    this.parent = null;
  }
}

function fixture(mode = 'Liquid Glass', opts = {}) {
  const prefs = { ...defaults, mode, ...opts.prefs };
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
  const session = { gain, content, host, win, windows, logs, prefs, queue, hooks, searches: 0, timers: new Map(), created:0 };
  const classes = {
    SBBacklightController: opts.backlight,
    NSProcessInfo: opts.power,
    SBSystemApertureContainerView: {},
    SBSystemApertureController: {},
    SBSystemApertureWindow: {},
    SBSystemApertureViewController: {accessInstanceVariablesDirectly:()=>!!opts.directFields},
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
    UIView: { alloc: () => ({ initWithFrame_: () => { session.created++; return new View('UIView'); } }) },
    UIColor: {
      blackColor: () => black, clearColor: () => clear,
      colorWithCGColor_: value => value === 1 ? black : value?.CGColor ? value :
        Array.isArray(value) && value.length===2 ? classes.UIColor.colorWithWhite_alpha_(...value) : clear,
      colorWithRed_green_blue_alpha_: (...rgba) => ({ CGColor: () => rgba }),
      colorWithWhite_alpha_: (w, a) => ({
        w, a, CGColor: () => [w, a], isEqual_: other => other?.w === w && other?.a === a,
        toString: () => 'UIExtendedGrayColorSpace ' + w + ' ' + a
      })
    },
    UICornerConfiguration: opts.capsules ? {
      respondsToSelector_: s => s === 'capsuleConfigurationWithMaximumRadius:',
      capsuleConfigurationWithMaximumRadius_: max => ({ cap: max })
    } : null,
    UIGlassEffect: opts.noGlass ? null : { effectWithStyle_: n => 'glass-' + n },
    UIVisualEffectView: { alloc: () => ({
      initWithEffect_(effect) {
        session.created++;
        const view = new View('UIVisualEffectView', [new View('UIView')]);
        view.effect = effect;
        if (opts.capsules) {
          view.cornerConfiguration = () => view.config;
          view.setCornerConfiguration_ = config => { view.config = config; };
        }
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
    after: (delay, fn) => queue.push({ delay, fn, at:(session.time || 0)+Math.round(delay*1000) }),
    log: line => logs.push(line),
    onSwitch: fn => { session.toggle = fn; },
    onPrefs: fn => { session.change = fn; },
    every: (time, fn) => {
      if (time === 1) {
        session.interval = time;
        // Advance to the next regular layout check, or only the local watchdog.
        session.tick = (seconds = opts.noHook ? 2 : 20) => {
          for (let i = 0; i < seconds; ++i) {
            session.time = (session.time || 0) + 1000;
            fn();
          }
        };
      }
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

test('healthy glass uses its own window, skips pet artwork and reattaches a lost surface without a tap',()=>{
  const f=fixture();
  const pet=new View('UIView',[new View('UIImageView')]);
  pet.id=0x54504554;
  f.win.insertSubview_atIndex_(pet,0);
  f.tick(60);
  assert.equal(f.searches,1);
  assert.equal(pet.scans||0,0);
  const glass=f.host.children[0];
  glass.removeFromSuperview();
  f.tick(1);
  assert.equal(f.host.children[0].effect,'glass-1');
  assert.equal(f.host.children.length,2);
  assert.equal(pet.parent,f.win);
});
test('sleep stops discovery and wake moves glass to the replacement immediately',()=>{
  const backlight=new View('SBBacklightController');
  let lit=1;
  backlight.sharedInstance=()=>backlight;
  backlight.screenIsOn=()=>lit;
  const f=fixture('Liquid Glass',{backlight,prefs:{rim:'RGB'}});
  const layout=f.hooks.get(f.host.type+':layoutSubviews');
  layout(f.host,()=>{});
  lit=0;f.tick(120);
  assert.equal(f.searches,1);
  assert.equal(animation(f.host.children[0]),undefined);
  const host=new View(f.host.type),next=new View(f.win.type,[host]);
  f.win.hidden=true;
  f.windows.splice(0,1,next);
  lit=1;f.tick(1);
  assert.equal(host.children[0].effect,'glass-1');
  assert.ok(animation(host.children[0]));
  drain(f);
  assert.equal(host.children.length,1);
  assert.equal(f.searches,2);
});
test('an idle replacement with no event is styled on the next heartbeat',()=>{
  const f=fixture();
  const next=new View(f.host.type);
  f.host.removeFromSuperview();f.win.insertSubview_atIndex_(next,0);
  f.tick(1);
  assert.equal(next.children[0].effect,'glass-1');
});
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
  assert.equal(f.host.children[0].fill,clear);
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

test('missing glass falls back to a native fill and one clear noninteractive rim', () => {
  const f = fixture('Liquid Glass', { noGlass: true, rounded:true });
  const surface = f.host.children[0];
  assert.equal(surface.fill,clear);
  assert.equal(f.host.fill.a,0.25);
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
  assert.equal(f.gain.hidden,true);
  f.win.hidden=true;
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

test('a temporary read error preserves the visible paint and retries', () => {
  const f = fixture();
  const glass=f.host.children[0];
  const original=f.win.subviews;
  f.win.subviews = () => { throw Error('test'); };
  f.tick();
  assert.equal(f.gain.hidden,true);
  assert.equal(f.host.children[0],glass);
  assert.match(f.logs.at(-1), /Retrying/);
  f.win.subviews=original;
  f.host.fill=black;
  f.tick(1);
  assert.equal(f.host.fill,clear);
  f.toggle(false);
  assert.equal(f.gain.hidden,false);
  assert.equal(glass.parent,null);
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
    const f = fixture(mode,{rounded:true});
    const surface = f.host.children[0];
    const scans = f.win.scans;
    for (let i = 0; i < 100; i++) {
      const value = (i * 5) % 85;
      f.prefs.tint = value;
      f.change();
      const fill = mode === 'Liquid Glass' ? surface.contentView().fill : f.host.fill;
      if (mode !== 'Liquid Glass') assert.equal(surface.fill,clear);
      if (value === 0 || mode === 'Transparent') assert.equal(fill, clear);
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
  assert.equal(f.interval, 1);
});

test('a replaced window is discovered, stale callbacks after switch-off do nothing', () => {
  const f = fixture('Liquid Glass');
  const newHost = new View('SBSystemApertureContainerView');
  const newWin = new View('SBSystemApertureWindow', [newHost]);
  f.windows.splice(0, 1, newWin);
  const layout = f.hooks.get('SBSystemApertureContainerView:layoutSubviews');
  layout(newHost, () => {});
  f.queue.shift().fn();
  assert.equal(f.gain.hidden, true);
  assert.equal(newHost.children.length, 1);
  f.toggle(false);
  assert.equal(f.gain.hidden,false);
  f.queue.shift().fn();
  assert.equal(newHost.children.length, 0);
  assert.equal(f.queue.length, 0);
  assert.equal(f.searches, 2);
});

test('polling fallback recovers when layout events are unavailable', () => {
  const f = fixture('Transparent', { noHook: true });
  f.gain.hidden = false;
  assert.equal(f.interval, 1);
  f.tick();
  assert.equal(f.gain.hidden, true);
  assert.equal(f.searches, 1);
  for (let i = 1; i < 10; i++) f.tick();
  assert.equal(f.searches, 2);
  f.prefs.mode = 'Original';
  f.prefs.rim = 'Tắt';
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
  assert.equal(f.host.children[0].fill,clear);
  assert.equal(f.host.fill,clear);
});

test('mode change during animation cancels both pending and trailing passes', () => {
  const f = fixture('Transparent');
  const layout = f.hooks.get('SBSystemApertureContainerView:layoutSubviews');
  layout(f.host, () => {});
  f.queue.shift().fn();
  layout(f.host, () => {});
  f.prefs.mode = 'Original';
  f.prefs.rim = 'Tắt';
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
  assert.equal(defaults.mode, 'Transparent');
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
    const surface = f.host.children[0];
    select(f, 'Tĩnh', { accent: 'Red', strength: 60, line: 2 });
    assert.deepEqual(surface.stroke, [1, 66/255, 65/255, 0.6]);
    assert.equal(surface.width, 2);
    const colors = new Set();
    for (const accent of pkg.prefs.find(p => p.key === 'accent').options) {
      select(f, 'Tĩnh', { accent });
      colors.add(String(surface.stroke));
    }
    assert.equal(colors.size, 9); // Music Tint without a player uses Ice
    const before = f.win.scans, searches = f.searches;
    assert.equal(searches, 12); // initial + Red + 10 color choices
    for (let i = 0; i < 100; ++i) {
      select(f, 'Tĩnh', { line: ((i % 6) + 1) / 2, strength: 10 + 5 * (i % 19) });
      assert.equal(surface.width, f.prefs.line);
      assert.equal(surface.stroke[3], f.prefs.strength / 100);
    }
    assert.equal(f.win.scans, before);
    assert.equal(f.searches, searches);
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
    const searches = f.searches;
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
    assert.equal(f.searches, searches + 1);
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
    assert.equal(f.searches, 2); // initial + style
    select(f, 'Tắt');
    while (f.queue.length) f.queue.shift().fn();
    assert.equal(v.width, 0);
    assert.equal(f.timers.size, 1);
  }
});

test('unsupported colors use fallback, a lost native rim gets one retry before fallback', () => {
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
  assert.equal(other.queue.length,0);
  assert.ok(animation(v));
  other.timers.get(4)();
  v.removeAnimationForKey_('tglass.rim');
  other.timers.get(4)();
  assert.ok(animation(v));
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
  power.thermalState=()=>2;
  f.timers.get(4)();
  assert.equal(animation(surface),undefined);
  power.thermalState=()=>1;
  f.timers.get(4)();
  assert.equal(animation(surface).key,'borderColor');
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
  assert.equal(f.searches, 2); // initial + RGB, no slider discoveries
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
  assert.equal(f.interval, 1);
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
  f.win.hidden=true;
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
      assert.equal(view.fill, color === black || color === faded || (view === f.host && !color) ? clear : color);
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
  assert.equal(f.host.fill,clear);
  f.win.hidden=true;
  f.tick();
  assert.equal(f.gain.hidden, false);
  assert.equal(f.host.fill, clear);
  assert.equal(incoming.fill, clear);
  assert.equal(incoming.children.length, 1);
  f.toggle(false);
  assert.equal(f.host.fill,black);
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

test('native tint follows a rounded Island and only the owned rim changes geometry', () => {
  for (const mode of ['Glass Lite', 'Transparent']) {
    const f = fixture(mode, { rounded: true });
    const host = f.host;
    assert.match(f.logs[0], /native=1/);
    const rim = host.children[0];
    assert.deepEqual(host.children, [rim, f.content]);
    assert.equal(rim.interactive,false);
    assert.equal(rim.fill,clear);
    if (mode==='Transparent') assert.equal(host.fill,clear);
    else assert.equal(host.fill.a, 0.25);
    assert.equal(host.width, 0);
    assert.equal(rim.width, 1);
    const geometry = { bounds: {}, position: {}, transform: {}, cornerRadius: {}, opacity: {} };
    Object.assign(host.animations, geometry);
    select(f, 'Nhịp thở', { accent: 'Mint', line: 1.5, strength: 90 });
    const scans = f.win.scans;
    const fx = animation(rim);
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
      assert.equal(animation(rim), fx);
      assert.equal(animation(host), undefined);
    }
    assert.equal(calls, 240);
    assert.equal(f.win.scans, scans);
    assert.equal(f.queue.length, 1);
    drain(f);
    assert.equal(f.win.scans, scans + 1);
    assert.deepEqual(rim.frame, host.box);
    assert.ok(rim.frameWrites <= 3);
    assert.equal(animation(rim), fx);
    assert.equal(host.layers.length, 0);
    assert.deepEqual(host.children, [rim, f.content]);
    f.toggle(false);
    assert.deepEqual(host.animations, geometry);
    assert.equal(host.fill, black);
    assert.equal(host.width, 0);
    assert.equal(host.stroke, undefined);
    assert.equal(animation(rim), undefined);
    assert.equal(host.parent, f.win);
    assert.deepEqual(host.children, [f.content]);
  }
});

test('native background and all five effects survive rapid player and idle transitions', () => {
  const f = fixture('Glass Lite', { rounded: true });
  const { host, content } = f;
  const rim = host.children[0];
  const setter = f.hooks.get(host.type + ':setBackgroundColor:');
  for (const style of motionStyles) {
    select(f, style, { tint: 30, line: 1, strength: 100 });
    const fx = animation(rim);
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
      assert.equal(animation(rim), fx);
      assert.deepEqual(host.children, [rim, content]);
    }
    drain(f);
    assert.equal(animation(rim), fx);
  }
  f.prefs.mode = 'Original';
  f.change();
  assert.equal(host.fill, black);
  assert.equal(content.fill, black);
  assert.equal(host.width, 1);
  assert.equal(animation(host).key,'borderWidth');
  select(f,'Tắt');
  assert.equal(host.width, 0);
});

test('hide when empty clears only our tint and border, never the actual Island', () => {
  const f = fixture('Glass Lite', { rounded: true });
  const rim = select(f, 'RGB', { minimal: true, tint: 45 });
  for (const active of [false, true, false]) {
    setActivity(f, active);
    drain(f);
    assert.equal(f.host.fill === clear, !active);
    assert.equal(rim.width, active ? 1 : 0);
    assert.equal(rim.hidden,!active);
    assert.equal(f.host.width,0);
    assert.equal(f.host.hidden, false);
    assert.equal(f.host.interactive, true);
    assert.equal(f.content.hidden, false);
    assert.equal(!!animation(rim), active);
  }
  select(f, 'Tĩnh', { minimal: false, tint: 0 });
  assert.equal(rim.width, 1);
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
        assert.equal(host.children.length,2);
        assert.equal(host.children[0].fill,clear);
        assert.equal(host.children[1],f.content);
        assert.equal(host.fill.a ?? 0, mode==='Transparent' ? 0 : i * 5 / 100);
        assert.equal(host.width, 0);
        assert.equal(host.children[0].width,1);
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
  assert.equal(f.host.fill,clear);
  f.win.hidden=true;
  f.tick();
  assert.equal(f.host.fill, clear);
  assert.equal(f.gain.hidden, false);
  assert.equal(f.host.opaque, true);
  assert.equal(animation(f.host), undefined);
  assert.equal(incoming.fill, clear);
  f.toggle(false);
  assert.equal(f.host.fill,black);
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

test('Liquid Glass uses an explicit safe radius without writing the host geometry', () => {
  const f = fixture('Liquid Glass', { rounded: true });
  const shape = {}, glass = f.host.children[0];
  f.host.cornerConfiguration = () => shape;
  glass.setCornerConfiguration_ = config => { glass.config = config; };
  f.host.box = [0, 0, 346, 150];
  f.host.corner = 36;
  f.tick();
  assert.equal(glass.config, undefined);
  assert.equal(glass.corner,36);
  assert.equal(glass.clips,true);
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
      assert.equal(f.host.children.length,2);
      assert.equal(f.host.children[0].fill,clear);
      assert.equal(f.host.children[1],f.content);
    } else {
      assert.equal(f.host.fill, clear);
      assert.equal(f.host.children.length, 2);
      assert.equal(f.host.children[0].fill,clear);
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

// No layout, content, timer or tap between a choice and these assertions.
test('a choice immediately paints a replaced Island even while the old window remains attached', () => {
  for (const mode of ['Glass Lite','Transparent','Liquid Glass']) {
    const f = fixture(mode, {rounded:true});
    const incoming = new View(f.host.type);
    incoming.corner = 18;
    const next = new View(f.win.type, [incoming]);
    f.windows.splice(0, 1, next);
    select(f, 'RGB', {accent:'Mint', strength:95});
    const surface = incoming.children[0];
    assert.ok(surface && animation(surface), mode);
    assert.equal(animation(surface).key, 'borderColor');
    assert.deepEqual(surface.stroke, [60/255,247/255,175/255,0.95]);
    assert.ok(surface.displays);
    select(f, 'Nhịp đôi');
    assert.equal(animation(surface).key, 'borderWidth');
    select(f, 'Tắt');
    assert.equal(surface.width, 0);
    assert.equal(animation(surface), undefined);
  }
});

test('a detached Liquid Glass surface is reattached immediately even on a slider change', () => {
  const f = fixture();
  const original = f.host.children[0];
  original.removeFromSuperview();
  f.prefs.tint = 55;
  f.change();
  assert.equal(f.host.children[0], original);
  assert.equal(original.contentView().fill.a, 0.55);
  assert.equal(f.host.children.length, 2);
});

test('an arbitrary system corner configuration cannot flatten Liquid Glass', () => {
  const f = fixture('Original', {rounded:true, capsules:true});
  const square = {cap:0};
  f.host.cornerConfiguration = () => square;
  f.prefs.mode = 'Liquid Glass';
  f.change();
  const glass = f.host.children[0];
  assert.equal(glass.corner,18);
  assert.ok(glass.config.cap >= 18);
  assert.notEqual(glass.config,square);
  glass.config = square;
  glass.corner = 0;
  glass.clips = false;
  f.tick();
  assert.equal(glass.corner,18);
  assert.equal(glass.clips,true);
  assert.notEqual(glass.config,square);
  assert.equal(f.host.cornerConfiguration(),square);
});

test('all five choices paint immediately on idle and active Islands without tapping', () => {
  for (const mode of ['Liquid Glass', 'Transparent', 'Glass Lite']) {
    for (const playing of [true,false]) {
      const f = fixture(mode,{rounded:true,capsules:true});
      setActivity(f,playing);
      drain(f);
      const rim = f.host.children[0];
      const draws = rim.displays;
      const system = f.host.animations.borderWidth = {};
      for (let i=0; i<50; ++i) {
        const style = motionStyles[i % 5];
        const color = i % 2 ? 'Blue' : 'Red';
        const last = animation(rim);
        select(f,style,{accent:color});
        assert.notEqual(animation(rim), last);
        assert.equal(animation(rim).key, ['Gợn sóng','Nhịp đôi'].includes(style) ? 'borderWidth' : 'borderColor');
        assert.equal(rim.stroke[0], color === 'Red' ? 1 : 56/255);
        assert.equal(rim.hidden,false);
        assert.equal(rim.corner,18);
        assert.deepEqual(f.host.children,[rim,f.content]);
        assert.equal(f.host.animations.borderWidth, system);
        assert.equal(f.host.width,0);
      }
      assert.equal(rim.displays, draws+50);
      const searches = f.searches;
      f.tick(1);
      assert.equal(f.searches,searches+1);
      f.tick(18);
      assert.equal(f.searches,searches+1);
      assert.equal(f.queue.length,0);
    }
  }
});

test('late or missing onPrefs notification recovers from local preferences without a gesture', () => {
  const f = fixture('Glass Lite',{rounded:true});
  const rim = f.host.children[0];
  f.change(); // event arrived before the saved change
  Object.assign(f.prefs,{rim:'Nhịp đôi', accent:'Gold', line:2, tint:45,diagnostics:true});
  f.tick(1);
  assert.equal(animation(rim).key,'borderWidth');
  assert.equal(rim.width,2);
  assert.equal(rim.stroke[1],212/255);
  assert.equal(f.host.fill.a,0.45);
  assert.ok(f.logs.some(x=>x.includes('sync Glass Lite / Nhịp đôi / Gold')));
  Object.assign(f.prefs,{mode:'Liquid Glass',rim:'RGB'});
  f.tick(1);
  const glass=f.host.children[0];
  assert.equal(glass.type,'UIVisualEffectView');
  assert.equal(animation(glass).key,'borderColor');
  assert.equal(glass.corner,18);
  f.prefs.mode='Original';
  f.tick(1);
  assert.equal(glass.parent,null);
  assert.equal(f.host.fill,black);
  assert.equal(f.gain.hidden,false);
});

test('a late replacement after a successful edit gets the latest color and effect', () => {
  const f=fixture('Liquid Glass');
  const old=select(f,'RGB',{accent:'Red'});
  select(f,'Nhịp đôi',{accent:'Mint'});
  const host=new View(f.host.type);
  const win=new View(f.win.type,[host]);
  f.windows.splice(0,1,win);
  f.win.hidden=true;
  f.tick(1);
  const rim=host.children[0];
  assert.equal(animation(rim).key,'borderWidth');
  assert.equal(rim.stroke[0],60/255);
  assert.equal(old.parent,null);
  assert.equal(animation(old),undefined);
});

test('a choice while the system lists no window has bounded retries and takes only the last choice', () => {
  const f=fixture('Glass Lite',{empty:true});
  for (const style of motionStyles) select(f,style);
  assert.equal(f.queue.length,1);
  f.queue.shift().fn();
  f.windows.push(f.win);
  f.queue.shift().fn();
  assert.equal(animation(f.host.children[0]).duration,0.6);
  assert.equal(f.queue.length,0);
  f.win.hidden=true;
  f.windows.length=0;
  select(f,'RGB');
  const searches=f.searches;
  drain(f);
  assert.equal(f.searches,searches+3);
  f.tick(1);
  f.tick(14);
  assert.equal(f.searches,searches+4);
  select(f,'Nhịp đôi');
  f.toggle(false);
  f.windows.push(f.win);
  drain(f);
  f.tick(20);
  assert.deepEqual(f.host.children,[f.content]);
});

test('a temporarily empty list during editing does not remove a visible Island', () => {
  const f=fixture('Liquid Glass',{rounded:true});
  const glass=f.host.children[0];
  f.windows.length=0;
  select(f,'RGB',{accent:'Blue'});
  assert.equal(animation(glass).key,'borderColor');
  assert.equal(glass.stroke[0],56/255);
  assert.equal(glass.parent,f.host);
  f.tick(1);
  assert.equal(glass.parent,f.host);
  f.win.hidden=true;
  f.tick(19);
  assert.equal(glass.parent,null);
});

test('a slider edit reaches a silently replaced window on the next check', () => {
  const f=fixture('Liquid Glass');
  const host=new View(f.host.type);
  f.windows.splice(0,1,new View(f.win.type,[host]));
  f.win.hidden=true;
  f.prefs.tint=60;
  f.change();
  f.tick(1);
  assert.equal(host.children[0].contentView().fill.a,0.60);
  assert.equal(f.host.children.length,1);
});

test('an incoming Island known only by its visible event can take a choice before enumeration', () => {
  const f=fixture('Transparent',{rounded:true});
  const host=new View(f.host.type);
  const win=new View(f.win.type,[host]);
  f.hooks.get(f.win.type+':setHidden:')(win,()=>{},false);
  select(f,'RGB',{accent:'Rose'});
  const rim=host.children[0];
  assert.equal(animation(rim).key,'borderColor');
  assert.equal(rim.stroke[1],93/255);
  f.windows.splice(0,1,win);
  f.win.hidden=true;
  drain(f);
  assert.equal(host.children[0],rim);
  assert.equal(animation(rim).key,'borderColor');
  assert.equal(f.host.children.length,1);
});

test('lost layout and slider callbacks cannot trap a later edit or keep animation paused', () => {
  const f=fixture('Glass Lite',{rounded:true});
  const rim=select(f,'RGB');
  f.hooks.get(f.host.type+':layoutSubviews')(f.host,()=>{});
  select(f,'RGB',{strength:60});
  const obsolete=f.queue.splice(0);
  assert.equal(obsolete.length,2);
  assert.equal(animation(rim),undefined);
  f.tick(1);
  assert.equal(animation(rim).key,'borderColor');
  assert.equal(rim.stroke[3],0.6);
  select(f,'Nhịp đôi',{accent:'Gold'});
  const fx=animation(rim);
  f.hooks.get(f.host.type+':layoutSubviews')(f.host,()=>{});
  for (const {fn} of obsolete) fn();
  assert.equal(f.queue.length,1);
  drain(f);
  assert.equal(animation(rim),fx);
  assert.equal(fx.key,'borderWidth');
});

test('direct motion runs during layout, recovers after suspension and ignores stale callbacks', () => {
  const f=fixture('Liquid Glass',{noAnimation:true});
  const rim=select(f,'Nhịp đôi');
  const stalled=f.queue.shift();
  f.tick(1);
  assert.equal(f.queue.length,1);
  stalled.fn();
  assert.equal(f.queue.length,1);
  f.hooks.get(f.host.type+':layoutSubviews')(f.host,()=>{});
  f.time=1250;
  select(f,'Gợn sóng');
  f.time=1375;
  f.queue.shift().fn();
  assert.ok(rim.width>1);
  f.toggle(false);
  drain(f);
  assert.equal(rim.parent,null);
});

test('a reset layer, lost clipping and a hidden rim can recover with unchanged bounds', () => {
  const f=fixture('Liquid Glass',{rounded:true,capsules:true});
  const rim=select(f,'Nhịp đôi');
  const fresh=new View('CALayer');
  rim.hidden=true;
  rim.clips=false;
  rim.layer=()=>fresh;
  f.tick(1);
  assert.equal(rim.hidden,false);
  assert.equal(rim.clips,true);
  assert.equal(fresh.corner,18);
  assert.equal(fresh.width,1);
  assert.equal(animation(fresh).key,'borderWidth');
  assert.equal(animation(rim),undefined);
  fresh.width=0;
  fresh.stroke=null;
  f.prefs.tint=55;
  f.change();
  assert.equal(fresh.width,1);
  assert.equal(fresh.stroke[3],0.85);
});

test('Transparent with rim off changes the real Island without allocating a single subview',()=>{
  for(const radius of [0,18]) {
    const f=fixture('Original',{rounded:true,borderWidth:2,prefs:{rim:'Tắt',tint:80}});
    const {host,content}=f;
    host.corner=radius;
    host.paintLog=[];
    host.stroke=123;
    const original={position:{},bounds:{},transform:{},opacity:{},cornerRadius:{},mask:{},borderColor:{}};
    host.animations={...original};
    f.prefs.mode='Transparent'; f.change();
    assert.equal(host.fill,clear);
    assert.equal(f.created,0);
    assert.match(f.logs.at(-1),/native=1 rims=0 materials=0/);
    const setter=f.hooks.get(host.type+':setBackgroundColor:');
    const layout=f.hooks.get(host.type+':layoutSubviews');
    for(let i=0;i<40;++i) {
      setter(host,()=>assert.fail('dark setter reached the native host'),black);
      assert.equal(host.fill,clear);
      layout(host,()=>{host.fill=black;host.box=[0,0,122+i,36+i];});
      assert.equal(host.fill,clear);
      setActivity(f,!!(i%2));
      assert.equal(host.hidden,false);
      assert.equal(host.interactive,true);
      assert.deepEqual(host.children,[content]);
    }
    drain(f);
    assert.equal(f.created,0);
    assert.ok(host.paintLog.every(c=>c===clear));
    assert.equal(host.width,2);
    assert.equal(host.stroke,123);
    assert.deepEqual(host.animations,original);
    assert.equal(host.frame,undefined);
    assert.equal(host.corner,radius);
    f.toggle(false);
    assert.equal(host.fill,black);
  }
});

test('Glass Lite uses the system fill even with a system border or layer mask',()=>{
  const f=fixture('Glass Lite',{rounded:true,borderWidth:3,prefs:{rim:'Tắt',tint:35}});
  const {host}=f;
  assert.equal(host.fill.a,0.35);
  assert.equal(host.width,3);
  assert.equal(f.created,0);
  const shape={};
  host.corner=0;
  host.mask=()=>shape;
  const layout=f.hooks.get(host.type+':layoutSubviews');
  layout(host,()=>{host.fill=black;});
  assert.equal(host.fill.a,0.35);
  host.mask=()=>null;
  layout(host,()=>{});
  assert.equal(host.fill,clear);
  host.corner=32;
  layout(host,()=>{});
  assert.equal(host.fill.a,0.35);
  drain(f);
  assert.equal(f.created,0);
  assert.equal(host.width,3);
  f.prefs.mode='Original'; f.change();
  assert.equal(host.fill,black);
});

test('switching native and material styles never writes system black, even for one setter call',()=>{
  const f=fixture('Transparent',{rounded:true,prefs:{rim:'Tắt',tint:50}});
  const host=f.host;
  host.paintLog=[];
  for(let i=0;i<20;i++) {
    for(const mode of ['Glass Lite','Liquid Glass','Transparent']) {
      f.prefs.mode=mode; f.change();
      assert.equal(host.children.length,mode==='Liquid Glass'?2:1);
      assert.equal(host.children.at(-1),f.content);
      if(mode==='Glass Lite') assert.equal(host.fill.a,0.5);
      else assert.equal(host.fill,clear);
      if(mode==='Liquid Glass') {
        assert.equal(host.children[0].type,'UIVisualEffectView');
        assert.equal(host.children[0].contentView().fill.a,0.5);
      }
    }
  }
  assert.equal(f.created,1);
  assert.ok(host.paintLog.every(v=>v===clear || v.a===0.5));
  f.toggle(false);
  assert.equal(host.paintLog.at(-1),black);
});

test('rim selection is independent from direct paint and never changes player geometry',()=>{
  const f=fixture('Glass Lite',{rounded:true,prefs:{rim:'Tắt',tint:60}});
  const {host}=f, paint=host.fill;
  host.paintLog=[];
  for(const style of motionStyles) {
    const rim=select(f,style);
    assert.equal(rim.fill,clear);
    assert.ok(animation(rim));
    assert.equal(host.fill,paint);
    select(f,'Tắt');
    assert.equal(animation(rim),undefined);
    assert.deepEqual(host.children,[f.content]);
    assert.equal(host.fill,paint);
  }
  assert.equal(f.created,1);
  assert.equal(host.paintLog.length,0);
});

test('a zero-sized pass, lost enumeration, retirement and reuse never put black back on the container',()=>{
  const f=fixture('Transparent',{rounded:true,prefs:{rim:'Tắt'}});
  const {host,win}=f;
  host.paintLog=[];
  host.box=[0,0,0,0];
  setActivity(f,false);
  drain(f);
  assert.equal(host.fill,clear);
  f.windows.length=0;
  f.tick(40);
  assert.equal(host.fill,clear);
  win.hidden=true;
  f.tick(20);
  assert.equal(host.fill,clear);
  host.box=[0,0,124,36];
  win.hidden=false;
  f.windows.push(win);
  f.hooks.get(win.type+':setHidden:')(win,()=>{},false);
  drain(f);
  assert.equal(host.fill,clear);
  assert.ok(!host.paintLog.includes(black));
  assert.equal(f.created,0);
  f.prefs.mode='Original'; f.change();
  assert.equal(host.fill,black);
});

test('independent CALayer repaints recover on layout and while idle without rescanning for views',()=>{
  const f=fixture('Original',{rounded:true,prefs:{rim:'Tắt'}});
  const backing=new View('CALayer');
  backing.fill=1;
  const boundsAnimation={};
  backing.animations.bounds=boundsAnimation;
  f.host.layer=()=>backing;
  f.prefs.mode='Transparent'; f.change();
  const layout=f.hooks.get(f.host.type+':layoutSubviews');
  layout(f.host,()=>{});
  layout(f.host,()=>{backing.fill=1;});
  assert.equal(backing.fill,2);
  drain(f); f.tick(1);
  const scans=f.win.scans;
  backing.fill=1; f.tick(1);
  assert.equal(backing.fill,2);
  assert.equal(backing.animations.bounds,boundsAnimation);
  assert.equal(f.win.scans,scans);
  assert.equal(f.created,0);
  f.toggle(false);
  assert.equal(backing.fill,1);
});

function controllerBackground(f, alpha=1) {
  const bg=withAlpha(new View('UIView',[new View('MTMaterialView')]),alpha);
  const vc=new View('SBSystemApertureViewController');
  vc.viewIfLoaded=()=>f.host;
  vc._containerBackgroundParent=()=>bg;
  vc.childViewControllers=()=>[];
  f.win.controller=vc;
  f.win.insertSubview_atIndex_(bg,0);
  return {bg,vc};
}

test('a bounded window walk cannot retire the attached Island at settlement or between taps',()=>{
  for (const mode of ['Transparent','Glass Lite','Liquid Glass']) {
    for (const siblings of [0,96]) {
      const f=fixture(mode,{rounded:true,prefs:{minimal:false}});
      const {vc}=controllerBackground(f);
      f.content.fill=black;
      setActivity(f,true,()=>{},vc);
      const surface=f.host.children[0];
      f.content.paintLog=[];
      for (let n=0;n<siblings;n++) f.win.insertSubview_atIndex_(new View('UIView'),0);
      const check=()=>{
        assert.equal(surface.parent,f.host,mode+' lost its surface at '+f.time);
        assert.equal(f.content.fill,clear);
        assert.equal(f.gain.hidden,true);
        assert.ok(!f.content.paintLog.includes(black));
      };
      const event=new View('UIEvent'),touch=new View('UITouch');
      event.type=()=>0; event.allTouches=()=>[touch]; touch.phase=()=>0; touch.window=()=>f.win;
      const tap=()=>f.hooks.get(f.win.type+':sendEvent:')(f.win,check,event);
      let heartbeat=1000;
      for (const time of [0,10,2000,4000,4010]) {
        for (;;) {
          f.queue.sort((a,b)=>a.at-b.at);
          const next=f.queue[0]?.at??Infinity;
          if(Math.min(next,heartbeat)>time) break;
          f.time=Math.min(next,heartbeat);
          if(next<=heartbeat) f.queue.shift().fn();
          else {f.timers.get(1)();heartbeat+=1000;}
          check();
        }
        f.time=time;
        tap();check();
      }
      surface.removeFromSuperview();
      tap();check();
      const fresh=musicHost(f,213,36);
      f.win.insertSubview_atIndex_(fresh,f.win.children.length);
      f.hooks.get(fresh.type+':didMoveToWindow')(fresh,()=>{});
      assert.ok(fresh.children.some(v=>v.tag()===0x54474c53));
      f.toggle(false);
      assert.equal(f.content.fill,black);
      assert.equal(surface.parent,null);
    }
  }
});

test('glass modes use independent rim choices on the same retained host',()=>{
  const f=fixture('Liquid Glass',{rounded:true,prefs:{rim:'Tĩnh',rimLiquid:'RGB',
    rimLite:'Tắt',rimTransparent:'Nhịp thở',minimal:false}});
  for(let n=0;n<96;n++) f.win.insertSubview_atIndex_(new View('UIView'),0);
  for(const mode of ['Liquid Glass','Glass Lite','Transparent','Liquid Glass']) {
    f.prefs.mode=mode;f.change();
    const surface=f.host.children.find(v=>v.tag()===0x54474c53);
    if(mode==='Glass Lite') {
      assert.equal(surface,undefined);assert.equal(f.host.fill.a,0.25);
    } else {
      assert.equal(surface.type,mode==='Liquid Glass'?'UIVisualEffectView':'UIView');
      assert.ok(animation(surface));assert.equal(f.host.fill,clear);
    }
  }
  assert.ok(pkg.prefs.every(p=>p.kind!=='note'));
});

test('first Liquid Glass tap after one, two or three idle seconds keeps glass during native dispatch',()=>{
  for (const idle of [0,1,2,3]) {
    const f=fixture('Liquid Glass',{rounded:true});
    const {bg,vc}=controllerBackground(f);
    if (idle) setActivity(f,false,()=>{},vc);
    drain(f);
    f.tick(idle);
    const event=new View('UIEvent'),touch=new View('UITouch'),set=new View('NSSet');
    event.type=()=>0;
    event.allTouches=()=>set;
    set.anyObject=()=>touch;
    touch.phase=()=>0;
    touch.window=()=>f.win;
    const dispatch=f.hooks.get(f.win.type+':sendEvent:');
    const originalSurface=f.host.children[0];
    originalSurface.removeFromSuperview();
    const opacity=f.hooks.get('_SBSystemApertureBackgroundView:setAlpha:');
    const color=f.hooks.get(f.host.type+':setBackgroundColor:');
    const visible=f.hooks.get(f.gain.type+':setHidden:');
    const plate=withAlpha(new View('_SBSystemApertureBackgroundView'),0);
    f.win.insertSubview_atIndex_(plate,0);
    f.host.fill=black;
    bg.opacity=1;
    let calls=0, forbidden=0;
    let incoming;
    const result=dispatch(f.win,()=>{
      calls++;
      assert.equal(f.host.children[0],originalSurface);
      assert.equal(f.host.fill,clear);
      assert.equal(bg.alpha(),0);
      // Emulate an original callback bound to its original arguments.
      color(f.host,()=>{forbidden++;f.host.fill=black;},black);
      visible(f.gain,()=>{forbidden++;f.gain.hidden=false;},false);
      opacity(plate,()=>{forbidden++;plate.opacity=1;},1);
      incoming=new View(f.host.type);
      incoming.fill=black;
      f.win.insertSubview_atIndex_(incoming,0);
      return 17;
    },event);
    assert.equal(result,17);
    assert.equal(calls,1);
    assert.equal(forbidden,0);
    assert.equal(incoming.fill,clear);
    assert.equal(incoming.children[0].type,'UIVisualEffectView');
    originalSurface.hidden=true;
    dispatch(f.win,()=>{calls++;assert.equal(originalSurface.hidden,false);},event);
    const searches=f.searches, scans=f.win.scans;
    touch.phase=()=>1;
    for(let i=0;i<30;i++) dispatch(f.win,()=>{calls++;},event);
    assert.equal(f.searches,searches);
    assert.equal(f.win.scans,scans);
    assert.equal(calls,32);
    touch.phase=()=>3;
    dispatch(f.win,()=>{bg.opacity=1;},event);
    assert.equal(bg.alpha(),0);
    touch.phase=()=>4;
    dispatch(f.win,()=>{bg.opacity=1;},event);
    assert.equal(bg.alpha(),0);
  }
});

test('a tap requesting black cannot write even transiently through an original bound to the requested color',()=>{
  const f=fixture('Liquid Glass',{rounded:true});
  const setColor=f.hooks.get(f.content.type+':setBackgroundColor:');
  const writes=[];
  const native=f.content.setBackgroundColor_.bind(f.content);
  f.content.setBackgroundColor_=color=>setColor(f.content,()=>{writes.push(color);native(color);},color);
  f.content.fill=black;
  f.content.setBackgroundColor_(black);
  f.content.setBackgroundColor_(black);
  assert.deepEqual(writes,[clear]);
  assert.equal(f.content.fill,clear);
});

test('Original and foreign touches pass through the aperture window without inspecting the tree',()=>{
  for (const mode of ['Original','Liquid Glass']) {
    const f=fixture(mode,{rounded:true,prefs:{rim:'RGB'}});
    const event=new View('UIEvent'),touch=new View('UITouch');
    event.type=()=>0;
    event.allTouches=()=>[touch];
    touch.phase=()=>0;
    touch.window=()=>mode==='Original'?f.win:new View('UIWindow');
    const scans=f.win.scans;
    const result=f.hooks.get(f.win.type+':sendEvent:')(f.win,()=>{f.host.fill=black;return 22;},event);
    assert.equal(result,22);
    assert.equal(f.host.fill,black);
    assert.equal(f.win.scans,scans);
  }
});

test('a repeated activity can replace the backdrop during the original callback',()=>{
  for (const mode of ['Transparent','Glass Lite','Liquid Glass']) {
    const f=fixture(mode,{rounded:true});
    const {bg,vc}=controllerBackground(f);
    setActivity(f,true,()=>{},vc);
    const next=withAlpha(new View('UIView',[new View('MTMaterialView')]));
    const scans=f.win.scans;
    bg.opacity=1;
    f.content.fill=black;
    let before;
    const result=setActivity(f,true,()=>{
      before=[bg.alpha(),f.content.fill];
      f.win.insertSubview_atIndex_(next,0);
      vc._containerBackgroundParent=()=>next;
      return 19;
    },vc);
    assert.deepEqual(before,[0,clear]);
    assert.equal(result,19);
    assert.equal(next.alpha(),0);
    assert.equal(f.win.scans,scans);
  }
});

test('outgoing Island suppresses generated opacity transitions while preserving geometry and controls',()=>{
  const f=fixture('Transparent',{rounded:true});
  const {bg,vc}=controllerBackground(f);
  bg.animationKeys=()=>Object.keys(bg.animations);
  const pos=new View('CABasicAnimation');
  pos.keyPath=()=>'position';
  const fade=new View('CABasicAnimation');
  fade.keyPath=()=>'opacity';
  const leave=f.hooks.get(vc.type+':viewWillDisappear:');
  bg.animations={position:pos,transition17:fade};
  let before;
  assert.equal(leave(vc,()=>{
    before=[bg.alpha(),bg.animations.transition17];
    bg.opacity=0.9;
    bg.animations.transition18=fade;
    return 14;
  }),14);
  assert.deepEqual(before,[0,undefined]);
  assert.equal(bg.alpha(),0);
  assert.deepEqual(bg.animations,{position:pos});
  const mixed=withAlpha(new View('UIView',[new View('UIButton')]));
  f.win.insertSubview_atIndex_(mixed,0);
  vc._containerBackgroundParent=()=>mixed;
  leave(vc,()=>{});
  assert.equal(mixed.alpha(),1);
});

test('a late native opacity write stays clear without waiting for a layout or timer',()=>{
  const f=fixture('Transparent',{rounded:true});
  const view=withAlpha(new View('_SBSystemApertureBackgroundView',[new View('MTMaterialView')]));
  f.win.insertSubview_atIndex_(view,0);
  const write=f.hooks.get(view.type+':setAlpha:');
  const scans=f.win.scans;
  write(view,()=>assert.fail('native opacity write ran'),0.8);
  assert.equal(view.opacity,0);
  assert.equal(f.win.scans,scans);
  f.toggle(false);
  assert.equal(view.opacity,0.8);
  const original=fixture('Original',{prefs:{rim:'RGB'}});
  original.win.insertSubview_atIndex_(view,0);
  original.hooks.get(view.type+':setAlpha:')(view,()=>{view.opacity=0.55;},0.55);
  assert.equal(view.opacity,0.55);
});

test('a zero-alpha background may still have a visible opacity animation on first appearance',()=>{
  const f=fixture('Transparent',{rounded:true,prefs:{rim:'Tắt'}});
  const {bg,vc}=controllerBackground(f,0);
  const position={}, bounds={};
  bg.animations={opacity:{},position,bounds};
  setActivity(f,true,()=>{},vc);
  assert.deepEqual(bg.animations,{position,bounds});
  assert.equal(bg.alpha(),0);
  drain(f);
  f.toggle(false);
  assert.equal(bg.alpha(),0);
  assert.equal(f.created,0);
});

test('a reused hidden window has no black fill before UIKit shows it, and stays clear after repaint',()=>{
  const f=fixture('Transparent',{rounded:true,prefs:{rim:'Tắt'}});
  const {bg}=controllerBackground(f);
  f.win.hidden=true;
  f.host.fill=f.content.fill=black;
  let before;
  const ret=f.hooks.get(f.win.type+':setHidden:')(f.win,()=>{
    before=[f.host.fill===clear,f.content.fill===clear,bg.alpha()];
    f.win.hidden=false;
    f.host.fill=f.content.fill=black;
    bg.opacity=0.8;
    return 42;
  },false);
  assert.deepEqual(before,[true,true,0]);
  assert.equal(ret,42);
  assert.equal(bg.alpha(),0);
  assert.equal(f.host.fill,clear);
  assert.equal(f.content.fill,clear);
  assert.equal(f.created,0);
});

test('a queued music resize repairs the material and content in the same callback',()=>{
  for (const mode of ['Transparent','Liquid Glass','Glass Lite']) {
    const f=fixture(mode,{rounded:true,prefs:{rim:'RGB'}});
    const {bg,vc}=controllerBackground(f);
    setActivity(f,true,()=>{},vc);
    const before=f.win.scans, count=f.created, surface=f.host.children[0], fx=animation(surface);
    const layout=f.hooks.get(f.host.type+':layoutSubviews');
    for(let i=0;i<24;i++) {
      layout(f.host,()=>{
        bg.opacity=i%2?0.8:0;
        bg.animations.opacity={};
        f.content.fill=black;
      });
      assert.equal(bg.alpha(),0);
      assert.equal(bg.animations.opacity,undefined);
      assert.equal(f.content.fill,clear);
      assert.equal(animation(surface),fx);
    }
    assert.equal(f.win.scans,before);
    assert.equal(f.created,count);
    drain(f);
    f.toggle(false);
    assert.equal(bg.alpha(),0.8);
  }
});

test('a repeated content event with unchanged state cannot expose the black plate',()=>{
  const f=fixture('Transparent',{rounded:true});
  const {bg,vc}=controllerBackground(f);
  setActivity(f,true,()=>{},vc);
  const scans=f.win.scans;
  setActivity(f,true,()=>{bg.opacity=1; f.host.fill=f.content.fill=black;},vc);
  assert.equal(bg.alpha(),0);
  assert.equal(f.host.fill,clear);
  assert.equal(f.content.fill,clear);
  assert.equal(f.win.scans,scans);
});

test('a late idle repaint after the handoff ends does not wait for periodic window discovery',()=>{
  const f=fixture('Transparent',{rounded:true,prefs:{rim:'Tắt'}});
  const {bg,vc}=controllerBackground(f);
  setActivity(f,false,()=>{},vc);
  drain(f); f.tick(7);
  const before=f.win.scans, searches=f.searches;
  bg.opacity=1;
  f.content.fill=black;
  f.tick(1);
  assert.equal(bg.alpha(),0);
  assert.equal(f.content.fill,clear);
  assert.equal(f.win.scans,before);
  assert.equal(f.searches,searches);
  assert.equal(f.created,0);
});

test('a field-only controller can supply a background without a getter, including after replacement',()=>{
  const f=fixture('Transparent',{rounded:true,directFields:true,prefs:{rim:'Tắt',diagnostics:true}});
  const {bg,vc}=controllerBackground(f);
  delete vc._containerBackgroundParent;
  let field=bg, checks=0;
  vc._ivarDescription=()=>{ checks++; return 'in SBSystemApertureViewController:\n  _containerBackgroundParent (UIView*): test-private-data'; };
  vc.valueForKey_=key=>{assert.equal(key,'containerBackgroundParent');return field;};
  setActivity(f,false,()=>{},vc);
  assert.equal(bg.alpha(),0);
  drain(f);
  field=withAlpha(new View('UIView',[new View('MTMaterialView')]));
  f.win.insertSubview_atIndex_(field,0);
  setActivity(f,true,()=>{},vc);
  assert.equal(field.alpha(),0);
  drain(f);
  assert.equal(checks,1);
  assert.doesNotMatch(f.logs.join(' '),/test-private-data/);
  assert.equal(f.created,0);
  f.toggle(false);
  assert.equal(field.alpha(),1);
});

test('no blind field reads when the field is absent, unrelated, disabled or ambiguous',()=>{
  for(const [enabled,description] of [[false,'_containerBackgroundParent (UIView*):'],
    [true,'_containerBackgroundParentOther (UIView*):'],[true,'_containerBackgroundParent (float):'],
    [true,'_other (NSString*): _containerBackgroundParent (UIView*):'],[true,'']]) {
    const f=fixture('Transparent',{directFields:enabled});
    const {bg,vc}=controllerBackground(f);
    delete vc._containerBackgroundParent;
    let calls=0;
    vc._ivarDescription=()=>description;
    vc.valueForKey_=()=>{calls++;return bg;};
    setActivity(f,true,()=>{},vc); drain(f);
    assert.equal(calls,0);
    assert.equal(bg.alpha(),1);
  }
});

test('gain-map frame changes are handled synchronously, never detaching or hiding content',()=>{
  const f=fixture('Transparent',{rounded:true});
  const hook=f.hooks.get('_SBGainMapView:setFrame:');
  const scans=f.win.scans;
  for(let i=0;i<60;i++) {
    const frame=[10,2,130+i,35];
    assert.equal(hook(f.gain,()=>{f.gain.box=frame; f.gain.hidden=false;return 27;},frame),27);
    assert.equal(f.gain.hidden,true);
    assert.equal(f.gain.parent,f.win);
    assert.equal(f.gain.box,frame);
  }
  const mixed=new View('_SBGainMapView',[new View('SBPrivacyIndicatorView')]);
  f.win.insertSubview_atIndex_(mixed,0);
  hook(mixed,()=>{});
  assert.equal(mixed.hidden,false);
  const other=new View('_SBGainMapView');
  new View('UIWindow',[other]);
  hook(other,()=>{});
  assert.equal(other.hidden,false);
  assert.equal(f.win.scans,scans);
  f.toggle(false);
  hook(f.gain,()=>{});
  assert.equal(f.gain.hidden,false);
});

test('a black shadow fade is cleared even when its final opacity is already zero',()=>{
  const f=fixture('Transparent',{rounded:true});
  const v=f.host;
  v.shadowOpacity=()=>0;
  v.shadowColor=()=>1;
  v.animations={shadowOpacity:{},position:{},opacity:{},transform:{}};
  setActivity(f,false);
  assert.deepEqual(v.animations,{position:{},opacity:{},transform:{}});
});

test('a reused group with new artwork must not be muted during a queued layout',()=>{
  const f=fixture('Transparent',{rounded:true});
  const {bg,vc}=controllerBackground(f);
  setActivity(f,true,()=>{},vc);
  const art=new View('UIImageView');
  const layout=f.hooks.get(f.host.type+':layoutSubviews');
  layout(f.host,()=>{ bg.insertSubview_atIndex_(art,0); bg.opacity=1; });
  assert.equal(bg.alpha(),1);
  assert.equal(art.hidden,false);
  drain(f);
  assert.equal(bg.alpha(),1);
});

const neutral = (s) => ({isEqual_(v){return v===this;},toString:()=>s,CGColor(){return this;}});
test('gray Island repaints are intercepted before the first frame while other colors survive',()=>{
  const f=fixture('Transparent',{rounded:true,prefs:{rim:'Tắt'}});
  const colors=['UIExtendedGrayColorSpace 0.35 0.85','UIExtendedSRGBColorSpace 0.42 0.42 0.42 1',
    'UIDisplayP3ColorSpace 0.19 0.19 0.19 0.6'].map(neutral);
  const accent=neutral('UIExtendedSRGBColorSpace 0.22 0.1 0.06 1');
  for (const v of [f.host,f.content]) {
    const setter=f.hooks.get(v.type+':setBackgroundColor:');
    for (const c of [accent,...colors]) {
      let applied;
      setter(v,(arg=c)=>{applied=arg; v.fill=arg;},c);
      assert.equal(applied,c===accent?accent:undefined);
      assert.equal(v.fill,c===accent?accent:clear);
    }
  }
  assert.equal(f.created,0);
  f.toggle(false);
  assert.equal(f.content.fill,colors.at(-1));
  assert.equal(f.host.fill,colors.at(-1));
});
test('a keyed gray crossfade cannot survive a clear model or cancel geometry and opacity',()=>{
  const f=fixture('Transparent',{rounded:true,prefs:{rim:'Tắt'}});
  const backing=new View('CALayer');
  f.host.layer=()=>backing;
  const gray=neutral('UIExtendedGrayColorSpace 0.4 0.7');
  backing.fill=2;
  backing.presentationLayer=()=>({backgroundColor:()=>gray});
  backing.animationKeys=()=>Object.keys(backing.animations);
  backing.animations={transitionFill:Object.assign(new View('CABasicAnimation'),{keyPath:()=>'backgroundColor'}),position:{},opacity:{},group:{},bounds:{}};
  setActivity(f,true);
  assert.deepEqual(Object.keys(backing.animations),['position','opacity','group','bounds']);
  assert.equal(backing.fill,2);
  assert.equal(f.created,0);
});
test('independent gray layer fades during back-to-back app opens preserve the selected tint',()=>{
  for(const mode of ['Transparent','Glass Lite','Liquid Glass']) {
    const f=fixture(mode,{rounded:true,prefs:{tint:15}});
    const layer=new View('CALayer');
    f.host.layer=()=>layer; layer.corner=18;
    const gray=neutral('UIExtendedSRGBColorSpace 0.33 0.33 0.33 1');
    for(let i=0;i<5;i++){
      setActivity(f,!!(i%2),()=>{layer.fill=gray;});
      if(mode==='Glass Lite') assert.deepEqual(Array.from(layer.fill),[0,.15]);
      else assert.equal(layer.fill,2);
    }
    drain(f);
    f.toggle(false); assert.equal(layer.fill,gray);
  }
});
function flashlightFixture(f,name='FlashlightUI.FlashlightActivityView') {
  const bg=new View('UIView'), icon=new View('UIImageView'), beam=new View('FlashlightBeamView');
  const slider=new View('UISlider'), privacy=new View('SBPrivacyIndicatorView');
  const root=new View(name,[bg,icon,beam,slider,privacy]);
  bg.interactive=false;
  const artwork=[icon,beam,slider,privacy];
  for (const v of [root,bg,...artwork]) v.fill=black;
  f.content.insertSubview_atIndex_(root,0);
  return {bg,root,artwork};
}
test('compact and expanded flashlight backings clear even without the music repair option',()=>{
  const f=fixture('Transparent',{rounded:true,prefs:{rim:'Tắt',wave:false,diagnostics:true}});
  const {bg,root,artwork}=flashlightFixture(f);
  for(const box of [[0,0,36,36],[0,0,280,184]]) {
    root.box=bg.box=box;
    root.fill=bg.fill=black;
    setActivity(f,true); drain(f);
    for (const v of [root,bg]) {
      assert.equal(v.fill,clear); assert.equal(v.hidden,false); assert.equal(v.opaque,false);
    }
    for(const v of artwork) {
      assert.equal(v.fill,black); assert.equal(v.hidden,false); assert.equal(v.interactive,true);
    }
    assert.equal(root.interactive,true);
  }
  assert.match(f.logs.join(' '),/torch=[1-9]/);
  assert.equal(f.created,0);
  f.toggle(false);
  for(const v of [bg,root]) { assert.equal(v.fill,black); assert.equal(v.opaque,true); }
});
test('a flashlight hosting controller can identify an otherwise generic surface',()=>{
  const f=fixture('Transparent');
  const {root,bg}=flashlightFixture(f,'_UIHostingView');
  const vc=new View('FlashlightUI.FlashlightViewController');
  vc.viewIfLoaded=()=>root; root.nextResponder=()=>vc;
  f.tick();
  assert.equal(bg.fill,clear);
  assert.equal(root.fill,clear);
  root.fill=bg.fill=black;
  f.tick(1);
  assert.equal(root.fill,clear);
  assert.equal(bg.fill,clear);
});

test('only full-size inactive neutral plates behind the Island are hidden across refreshes',()=>{
  const f=fixture('Transparent',{rounded:true});
  const gray=neutral('UIExtendedGrayColorSpace 0.33 1');
  const plate=()=>{
    const v=new View('UIView');
    v.fill=gray;v.interactive=false;
    return v;
  };
  const inner=plate(), outer=plate(), active=plate(), offset=plate(), above=plate(), tiny=plate();
  active.interactive=true; offset.position=[5,0,122,36];tiny.box=[0,0,30,30];
  f.win.insertSubview_atIndex_(outer,0);
  f.win.insertSubview_atIndex_(active,0);
  f.win.insertSubview_atIndex_(offset,0);
  f.win.insertSubview_atIndex_(tiny,0);
  f.win.insertSubview_atIndex_(above,f.win.children.length);
  f.host.insertSubview_atIndex_(inner,1);
  for(let i=0;i<3;i++) {
    setActivity(f,i%2===0);drain(f);
    assert.equal(inner.hidden,true);
    assert.equal(outer.hidden,true);
    for(const v of [active,offset,above,tiny]) assert.equal(v.hidden,false);
  }
  inner.insertSubview_atIndex_(new View('UIImageView'),0);
  f.tick();
  assert.equal(inner.hidden,false);
  f.toggle(false);
  assert.equal(outer.hidden,false);
});
test('flashlight arrives without waiting for discovery and supports live opt-out and restoration',()=>{
  const f=fixture('Transparent',{rounded:true,prefs:{rim:'Tắt'}});
  const {root,bg}=flashlightFixture(f);
  const scans=f.win.scans;
  const added=f.hooks.get(f.content.type+':didAddSubview:');
  assert.equal(added(f.content,()=>31,root),31);
  assert.equal(root.fill,clear);
  assert.equal(bg.fill,clear);
  assert.equal(f.win.scans,scans);
  drain(f);
  for (const enabled of [false,true,false,true]) {
    f.prefs.torch=enabled;f.change();
    assert.equal(root.fill,enabled?clear:black);
    assert.equal(bg.fill,enabled?clear:black);
    assert.equal(f.host.fill,clear);
  }
  f.toggle(false);drain(f);
  assert.equal(root.fill,black);
  assert.equal(bg.fill,black);
  assert.equal(f.created,0);
});
test('a dedicated flashlight material can fade without dimming a control or a privacy glyph',()=>{
  const f=fixture('Transparent');
  const {root,artwork}=flashlightFixture(f);
  const material=withAlpha(new View('MTMaterialView',[new View('_UIBackdropView')]),0.7);
  material.interactive=false;
  root.insertSubview_atIndex_(material,0);
  f.tick();
  assert.equal(material.alpha(),0);
  assert.equal(root.hidden,false);
  material.insertSubview_atIndex_(new View('SBPrivacyIndicatorView'),0);
  f.tick();
  assert.equal(material.alpha(),0.7);
  for (const v of artwork) assert.equal(v.fill,black);
});
test('opaque artwork, unrelated activities and remote flashlight content remain unchanged',()=>{
  for(const name of ['FlashlightUI.FlashlightBeamView','FlashlightUI.FlashlightIconView',
      'FlashlightUI.FlashlightButton','FlashlightUI.FlashlightRemoteView','MusicActivityView','UnknownView']) {
    const f=fixture('Transparent',{rounded:true,prefs:{diagnostics:true}});
    const {root,bg}=flashlightFixture(f,name);
    f.tick();
    assert.equal(root.fill,black,name);
    assert.equal(bg.fill,black,name);
    assert.equal(root.opaque,true,name);
    assert.match(f.logs.join(' '),/torch=0/);
  }
});
test('a gray fade does not cancel a grouped animation or change non-background keys',()=>{
  const f=fixture('Transparent');
  const layer=new View('CALayer');
  layer.fill=2;
  layer.presentationLayer=()=>({backgroundColor:()=>neutral('UIExtendedGrayColorSpace 0.2 1')});
  layer.animationKeys=()=>Object.keys(layer.animations);
  const group=Object.assign(new View('CAAnimationGroup'),{animations:()=>[{},{}]});
  layer.animations={backgroundColor:group,bounds:{},other:{}};
  f.content.layer=()=>layer;
  setActivity(f,true);
  assert.equal(layer.animations.backgroundColor,group);
  assert.deepEqual(Object.keys(layer.animations),['backgroundColor','bounds','other']);
});

test('Original renders static and all five effects directly on the system shape with no glass',()=>{
  const f=fixture('Original',{rounded:true,prefs:{rim:'Tắt'}});
  const {host,content,gain}=f;
  const baseline=host.animations.position={};
  host.paintLog=[]; content.paintLog=[];
  content.fill=black; host.width=1.5;host.stroke=1;
  const {bg,vc}=controllerBackground(f);
  const torch=flashlightFixture(f);
  for(const style of ['Tĩnh',...motionStyles]) {
    select(f,style,{accent:'Red',strength:60,line:2,tint:80});
    assert.equal(host.width,2);
    assert.deepEqual(host.stroke,[1,66/255,65/255,.6]);
    assert.equal(!!animation(host),style!=='Tĩnh');
    for (const playing of [true,false]) {
      setActivity(f,playing,()=>{},vc); drain(f);
      assert.equal(host.fill,black);
      assert.equal(content.fill,black);
      assert.equal(host.opaque,true);
      assert.equal(gain.hidden,false);
      assert.equal(bg.alpha(),1);
      assert.equal(torch.bg.fill,black);
      assert.equal(host.animations.position,baseline);
      assert.equal(host.children.length,1);
      assert.equal(host.layers.length,0);
    }
  }
  select(f,'Tắt'); f.tick(25);
  assert.equal(host.width,1.5);
  assert.equal(host.stroke,1);
  assert.equal(animation(host),undefined);
  assert.deepEqual(host.paintLog,[]);
  assert.deepEqual(content.paintLog,[]);
  assert.equal(f.created,0);
});

test('switching to Original removes every decoration and resets the background before applying a rim',()=>{
  for(const mode of ['Transparent','Liquid Glass','Glass Lite']) {
    const f=fixture(mode,{rounded:true,prefs:{rim:'RGB',line:2}});
    const overlay=f.host.children[0];
    setActivity(f,true);
    f.prefs.mode='Original';f.change();drain(f);
    assert.equal(overlay.parent,null);
    assert.equal(animation(overlay),undefined);
    assert.equal(f.host.fill,black);
    assert.equal(f.gain.hidden,false);
    assert.equal(f.host.width,2);
    assert.equal(animation(f.host).key,'borderColor');
    assert.deepEqual(f.host.children,[f.content]);
    f.prefs.mode=mode; f.change();
    assert.equal(f.host.width,0);
    assert.equal(animation(f.host),undefined);
    assert.equal(f.host.children.length,2);
    assert.equal(f.gain.hidden,true);
  }
});

test('Original can hide only its own rim while empty, then recover on a replacement Island',()=>{
  const f=fixture('Original',{rounded:true,prefs:{rim:'RGB',minimal:true}});
  setActivity(f,false); drain(f);
  assert.equal(f.host.width,0);
  assert.equal(f.host.hidden,false);
  assert.equal(f.host.fill,black);
  setActivity(f,true); drain(f);
  assert.equal(f.host.width,1);
  const host=new View(f.host.type);
  host.corner=19;host.fill=black;
  const win=new View(f.win.type,[host]);
  f.win.hidden=true;
  f.windows.splice(0,1,win);
  f.hooks.get(win.type+':setHidden:')(win,()=>{},false);
  assert.equal(host.width,1);
  assert.equal(host.fill,black);
  drain(f);
  assert.equal(animation(f.host),undefined);
  assert.equal(f.host.width,0);
  f.toggle(false);drain(f);
  assert.equal(host.width,0);
  assert.equal(animation(host),undefined);
  assert.equal(f.created,0);
});

test('Original passes background setters, visibility and the flashlight through even on queued frames',()=>{
  const f=fixture('Original',{rounded:true,prefs:{rim:'RGB'}});
  const {host,gain,content}=f, {root,bg}=flashlightFixture(f);
  const setter=f.hooks.get(host.type+':setBackgroundColor:');
  const show=f.hooks.get(gain.type+':setHidden:');
  const layout=f.hooks.get(host.type+':layoutSubviews');
  const ash=neutral('UIExtendedGrayColorSpace 0.25 1');
  f.hooks.get(content.type+':didAddSubview:')(content,()=>{},root);
  f.hooks.get(host.type+':didMoveToWindow')(host,()=>{});
  f.hooks.get(gain.type+':didMoveToWindow')(gain,()=>{});
  f.hooks.get(gain.type+':setFrame:')(gain,()=>{});
  for(let i=0;i<40;i++){
    layout(host,()=>{
      setter(host,(value=ash)=>host.setBackgroundColor_(value),ash);
      show(gain,(value=false)=>gain.setHidden_(value),false);
    });
    assert.equal(host.fill,ash);
    assert.equal(gain.hidden,false);
    assert.equal(host.width,1);
  }
  drain(f); f.tick(20);
  assert.equal(root.fill,black);
  assert.equal(bg.fill,black);
  assert.equal(host.fill,ash);
  assert.equal(host.opaque,true);
  assert.equal(f.created,0);
});

test('Original follows a rounded inner layer and never paints a square border on a flat host',()=>{
  const f=fixture('Original',{prefs:{rim:'Tĩnh'}});
  const {host,content}=f;
  assert.equal(host.borderWidth(),0);
  content.corner=18;
  f.layout=()=>f.hooks.get(host.type+':layoutSubviews')(host,()=>{});
  f.layout(); drain(f);
  assert.equal(content.borderWidth(),1);
  assert.equal(host.corner,0);
  content.box=[0,0,22,22]; f.layout(); drain(f);
  assert.equal(content.borderWidth(),0);
  assert.equal(host.borderWidth(),0);
  host.corner=18; f.layout(); drain(f);
  assert.equal(host.width,1);
  f.toggle(false);
  assert.equal(host.borderWidth(),0);
  assert.equal(f.created,0);
});

test('Original sliders, missed preferences and fallback are independent of glass settings',()=>{
  const f=fixture('Original',{rounded:true,noAnimation:true,prefs:{rim:'Tắt'}});
  f.prefs.rim='RGB';f.tick(1);
  assert.equal(f.host.width,1);
  const count=f.searches;
  for(let i=0;i<25;i++) {
    f.prefs.line=i%2?1:2;
    f.prefs.tint=i*3; f.change();
    assert.equal(f.host.width,f.prefs.line);
    assert.equal(f.host.fill,black);
  }
  assert.equal(f.searches,count);
  f.prefs.rim='Tắt';f.change();drain(f);
  assert.equal(f.host.width,0);
  assert.equal(f.host.stroke,null);
  assert.equal(f.timers.size,1);
  assert.equal(f.created,0);
});

test('Original restores a replaced layer and repairs a static border color without scanning',()=>{
  const f=fixture('Original',{rounded:true,prefs:{rim:'Tĩnh',accent:'Mint',line:2}});
  const {host,win}=f;
  const before=win.scans;
  host.stroke=1; f.tick(1);
  assert.deepEqual(host.stroke,[60/255,247/255,175/255,.85]);
  assert.equal(win.scans,before);
  const layer=new View('CALayer');
  layer.corner=20; layer.width=0.5; layer.stroke=1;
  host.layer=()=>layer;
  f.tick(1);
  assert.equal(host.width,0);
  assert.equal(host.stroke,null);
  assert.equal(layer.width,2);
  assert.equal(layer.corner,20);
  f.toggle(false);
  assert.equal(layer.width,0.5);
  assert.equal(layer.stroke,1);
  assert.equal(f.created,0);
});

function musicHost(f, width, height) {
  const player=new View(f.host.type,[new View(f.content.type,[new View('MRUArtworkView')])]);
  player.corner=height>64 ? 32 : 18;
  player.box=[0,0,width,height];
  player.fill=black;
  player.position=[(375-width)/2,0,width,height];
  return player;
}

for (const [size,w,h] of [['compact',216,36],['expanded',345,164]]) {
  test('Original keeps a single '+size+' music rim and restores the idle Island on collapse',()=>{
    const f=fixture('Original',{rounded:true,prefs:{rim:'RGB',line:2}});
    f.host.position=[126.5,0,122,36];
    f.host.paintLog=[];
    const player=musicHost(f,w,h);
    f.win.insertSubview_atIndex_(player,2);
    setActivity(f,true);
    assert.equal(f.host.borderWidth(),0);
    assert.equal(animation(f.host),undefined);
    assert.equal(f.host.fill,clear);
    assert.equal(f.host.opaque,false);
    assert.equal(f.host.hidden,false);
    assert.equal(f.content.hidden,false);
    assert.equal(player.fill,black);
    assert.equal(player.borderWidth(),2);
    assert.ok(animation(player));
    drain(f);
    assert.equal(f.host.borderWidth(),0);
    f.tick(20);
    assert.deepEqual(f.host.paintLog,[clear]);
    player.removeFromSuperview();
    setActivity(f,false);
    assert.equal(f.host.fill,black);
    assert.equal(f.host.opaque,true);
    assert.ok(animation(f.host));
    assert.equal(player.borderWidth(),0);
    drain(f);
    assert.equal(f.created,0);
  });
  test('Original removes only a redundant black plate inside the '+size+' player',()=>{
    const f=fixture('Original',{rounded:true,prefs:{rim:'Tĩnh'}});
    f.host.box=[0,0,w,h];
    f.host.position=[(375-w)/2,0,w,h];
    const plate=new View('UIView');
    plate.position=[126.5,(h-36)/2,122,36];
    plate.interactive=false; plate.fill=black;
    f.win.insertSubview_atIndex_(plate,0);
    const control=new View('UIView');
    control.position=plate.position;control.fill=black;
    f.host.insertSubview_atIndex_(control,0);
    setActivity(f,true);
    assert.equal(plate.hidden,true);
    assert.equal(f.host.fill,black);
    assert.equal(control.hidden,false);
    assert.equal(f.host.width,1);
    assert.equal(f.created,0);
    drain(f);
    plate.insertSubview_atIndex_(new View('UIImageView'),0);
    f.tick(1);
    assert.equal(plate.hidden,false);
  });
}

test('Original handles separate aperture windows, split activities and repeated layouts',()=>{
  const f=fixture('Original',{rounded:true,prefs:{rim:'RGB'}});
  f.host.position=[126.5,0,122,36];
  const player=musicHost(f,216,36);
  const win=new View(f.win.type,[player]);
  f.windows.push(win);
  const show=f.hooks.get(win.type+':setHidden:');
  show(win,()=>{},false);
  assert.equal(f.host.borderWidth(),0);
  drain(f);
  const scans=win.scans;
  const layout=f.hooks.get(player.type+':layoutSubviews');
  for (let i=0;i<120;i++) layout(player,()=>{});
  assert.equal(win.scans,scans);
  assert.equal(f.queue.length,1);
  show(win,()=>{win.hidden=true;},true);
  assert.equal(f.host.borderWidth(),1);
  assert.equal(f.host.fill,black);
  player.position=[152,0,216,36];
  f.host.position=[10,0,122,36];
  show(win,()=>{win.hidden=false;},false);
  drain(f);
  assert.equal(f.host.borderWidth(),1);
  assert.equal(player.borderWidth(),1);
  assert.equal(f.host.fill,black);
});

test('Original keeps the outer background and restores inner layers on resize and disable',()=>{
  const f=fixture('Original',{rounded:true,prefs:{rim:'RGB'}});
  const {host,content,gain}=f;
  gain.position=content.position=[126.5,0,122,36];
  content.fill=black;
  host.position=[79.5,0,216,36];
  host.box=[0,0,216,36];
  const systemAnimation=host.animations.bounds={};
  setActivity(f,true);
  assert.equal(gain.hidden,true);
  assert.equal(content.fill,clear);
  assert.equal(content.hidden,false);
  assert.equal(host.fill,black);
  drain(f);
  host.box=[0,0,122,36];host.position=content.position;
  const layout=f.hooks.get(host.type+':layoutSubviews');
  layout(host,()=>{});
  assert.equal(content.fill,black);
  assert.equal(gain.hidden,false);
  drain(f);
  host.position=[15,0,345,164];host.box=[0,0,345,164];
  layout(host,()=>{});
  assert.equal(content.fill,clear);
  assert.equal(gain.hidden,true);
  assert.equal(host.animations.bounds,systemAnimation);
  select(f,'Tắt');drain(f);
  assert.equal(content.fill,black);
  assert.equal(content.opaque,true);
  assert.equal(gain.hidden,false);
  assert.equal(host.width,0);
  assert.equal(f.created,0);
});

test('Original measures window offsets and ignores invisible players and previously hidden plates',()=>{
  const f=fixture('Original',{rounded:true,prefs:{rim:'Tĩnh'}});
  f.host.position=[126.5,0,122,36];
  const player=musicHost(f,216,36);
  player.position=[0,0,216,36];
  const win=new View(f.win.type,[player]);
  win.convertRect_toWindow_=([x,y,w,h],other)=>{
    assert.equal(other,f.win);
    return [x+79.5,y,w,h];
  };
  const plate=new View('UIView');
  plate.position=f.host.position;plate.interactive=false;plate.fill=black;plate.hidden=true;
  f.win.insertSubview_atIndex_(plate,0);
  win.alpha=()=>0;
  f.windows.push(win);
  setActivity(f,true);drain(f);
  assert.equal(f.host.width,1);
  assert.equal(f.host.fill,black);
  win.alpha=()=>1;
  f.tick(1);
  assert.equal(f.host.width,0);
  assert.equal(f.host.fill,clear);
  assert.equal(player.width,1);
  f.toggle(false);
  assert.equal(f.host.fill,black);
  assert.equal(plate.hidden,true);
});
