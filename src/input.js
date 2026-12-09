/**
 * The controls, read the same way from the keyboard, a gamepad and the touch screen, as a stick and four face
 * buttons (named by where they sit on a pad: south, east, west, north) and sprint. What a button does depends on the
 * moment, and game.js decides that: at the line, south snaps the ball; with the quarterback holding it, the four buttons
 * throw to the four receivers; running with it, south spins and east stiff-arms; on defense, south dives (or jumps for
 * a pass in the air) and east switches to the man nearest the ball.
 *
 *   keyboard  arrows / WASD move · Shift sprint · Space south · E east · R west · F north
 *             1 2 3 4 also throw to the receivers marked 1-4 · T timeout · Esc / P pause · M mute
 *   gamepad   left stick or d-pad · RT or RB sprint · A/B/X/Y (by place) · Start pause · Back timeout
 *   touch     the stick on the left, the buttons on the right (ui.js draws them and calls press/stick)
 *
 * In the menus the stick, the d-pad or the arrow keys move a highlight, south presses it and east goes back (`menu`).
 * The prompts on screen name the buttons of whatever was used last (`labelFor`): the keys, or the pad's own names.
 */
import { activePad, readPad, padFamily, padLabel, PAD } from 'madness-engine/gamepad';

const FACE = ['south', 'east', 'west', 'north'];
const KEY_FACE = { ' ': 'south', enter: 'south', e: 'east', r: 'west', f: 'north', 1: 't1', 2: 't2', 3: 't3', 4: 't4' };

// What each control is called, for the prompts.
const KEY_LABEL = { south: 'Space', east: 'E', west: 'R', north: 'F', sprint: 'Shift', move: 'WASD / arrows', aim: 'Left / right', pause: 'Esc', timeout: 'T', mute: 'M', t1: '1', t2: '2', t3: '3', t4: '4' };
const PAD_NAME = { sprint: 'rt', pause: 'start', timeout: 'back', t1: 'south', t2: 'east', t3: 'west', t4: 'north' };

/**
 * What control `name` is called on `device` ('keyboard', 'pad' or 'touch'): on a pad, by its family's names (A on an
 * Xbox pad is ✕ on a PlayStation one). Names: south, east, west, north, sprint, move, aim, pause, timeout, mute, t1..t4.
 */
export function labelFor(name, device = 'keyboard', family = 'xbox') {
  if (device !== 'pad') return KEY_LABEL[name] ?? name;
  if (name === 'move') return 'Left stick';
  if (name === 'aim') return 'Left stick';
  if (name === 'mute') return '';
  return padLabel(PAD_NAME[name] ?? name, family);
}

