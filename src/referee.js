/**
 * The referee: a robot in the referee's gear (the engine's `referee`: a white shell striped in black, a white cap, a
 * whistle on a lanyard) who works every play. Before the snap he stands behind the offense, off to the
 * quarterback's right, as the white hat does; once the ball is past the line he trails it, off to one side, keeping
 * out of everybody's way; after the whistle he walks in toward the spot, or, for a play with a signal, stops where he
 * is, turns to the camera and gives it:
 *
 *   up      both arms straight up: a touchdown, a field goal or a try that is good
 *   wave    the arms swept back and forth across, low: an incomplete pass, a kick no good
 *   safety  the palms together over his head
 *
 * He is for the eye only: the play (sim/play.js) does not know he is there.
 */
import { createRobot } from 'madness-engine/people/robot';
import { JOINTS, FINGERS } from 'madness-engine/people/human/skeleton';
import { handFrame, reach } from 'madness-engine/people/human/carry';
import { toWorld, toField, FIELD } from './field.js';

/** The referee's finish: white resin with black trim, a silver frame, a white glow. */
export const REFEREE_FINISH = Object.freeze({ shell: 'resin', color: '#ececee', trim: '#121215', frame: 'silver', accent: '#ffd21f' });

const TOP = 7.6; // yd/s: as fast as he runs (slower than the players: he trails the play)
const ACC = 11; // yd/s²
const TURN = 7; // rad/s
const ROOM = 3; // yd: how close he lets anyone come before he steps away

/** What he signals for result `r` (sim/play.js), or null. */
export function signalFor(r) {
  if (!r) return null;
  if (r.kind === 'touchdown' || r.kind === 'fieldGoal') return 'up';
  if (r.kind === 'incomplete' || r.kind === 'fieldGoalMiss') return 'wave';
  if (r.kind === 'safety') return 'safety';
  return null;
}

/**
 * Where he wants to be in `play`: before the snap, his spot behind the offense; while the play is going, trailing the
 * ball; after the whistle, a few yards from where it ended. Field (x, y).
 */
export function spotFor(play, ref) {
  const { los, dir, ballX = 0, kind, ball } = play;
  const keep = (x, y) => [Math.max(-FIELD.half + 2, Math.min(FIELD.half - 2, x)), Math.max(-FIELD.endZone + 1, Math.min(FIELD.goal + FIELD.endZone - 1, y))];
  const a = ball.mode === 'air' ? ball.air : null;
  if (kind === 'kickoff') {
    // On the kicking team's side, off toward the sideline, out of the way of the coverage.
    if (play.t <= 0 || !ball.kicked) return keep(...toField(-18, -4, los, dir, ballX));
  } else if (!play.done && ball.owner === play.off && (ball.y - los) * dir < 1 && !(a && a.kind !== 'snap' && a.kind !== 'pitch')) {
    // His spot behind the offense, while the ball is back there with them (snapped, handed off, pitched, held):
    // deeper for a punt, behind the kicker for a field goal.
    const deep = kind === 'punt' ? -19 : kind === 'fieldGoal' ? -11 : -14;
    return keep(...toField(6, deep, los, dir, ballX));
  }
  if (play.done) {
    // Walked in toward where it ended, from the side he is on, short of the pile.
    const side = Math.sign(ref.x - ball.x) || 1;
    return keep(ball.x + side * 6, ball.y);
  }
  // Trailing the ball, behind it the way it is going (a pass, the way the offense goes; a kick, the way it flies; a
  // runner, the way his team goes) and off to the side he is on.
  const going = a ? (a.kind === 'pass' || a.kind === 'snap' || a.kind === 'pitch' ? (ball.owner === play.off ? dir : -dir) : Math.sign(a.y1 - a.y0) || dir)
    : ball.owner === play.off ? dir : -dir;
  const side = Math.sign(ref.x - ball.x) || 1;
  return keep(ball.x + side * 8, ball.y - going * 11);
}

