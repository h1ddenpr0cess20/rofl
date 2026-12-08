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
 */
import { activePad, readPad, PAD } from 'madness-engine/gamepad';

const FACE = ['south', 'east', 'west', 'north'];
const KEY_FACE = { ' ': 'south', enter: 'south', e: 'east', r: 'west', f: 'north', 1: 't1', 2: 't2', 3: 't3', 4: 't4' };

export function createInput(handlers = {}) {
  const keys = new Set();
  const queue = [];
  const touch = { x: 0, y: 0, on: false, sprint: false };
  let padWas = new Set();
  let lastDevice = 'keyboard';

  addEventListener('keydown', (e) => {
    if (e.target?.tagName === 'INPUT' && e.target.type !== 'range') return;
    const k = e.key.toLowerCase();
    lastDevice = 'keyboard';
    if (k === 'escape' || k === 'p') { handlers.pause?.(); return; }
    if (k === 'm') { handlers.mute?.(); return; }
    if (handlers.blocked?.()) return;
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
  addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  addEventListener('blur', () => keys.clear());

  const has = (...ks) => ks.some((k) => keys.has(k));

  return {
    get device() { return lastDevice; },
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