export function createInput(handlers = {}) {
  const keys = new Set();
  const queue = [];
  const touch = { x: 0, y: 0, on: false, sprint: false };
  let padWas = new Set();
  // (A phone or a tablet starts out as touch, until a key or a pad is used.)
  let lastDevice = globalThis.matchMedia?.('(pointer: coarse)').matches ? 'touch' : 'keyboard', family = 'xbox';
  // The menus' step: which way the stick or the keys were last pushed, and when it repeats.
  let navWas = '', navT = 0;
  const NAV_KEYS = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] };
  const navKeys = new Set();

  addEventListener('gamepadconnected', (e) => {
    family = padFamily(e.gamepad?.id);
    handlers.connected?.(family);
  });

  addEventListener('keydown', (e) => {
    if (e.target?.tagName === 'INPUT' && e.target.type !== 'range') return;
    const k = e.key.toLowerCase();
    lastDevice = 'keyboard';
    if (k === 'escape' || k === 'p') { handlers.menuKey?.(); handlers.pause?.(); return; }
    if (k === 'm') { handlers.mute?.(); return; }
    if (handlers.blocked?.()) {
      // A menu: the arrows move its highlight (the step is read in `menu`).
      if (NAV_KEYS[k] && !(e.target?.type === 'range' && (k === 'arrowleft' || k === 'arrowright'))) { e.preventDefault(); navKeys.add(k); }
      return;
    }
    if (k === 't' && !e.repeat) { handlers.timeout?.(); return; }
    const face = KEY_FACE[k];
    if (face && !e.repeat) {
      e.preventDefault();
      if (e.target?.tagName === 'BUTTON') e.target.blur();
      queue.push(face);
      return;
    }
    keys.add(k);
    if (k.startsWith('arrow') || k === ' ') e.preventDefault();
  });
  addEventListener('keyup', (e) => { keys.delete(e.key.toLowerCase()); navKeys.delete(e.key.toLowerCase()); });
  addEventListener('blur', () => { keys.clear(); navKeys.clear(); });

  const has = (...ks) => ks.some((k) => keys.has(k));

  return {
    get device() { return lastDevice; },
    /** The family of the pad played with ('xbox', 'playstation', 'nintendo' or 'generic'), for its buttons' names. */
    get family() { return family; },
    /** What control `name` is called on what was used last. */
    label(name) { return labelFor(name, lastDevice, family); },
    /**
     * The menus, read once a frame while one is open (instead of `read`): `step` is a push of the stick, the d-pad or
     * the arrow keys as one step [dx, dy] (y down), repeated while it is held; `pressed`, the pad's buttons pressed.
     */
    menu(dt) {
      let mx = 0, my = 0;
      const pressed = [];
      for (const k of navKeys) { mx += NAV_KEYS[k][0]; my += NAV_KEYS[k][1]; }
      if (navKeys.size) lastDevice = 'keyboard';
      const pad = activePad();
      if (pad) {
        family = padFamily(pad.id);
        const r = readPad(pad);
        const [lx, ly] = r.left;
        const dx = (r.held('right') ? 1 : 0) - (r.held('left') ? 1 : 0), dy = (r.held('down') ? 1 : 0) - (r.held('up') ? 1 : 0);
        if (Math.hypot(lx, ly) > 0.5 || dx || dy) { mx += lx + dx; my += -ly + dy; lastDevice = 'pad'; }
        const now = new Set();
        for (const name of [...FACE, 'start', 'back']) if (r.held(name)) now.add(name);
        for (const name of now) if (!padWas.has(name)) { pressed.push(name); lastDevice = 'pad'; }
        padWas = now;
      }
      const sx = Math.abs(mx) > 0.5 ? Math.sign(mx) : 0, sy = Math.abs(my) > 0.5 ? Math.sign(my) : 0;
      const key = `${sx},${sy}`;
      let step = null;
      if (sx || sy) {
        if (key !== navWas) { step = [sx, sy]; navT = 0.4; } else if ((navT -= dt) <= 0) { step = [sx, sy]; navT = 0.13; }
      }
      navWas = key;
      queue.length = 0;
      return { step, pressed };
    },
    /** The touch stick: x, y in −1..1 (y up), or released. */
    stick(x, y, on) { touch.x = x; touch.y = y; touch.on = on; touch.sprint = on && Math.hypot(x, y) > 0.92; lastDevice = 'touch'; },
    /** A touch button. */
    press(name) { queue.push(name); lastDevice = 'touch'; },
    /** This frame's controls: { move: [x, y] screen-relative (y up), sprint, pressed: [names] }. */
    read() {
      let mx = 0, my = 0, sprint = false;
      if (has('arrowleft', 'a')) mx -= 1;
      if (has('arrowright', 'd')) mx += 1;
      if (has('arrowup', 'w')) my += 1;
      if (has('arrowdown', 's')) my -= 1;
      if (has('shift')) sprint = true;
      const l = Math.hypot(mx, my);
      if (l > 1) { mx /= l; my /= l; }
      if (touch.on) { mx = touch.x; my = touch.y; sprint = sprint || touch.sprint; }
      // The pad.
      const pad = activePad();
      if (pad) {
        family = padFamily(pad.id);
        const r = readPad(pad);
        const [lx, ly] = r.left;
        let dx = (r.held('right') ? 1 : 0) - (r.held('left') ? 1 : 0), dy = (r.held('up') ? 1 : 0) - (r.held('down') ? 1 : 0);
        if (Math.hypot(lx, ly) > 0.05 || dx || dy) { mx = lx + dx; my = ly + dy; lastDevice = 'pad'; }
        if (r.held('rt') || r.held('rb')) sprint = true;
        const now = new Set();
        for (const name of [...FACE, 'start', 'back']) if (r.held(name)) now.add(name);
        for (const name of now) {
          if (padWas.has(name)) continue;
          lastDevice = 'pad';
          if (name === 'start') handlers.pause?.();
          else if (name === 'back') handlers.timeout?.();
          else if (!handlers.blocked?.()) queue.push(name);
        }
        padWas = now;
      }
      const pressed = queue.splice(0);
      return { move: [mx, my], sprint, pressed };
    },
    clear() { queue.length = 0; },
    PAD,
  };
}