export function createReferee(GFX, scene, { detail = 0.6 } = {}) {
  const bot = createRobot(GFX, { build: 'standard', gear: 'referee', detail, ...REFEREE_FINISH });
  bot.group.traverse?.((o) => { if (o.isMesh) o.castShadow = true; });
  bot.group.visible = false;
  scene.add(bot.group);
  bot.hands('relaxed', { hand: 'both' });

  const me = { x: 0, y: 0, vx: 0, vy: 0, face: 0, signal: null, signalT: 0, mem: {}, phase: Math.random() * 10 };
  let lastPlay = null;

  // The signals, posed over the clip (the engine's `after` hook): each hand brought to a place set from the chest.
  const HAND = { R: handFrame(JOINTS, FINGERS, -1), L: handFrame(JOINTS, FINGERS, 1) };
  function signal(k) {
    if (!me.signal) return;
    const u = Math.min(1, me.signalT / 0.35), e = u * u * (3 - 2 * u);
    k.compute();
    const M = k.matrices, i = k.index.get('chest') * 12;
    const at = (p) => [M[i] * p[0] + M[i + 1] * p[1] + M[i + 2] * p[2] + M[i + 3], M[i + 4] * p[0] + M[i + 5] * p[1] + M[i + 6] * p[2] + M[i + 7], M[i + 8] * p[0] + M[i + 9] * p[1] + M[i + 10] * p[2] + M[i + 11]];
    const dir = (d) => { const v = [M[i] * d[0] + M[i + 1] * d[1] + M[i + 2] * d[2], M[i + 4] * d[0] + M[i + 5] * d[1] + M[i + 6] * d[2], M[i + 8] * d[0] + M[i + 9] * d[1] + M[i + 10] * d[2]]; const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
    for (const S of ['L', 'R']) {
      const m = S === 'L' ? 1 : -1;
      // From the hand at his side (as the clip has it) to the signal.
      const rest = [m * 0.3, 0.9, 0.04];
      let want, palm, along;
      if (me.signal === 'up') { want = [m * 0.2, 2.08, 0.04]; palm = [-m, 0, 0]; along = [0, 1, 0]; }
      else if (me.signal === 'safety') { want = [m * 0.035, 1.98, 0.1]; palm = [-m, 0, 0]; along = [0, 1, 0]; }
      else {
        // Swept back and forth across in front of him, low, the arms crossing and opening.
        const s = Math.sin(me.signalT * 7.5);
        want = [m * (0.08 + 0.5 * (0.5 + 0.5 * s)), 1.02, 0.34 - 0.2 * (0.5 + 0.5 * s)]; palm = [0, -1, 0]; along = [m * 0.3, 0, 1];
      }
      const to = rest.map((r, j) => r + (want[j] - r) * e);
      me.mem[me.signal + S] = reach(k, S, { point: HAND[S].center, to: at(to), dirs: [[HAND[S].palm, dir(palm), 0.02], [HAND[S].along, dir(along), 0.015]] }, me.mem[me.signal + S] ?? null);
    }
  }
  bot.setStyle({ after: signal });

  /**
   * Moves him for `play` and poses him. `after`: the game's after-the-whistle state, if the whistle has gone;
   * `camera`: the camera, which he turns to for a signal.
   */
  function sync(play, dt, time, { after = null, camera = null } = {}) {
    bot.group.visible = true;
    if (play !== lastPlay) {
      // A new play: put him straight on his spot, facing downfield.
      lastPlay = play;
      [me.x, me.y] = spotFor(play, { x: 5 * play.dir, y: play.los });
      me.vx = me.vy = 0; me.face = play.dir > 0 ? 0 : Math.PI; me.signal = null; me.signalT = 0; me.mem = {};
    }
    // Where to go: for a play he has a signal for, nowhere (he gives it where he is); else his spot. Either way he steps
    // away from anybody too close, hardest from whoever is coming at him.
    const sig = after && play.done ? signalFor(play.result) : null;
    let [tx, ty] = sig ? [me.x, me.y] : spotFor(play, me);
    let crowded = false;
    // (Giving a signal he stands his ground, and steps clear only of someone right on him, briskly.)
    const room = sig ? 1.6 : ROOM;
    for (const p of play.players) {
      const dx = me.x - p.x, dy = me.y - p.y, d = Math.hypot(dx, dy);
      if (d >= room || d < 1e-3) continue;
      const toward = Math.max(0, -(p.vx * dx + p.vy * dy) / d); // how fast he is coming this way
      const push = (room - d) * ((sig ? 4 : 2) + toward * 0.35);
      tx += (dx / d) * push; ty += (dy / d) * push;
      crowded = true;
    }
    // Run to it, or walk once the whistle has gone (unless he must get out of the way); ease in as he gets there.
    const top = play.done && !crowded ? 2.6 : TOP;
    const gx = tx - me.x, gy = ty - me.y, gd = Math.hypot(gx, gy);
    const want = Math.min(top, gd * 2.2);
    const wx = gd > 1e-3 ? (gx / gd) * want : 0, wy = gd > 1e-3 ? (gy / gd) * want : 0;
    const k = Math.min(1, (ACC * dt) / Math.max(1e-3, Math.hypot(wx - me.vx, wy - me.vy)));
    me.vx += (wx - me.vx) * k; me.vy += (wy - me.vy) * k;
    me.x += me.vx * dt; me.y += me.vy * dt;
    const speed = Math.hypot(me.vx, me.vy);

    // The signal, once he has stopped.
    if (sig && speed < 1.5) { if (me.signal !== sig) { me.signal = sig; me.signalT = 0; me.mem = {}; } }
    else if (!sig) me.signal = null;
    if (me.signal) me.signalT += dt;

    // Which way he faces: where he goes, else the ball; for a signal, the camera.
    let face = me.face;
    const [wxm, , wzm] = toWorld(me.x, me.y);
    if (me.signal && camera) face = Math.atan2(-(camera.position.x - wxm), camera.position.z - wzm) + Math.PI;
    else if (speed > 0.8) face = Math.atan2(me.vx, me.vy);
    else face = Math.atan2(play.ball.x - me.x, play.ball.y - me.y);
    let d = face - me.face;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    me.face += Math.max(-TURN * dt, Math.min(TURN * dt, d));

    bot.group.position.set(wxm, 0, wzm);
    // (Field facing to world yaw, as the players: field +y is world −z.)
    bot.group.rotation.y = Math.PI - me.face;
    me.phase += dt;
    const clip = speed > 4.2 ? { clip: 'run', speed: speed / 8 } : speed > 0.5 ? { clip: 'walk', speed: Math.max(0.6, speed / 2.2) } : { clip: 'idle' };
    bot.pose({ ...clip, t: 0, time: me.phase });
  }

  function hide() { bot.group.visible = false; }

  return { bot, sync, hide, get x() { return me.x; }, get y() { return me.y; }, get signal() { return me.signal; } };
}
