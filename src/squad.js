/**
 * The robots on the field: eight in the standard build (whoever has the ball plays them) and eight in the heavy,
 * armored build (the defense; on a kickoff, the kicking team). Each is dressed in its team's finish when the ball
 * changes hands, put where the play says its player is, turned the way he faces, and posed by what he is doing:
 * set at the line, running, blocking, throwing, diving, down, celebrating.
 *
 * Posing a robot costs about as much as drawing it, so not all sixteen are posed every frame: the ball carrier and the
 * player's own man are, and the rest take turns within a budget.
 */
import { createRobot } from 'madness-engine/people/robot';
import { OFFENSE, DEFENSE, LINE, DLINE } from './roster.js';
import { toWorld, YD } from './field.js';
import { pose as carryPose, frame as carryFrame, HANDS, SNAP } from './carry.js';

const BUDGET = 6; // robots posed a frame besides the ones that always are

export function createSquad(GFX, scene, { detail = 0.6 } = {}) {
  const make = (build, pos) => {
    const bot = createRobot(GFX, { build, detail });
    bot.group.traverse?.((o) => { if (o.isMesh) o.castShadow = true; });
    scene.add(bot.group);
    return { bot, pos, build, clip: null, t: 0, phase: Math.random() * 10, last: 0, team: -1, unit: build === 'heavy' ? 'D' : 'O', face: 0, posedAt: -1, seed: Math.random() * 10, carry: null, hands: null, mem: {} };
  };
  const O = Object.fromEntries(OFFENSE.map((p) => [p, make('standard', p)]));
  const D = Object.fromEntries(DEFENSE.map((p) => [p, make('heavy', p)]));
  const all = [...Object.values(O), ...Object.values(D)];
  const dressed = { O: null, D: null };
  let turn = 0;

  // The player's man: a ring on the turf under him, as the broadcast games mark him, and a fainter one that pulses.
  const ringMat = new GFX.MeshBasicMaterial({ color: '#39d0ff', transparent: true, opacity: 0.85, depthWrite: false });
  const pulseMat = new GFX.MeshBasicMaterial({ color: '#39d0ff', transparent: true, opacity: 0.4, depthWrite: false });
  const ring = new GFX.Group();
  // (A torus pressed flat: the engine has no ring.)
  const flat = (geo, mat) => { const m = new GFX.Mesh(geo, mat); m.rotation.x = -Math.PI / 2; m.scale.z = 0.15; m.renderOrder = 2; ring.add(m); return m; };
  flat(new GFX.TorusGeometry(0.68, 0.06, 4, 48), ringMat);
  const pulse = flat(new GFX.TorusGeometry(0.83, 0.03, 4, 48), pulseMat);
  ring.position.y = 0.025;
  ring.visible = false;
  scene.add(ring);

  /** Dresses unit `unit` ('O' or 'D') in `team`'s finish (teams.js), or a finish given in full. */
  function dress(unit, team, finish = team.finish) {
    const set = unit === 'O' ? O : D;
    const key = team.id + JSON.stringify(finish);
    if (dressed[unit] === key) return;
    dressed[unit] = key;
    for (const v of Object.values(set)) {
      const b = v.bot;
      if (finish.shell === 'metal') b.setShell('metal', { metal: finish.metal });
      else if (finish.shell === 'wood') b.setShell('wood', { wood: finish.wood });
      else b.setShell('resin', { color: finish.color });
      b.setTrim(finish.trim); b.setFrame(finish.frame); b.setAccent(finish.accent);
    }
  }

  const fa = new GFX.Vector3(), fb = new GFX.Vector3(), fc = new GFX.Vector3(), inv = new GFX.Matrix4();
  const viewOf = (p) => (p.unit === 'O' ? O : D)[p.pos];

  /** What player `p` in `play` is doing, as a clip: { clip, t?, speed?, style? }. */
  function action(p, play, after) {
    const speed = Math.hypot(p.vx, p.vy);
    if (after?.celebrate?.has(p.id)) return { clip: 'dance', dance: after.dance ?? 'robot', loop: true };
    if (after?.mourn?.has(p.id)) return { clip: 'idle', loop: true };
    if (p.down > 0 || p.act === 'tackled') return { clip: 'ko', t: Math.min(1, (p.downT ?? 0) / 0.9) };
    if (p.act === 'dive') return { clip: 'leap', t: Math.min(1, p.actT / 0.7) };
    if (p.act === 'jump') return { clip: 'jump', t: Math.min(1, p.actT / 0.7) };
    // (The ball leaves his hand as the arm comes through.)
    if (p.act === 'throw') return { clip: 'cast', t: Math.min(1, 0.34 + p.actT / 0.55) };
    if (p.act === 'kick') return { clip: 'attack', t: Math.min(1, p.actT / 0.7), style: 'front-kick' };
    if (p.act === 'stiff') return { clip: 'attack', t: Math.min(1, p.actT / 0.5), style: 'palm' };
    if (p.act === 'kneel') return { clip: 'bow', t: Math.min(0.5, p.actT) };
    if (p.eng) return { clip: 'attack', t: 0.35 + 0.15 * Math.sin(play.t * 7 + p.x), style: 'palm' };
    if (play.t <= 0 && !play.done) {
      if (LINE.includes(p.pos) || DLINE.includes(p.pos) || (play.kind !== 'kickoff' && p.pos === 'MLB')) return { clip: 'stance', stance: 'horse', loop: true };
      return { clip: 'idle', loop: true };
    }
    if (speed > 4.2) return { clip: 'run', speed: speed / 8, loop: true };
    if (speed > 0.5) return { clip: 'walk', speed: Math.max(0.6, speed / 2.2), loop: true };
    return { clip: 'idle', loop: true };
  }

  /**
   * How player `p` has the ball, if he has it (carry.js): the quarterback in both hands until he throws or runs with
   * it, the center's on the ground, anyone else tucked, under the left arm while the right stiff-arms.
   */
  function carrying(p, play, after) {
    const b = play.ball;
    if (after?.celebrate?.has(p.id)) return null;
    // Reaching for a ball on its way to him: the last moments of its flight.
    if (b.mode === 'air' && b.air && catcher === p && b.air.T - b.air.t < 0.42) return 'catch';
    // The back coming to the mesh for a handoff: the pocket made for the ball, the inside arm up, the other under it.
    if (p.job?.job === 'runner' && b.mode === 'held' && b.carrier?.pos === 'QB' && b.carrier !== p && !play.flags.handed
      && play.t > 0 && play.t > (p.job.handoff ?? 0.6) - 0.45) return 'pocket';
    if (b.carrier !== p || b.mode !== 'held') return null;
    if (p.pos === 'C' && play.t <= 0) return 'snap';
    if (p.act === 'throw') return 'throw';
    if (p.act === 'stiff') return 'tuckL';
    // Just caught: both hands on it a moment, then tucked away.
    if (p.act === 'catch' && p.actT < 0.3) return 'secure';
    if (p.pos === 'QB' && p.unit === 'O' && !p.down && Math.hypot(p.vx ?? 0, p.vy ?? 0) < 4.2 && p.act !== 'dive' && p.act !== 'kneel') return 'ready';
    return 'tuck';
  }

  /**
   * Who the ball in the air is coming down to: a pass's target; on a snap, the man it is snapped to; a kick, whoever of
   * the other side is under it.
   */
  let catcher = null;
  function catcherOf(play) {
    const a = play.ball.mode === 'air' ? play.ball.air : null;
    if (!a) return null;
    if (a.target) return a.target;
    if (a.kind === 'pass' || a.kind === 'fg') return null;
    let best = null, bd = a.kind === 'snap' ? 2.5 : 2;
    for (const p of play.players) {
      if (a.kind === 'snap' ? p.team !== play.off || p.pos === 'C' : p.team === play.off) continue;
      const d = Math.hypot(p.x - a.x1, p.y - a.y1);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  /**
   * Puts the robots where `play` (sim/play.js) has its players. `focus` are ids posed every frame (the carrier, the
   * player's man). `after`: { celebrate: Set of ids, dance } once the whistle has gone.
   */
  function sync(play, dt, time, { focus = [], after = null, me = null } = {}) {
    const mine = me ? play.byId.get(me) : null;
    ring.visible = !!mine && !after;
    if (mine) {
      const [x, , z] = toWorld(mine.x, mine.y);
      ring.position.x = x; ring.position.z = z;
      const k = (time * 1.6) % 1;
      pulse.scale.set(1 + k * 0.45, 1 + k * 0.45, 0.15);
      pulseMat.opacity = 0.45 * (1 - k);
      ringMat.color.set(mine.team === play.off ? '#39d0ff' : '#ffd23a');
      pulseMat.color.copy(ringMat.color);
    }
    catcher = catcherOf(play);
    const seen = new Set();
    for (const p of play.players) {
      const v = viewOf(p);
      if (!v) continue;
      seen.add(v);
      v.bot.group.visible = true;
      const [x, , z] = toWorld(p.x, p.y);
      v.bot.group.position.set(x, 0, z);
      // Field facing (0 = toward +y) to world yaw: the robot's front is +z; field +y is world −z.
      v.bot.group.rotation.y = Math.PI - p.face;
      if (p.down > 0) p.downT = (p.downT ?? 0) + dt; else p.downT = 0;
      v.want = action(p, play, after);
      v.want.carry = carrying(p, play, after);
      v.phase += dt;
    }
    for (const v of all) if (!seen.has(v)) v.bot.group.visible = false;

    // Pose: the focus every frame; the rest by turns, those that changed clip first.
    const must = new Set([...focus.map((id) => play.byId.get(id)), catcher].filter(Boolean).map(viewOf));
    const list = [...seen];
    let budget = BUDGET;
    for (const v of list) if (must.has(v) || v.want.carry || v.want.clip !== v.clip || (v.want.carry ?? null) !== v.carry) pose(v, time, play);
    for (let i = 0; i < list.length && budget > 0; i++) {
      const v = list[(turn + i) % list.length];
      if (v.posedAt === time) continue;
      pose(v, time, play); budget--;
    }
    turn = (turn + BUDGET) % Math.max(1, list.length);
  }

  function pose(v, time, play) {
    const w = v.want;
    if (w.style !== v.style || w.stance !== v.stanceName || !v.styled) {
      // (The arms that hold the ball are posed over the clip's, in the engine's own pose.)
      v.bot.setStyle({ attack: w.style ?? 'cross', stance: w.stance ?? 'boxing', heavy: v.build === 'heavy' ? 0.4 : 0, after: (k) => { if (v.carry) carryPose(k, v.carry, v.ballAt, v.mem); } });
      v.style = w.style; v.stanceName = w.stance; v.styled = true;
    }
    v.carry = w.carry ?? null;
    // Where the ball is in his own space, for the hands that go to it.
    if (v.carry === 'snap') v.ballAt = SNAP;
    else if (v.carry === 'catch') {
      const b = play.ball;
      v.bot.group.updateMatrixWorld();
      inv.copy(v.bot.group.matrixWorld).invert();
      fa.set(...toWorld(b.x, b.y, b.h * YD)).applyMatrix4(inv);
      v.ballAt = [fa.x, fa.y, fa.z];
    } else v.ballAt = null;
    // The hand on the ball closed round it; the other left to the clip.
    const hands = { tuck: 'R', tuckL: 'L', ready: 'both', secure: 'both', catch: 'both', throw: 'R', snap: 'R', pocket: 'both' }[v.carry] ?? null;
    const key = hands && `${v.carry}:${hands}`;
    if (key !== v.hands) {
      v.bot.hands('relaxed', { hand: 'both' });
      if (hands) v.bot.hands(HANDS[v.carry], { hand: hands });
      v.hands = key;
    }
    v.clip = w.clip;
    v.bot.pose({ clip: w.clip, t: w.t ?? 0, time: v.phase + v.seed, speed: w.speed ?? 1, dance: w.dance, stance: w.stance });
    v.posedAt = time;
  }

  /**
   * Where player `p`'s robot has the ball, in the world: { at, axis, up } (Vector3s), or null if not in his hands
   * (carry.js `frame`). Read after `sync` has posed him.
   */
  function holding(p) {
    const v = viewOf(p);
    if (!v || !v.carry || v.posedAt < 0) return null;
    const f = carryFrame(v.bot, v.carry);
    if (!f) return null;
    v.bot.group.updateMatrixWorld();
    const M = v.bot.group.matrixWorld;
    fa.set(...f.at).applyMatrix4(M);
    fb.set(...f.axis).transformDirection(M);
    fc.set(...f.up).transformDirection(M);
    return { at: fa, axis: fb, up: fc };
  }

  /** Stands everyone still in a pose (the menus behind). */
  function hide() { for (const v of all) v.bot.group.visible = false; ring.visible = false; }

  return { O, D, all, dress, sync, hide, viewOf, holding, get catcher() { return catcher; } };
}
