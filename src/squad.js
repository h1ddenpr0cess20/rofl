/**
 * The robots on the field: eight in the standard build (whoever has the ball plays them) and eight in the heavy,
 * armored build (the defense; on a kickoff, the kicking team), all in the engine's football gear: a helmet and
 * facemask (a skill player's two bars on the standard build, a lineman's cage on the heavy), shoulder pads with the
 * position's number (roster.js `NUMBERS`) in LEDs set into them front and back, and cleats. Each is dressed in its
 * team's finish when the ball changes hands, put where the play says its player is, turned the way he faces, and
 * posed by what he is doing: set at the line, running, blocking, throwing, diving, down, celebrating. The referee
 * (referee.js) works the play among them.
 *
 * Posing a robot costs about as much as drawing it, so not all sixteen are posed every frame: the ball carrier and the
 * player's own man are, and the rest take turns within a budget.
 */
import { createRobot } from 'madness-engine/people/robot';
import { OFFENSE, DEFENSE, LINE, DLINE, NUMBERS } from './roster.js';
import { createReferee } from './referee.js';
import { toWorld, YD } from './field.js';
import { pose as carryPose, frame as carryFrame, HANDS, SNAP } from './carry.js';
import { fall, fallOf, kneel } from './falls.js';
import { kick, phase as kickPhase, CONTACT } from './kicks.js';

const BUDGET = 6; // robots posed a frame, at least, besides the ones that always are
const POSE_MS = 4; // ...and past those, as many more as fit in this many milliseconds, so a fast machine poses everyone every frame

export function createSquad(GFX, scene, { detail = 0.6, camera = null } = {}) {
  const make = (build, pos) => {
    const bot = createRobot(GFX, { build, detail, gear: 'football', number: NUMBERS[pos] });
    bot.group.traverse?.((o) => { if (o.isMesh) o.castShadow = true; });
    scene.add(bot.group);
    return { bot, pos, build, clip: null, t: 0, phase: Math.random() * 10, last: 0, team: -1, unit: build === 'heavy' ? 'D' : 'O', face: 0, posedAt: -1, seed: Math.random() * 10, carry: null, hands: null, mem: {}, fallK: 0, fallHow: 'front', kickU: 0, kickPunt: false, nx: 0, nz: 0 };
  };
  const O = Object.fromEntries(OFFENSE.map((p) => [p, make('standard', p)]));
  const D = Object.fromEntries(DEFENSE.map((p) => [p, make('heavy', p)]));
  const all = [...Object.values(O), ...Object.values(D)];
  const referee = createReferee(GFX, scene, { detail });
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
  function action(p, play, after, was = null) {
    const speed = Math.hypot(p.vx, p.vy);
    if (after?.celebrate?.has(p.id)) return { clip: 'dance', dance: after.dance ?? 'robot', loop: true };
    if (after?.mourn?.has(p.id)) return { clip: 'idle', loop: true };
    // Down: standing still under the fall (falls.js), which does the rest.
    if (p.down > 0 || p.act === 'tackled') return { clip: 'idle', loop: true };
    if (p.act === 'dive') return { clip: 'leap', t: Math.min(1, p.actT / 0.7) };
    if (p.act === 'jump') return { clip: 'jump', t: Math.min(1, p.actT / 0.7) };
    // (The ball leaves his hand as the arm comes through.)
    // (A spike is no throw: posed over standing, carry.js 'spike'.)
    if (p.act === 'throw' && play.kind === 'spike') return { clip: 'idle', loop: true };
    if (p.act === 'throw') return { clip: 'cast', t: Math.min(1, 0.34 + p.actT / 0.55) };
    // (A kick is posed over standing still: kicks.js.)
    if (p.act === 'kick') return { clip: 'idle', loop: true };
    if (p.act === 'stiff') return { clip: 'attack', t: Math.min(1, p.actT / 0.5), style: 'palm' };
    if (p.act === 'kneel') return { clip: 'idle', loop: true, kneel: Math.min(1, p.actT / 0.4) };
    // Locked in a block: posed over standing (carry.js 'block').
    if (p.eng && play.ball.carrier !== p) return { clip: 'idle', loop: true, shove: 0.5 + 0.5 * Math.sin(play.t * 6 + p.x * 3) };
    // The holder on a field goal: down on his knees for the snap, and to hold it for the kick.
    if (p.job?.job === 'holder' && !play.done) return { clip: 'stance', stance: 'seiza', loop: true };
    if (play.t <= 0 && !play.done) {
      if (LINE.includes(p.pos) || DLINE.includes(p.pos) || (play.kind !== 'kickoff' && p.pos === 'MLB')) return { clip: 'stance', stance: 'horse', loop: true };
      return { clip: 'idle', loop: true };
    }
    // (A little slack the way he was already going, so one running near a threshold does not flicker between clips.)
    if (speed > (was === 'run' ? 3.4 : 4.6)) return { clip: 'run', speed: speed / 8, loop: true };
    if (speed > (was === 'walk' || was === 'run' ? 0.35 : 0.65)) return { clip: 'walk', speed: Math.max(0.6, speed / 2.2), loop: true };
    return { clip: 'idle', loop: true };
  }

  /**
   * How player `p` has the ball, if he has it (carry.js): the quarterback in both hands until he throws or runs with
   * it, the center's on the ground, anyone else tucked, under the left arm while the right stiff-arms.
   */
  function carrying(p, play, after) {
    const b = play.ball;
    if (after?.celebrate?.has(p.id)) return null;
    // The quarterback who has just pitched it: both arms following it out toward the back.
    if (b.mode === 'air' && b.air?.kind === 'pitch' && b.air.passer === p && b.air.t < 0.35) return 'toss';
    // Reaching for a ball on its way to him: the last moments of its flight.
    if (b.mode === 'air' && b.air && catcher === p && b.air.T - b.air.t < 0.42) return 'catch';
    // A defender on the spot where a pass comes down goes up for it too.
    if (b.mode === 'air' && b.air?.kind === 'pass' && b.air.passer && p.team !== b.air.passer.team && !p.down
      && b.air.T - b.air.t < 0.42 && Math.hypot(p.x - b.air.x1, p.y - b.air.y1) < 1.6) return 'catch';
    // The back coming to the mesh for a handoff: the pocket made for the ball, the inside arm up, the other under it.
    if (p.job?.job === 'runner' && b.mode === 'held' && b.carrier?.pos === 'QB' && b.carrier !== p && !play.flags.handed
      && play.t > 0 && play.t > (p.job.handoff ?? 0.6) - 0.45) return 'pocket';
    if (p.eng && b.carrier !== p && !p.down) return 'block';
    // The spike: slammed into the turf in front of him.
    if (p.act === 'throw' && play.kind === 'spike' && p.actT < 0.6) return 'spike';
    if (b.carrier !== p || b.mode !== 'held') return null;
    if (p.pos === 'C' && play.t <= 0) return 'snap';
    if (p.job?.job === 'holder' && !b.kicked) return 'hold';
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
  let catcher = null, lastPlay = null;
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
    // A new play: everyone starts on his feet.
    if (play !== lastPlay) { lastPlay = play; for (const v of all) { v.fallK = 0; v.mem = {}; v.nx = 0; v.nz = 0; } }
    catcher = catcherOf(play);
    const seen = new Set();
    for (const p of play.players) {
      const v = viewOf(p);
      if (!v) continue;
      seen.add(v);
      v.player = p;
      v.bot.group.visible = true;
      const [x, , z] = toWorld(p.x, p.y);
      v.bot.group.position.set(x, 0, z);
      // Field facing (0 = toward +y) to world yaw: the robot's front is +z; field +y is world −z.
      v.bot.group.rotation.y = Math.PI - p.face;
      if (p.down > 0) p.downT = (p.downT ?? 0) + dt; else p.downT = 0;
      // Going down (quickly) or getting up again (slower).
      const down = (p.down > 0 || p.act === 'tackled') && !after?.celebrate?.has(p.id);
      if (down && v.fallK === 0) v.fallHow = fallOf(p);
      v.fallK = Math.max(0, Math.min(1, v.fallK + (down ? dt / 0.45 : -dt / 0.8)));
      v.want = action(p, play, after, v.clip);
      v.want.carry = carrying(p, play, after);
      v.kickU = after ? 0 : kickPhase(p, play);
      v.kickPunt = p.job?.job === 'punter';
      nudge(v, p, play, dt);
      v.phase += dt;
    }
    for (const v of all) if (!seen.has(v)) v.bot.group.visible = false;
    referee.sync(play, dt, time, { after, camera });
    keepApart(seen);
    apartOnGround(seen);
    clearOfFallen(seen);

    // Pose: the focus every frame; the rest by turns, those that changed clip first.
    const t0 = performance.now();
    const must = new Set([...focus.map((id) => play.byId.get(id)), catcher].filter(Boolean).map(viewOf));
    const list = [...seen];
    let budget = BUDGET, posed = 0;
    for (const v of list) if (must.has(v) || (v.want.carry && v.want.carry !== 'block') || v.kickU > 0 || v.want.kneel > 0 || (v.fallK > 0 && v.fallK < 1) || v.fallK !== v.posedFall || v.want.clip !== v.clip || (v.want.carry ?? null) !== v.carry) pose(v, time, play);
    for (let i = 0; i < list.length && (budget > 0 || performance.now() - t0 < POSE_MS); i++) {
      const v = list[(turn + i) % list.length];
      if (v.posedAt === time) continue;
      pose(v, time, play); budget--; posed++;
    }
    turn = (turn + posed) % Math.max(1, list.length);
  }

  function pose(v, time, play) {
    const w = v.want;
    if (w.style !== v.style || w.stance !== v.stanceName || !v.styled) {
      // (The arms that hold the ball are posed over the clip's, in the engine's own pose.)
      v.bot.setStyle({ attack: w.style ?? 'cross', stance: w.stance ?? 'boxing', heavy: v.build === 'heavy' ? 0.4 : 0, after: (k) => { fall(k, v.fallHow, v.fallK); kneel(k, v.want?.kneel ?? 0); kick(k, v.kickU, v.kickPunt); if (v.carry) carryPose(k, v.carry, v.ballAt, v.mem); } });
      v.style = w.style; v.stanceName = w.stance; v.styled = true;
    }
    v.carry = w.carry ?? null;
    // Where the ball is in his own space, for the hands that go to it.
    if (v.carry === 'snap') v.ballAt = SNAP;
    else if (v.carry === 'block') {
      // Whom he is locked with: his hands go to that man's chest.
      const p = play.players.find((x) => viewOf(x) === v), e = p?.eng, o = e && (e.b === p ? e.d : e.b);
      const ov = o && viewOf(o);
      if (ov) {
        v.bot.group.updateMatrixWorld();
        inv.copy(v.bot.group.matrixWorld).invert();
        fa.copy(ov.bot.group.position).setY(1.3).applyMatrix4(inv);
        v.ballAt = { shove: w.shove ?? 0, at: [fa.x, fa.y, fa.z] };
      } else v.ballAt = { shove: w.shove ?? 0, at: null };
    }
    else if (v.carry === 'catch') {
      const b = play.ball;
      v.bot.group.updateMatrixWorld();
      inv.copy(v.bot.group.matrixWorld).invert();
      fa.set(...toWorld(b.x, b.y, b.h * YD)).applyMatrix4(inv);
      v.ballAt = [fa.x, fa.y, fa.z];
    } else if (v.carry === 'toss') {
      // Toward the back's waist, the arms going out from the chest in the first moment after the ball leaves them.
      const a = play.ball.air, to = a.target;
      v.bot.group.updateMatrixWorld();
      inv.copy(v.bot.group.matrixWorld).invert();
      fa.set(...toWorld(to.x, to.y)).setY(1.0).applyMatrix4(inv);
      const cx = 0, cy = 1.3, cz = 0.05, dx = fa.x - cx, dy = fa.y - cy, dz = fa.z - cz, n = Math.hypot(dx, dy, dz) || 1;
      const out = 0.3 + 1.2 * Math.min(1, a.t / 0.12);
      v.ballAt = [cx + dx / n * out, cy + dy / n * out, cz + dz / n * out];
    } else if (v.carry === 'spike') v.ballAt = { u: Math.min(1, (v.player?.actT ?? 1) / 0.15) };
    else v.ballAt = null;
    // The hand on the ball closed round it; the other left to the clip.
    const hands = { tuck: 'R', tuckL: 'L', ready: 'both', secure: 'both', catch: 'both', toss: 'both', spike: 'R', throw: 'R', snap: 'R', pocket: 'both', hold: 'L', block: 'both' }[v.carry] ?? null;
    const key = hands && `${v.carry}:${hands}`;
    if (key !== v.hands) {
      v.bot.hands('relaxed', { hand: 'both' });
      if (hands) v.bot.hands(HANDS[v.carry], { hand: hands });
      v.hands = key;
    }
    v.clip = w.clip;
    v.bot.pose({ clip: w.clip, t: w.t ?? 0, time: v.phase + v.seed, speed: w.speed ?? 1, dance: w.dance, stance: w.stance });
    v.posedAt = time;
    v.posedFall = v.fallK;
  }

  /**
   * The kicker's last steps, for the eye: brought onto the ball so his foot meets it (the sim has him kick from a
   * little behind it), and eased back to where the sim has him after. Applied to his robot's position.
   */
  const tmp = new GFX.Vector3();
  function nudge(v, p, play, dt) {
    let tx = 0, tz = 0;
    const j = p.job?.job, b = play.ball;
    if (v.kickU > 0 && v.kickU <= CONTACT && (j === 'kickoff' || j === 'kicker')) {
      // Where the ball is: on its tee, or in the holder's hands.
      let bx, bz;
      if (j === 'kickoff') [bx, , bz] = toWorld(b.x, b.y);
      else {
        const h = b.carrier && holding(b.carrier);
        if (!h) return ease(v, 0, 0, dt);
        bx = h.at.x; bz = h.at.z;
      }
      // His hips a step behind it and a little to its left, so the right foot comes through it.
      const yaw = Math.PI - p.face, fx = Math.sin(yaw), fz = Math.cos(yaw);
      const want = [bx - fx * 0.3 + fz * 0.13, bz - fz * 0.3 - fx * 0.13];
      const g = v.bot.group.position, k = v.kickU / CONTACT;
      tx = (want[0] - g.x) * k; tz = (want[1] - g.z) * k;
      v.nx = tx; v.nz = tz;
    } else ease(v, 0, 0, dt);
    v.bot.group.position.x += v.nx; v.bot.group.position.z += v.nz;
  }
  function ease(v, x, z, dt) { const k = 1 - Math.exp(-dt / 0.2); v.nx += (x - v.nx) * k; v.nz += (z - v.nz) * k; }

  /** Where player `p`'s robot has the ball of his right foot, in the world (a Vector3, reused). */
  function footOf(p) {
    const v = viewOf(p);
    if (!v) return null;
    v.bot.group.updateMatrixWorld();
    return tmp.set(...v.bot.point('footR', [-0.1246, 0.0292, 0.1576])).applyMatrix4(v.bot.group.matrixWorld);
  }

  /** Where player `p`'s right hand is, in the world: in his palm, just past the wrist. */
  function handOf(p) {
    const v = viewOf(p);
    if (!v) return null;
    v.bot.group.updateMatrixWorld();
    return tmp.set(...v.bot.point('handR', [-0.3045, 0.82, 0.0315])).applyMatrix4(v.bot.group.matrixWorld);
  }

  /**
   * Nobody stands in anybody: the sim lets two men locked in a block come right together, so on screen any two on
   * their feet are kept a body apart (a heavy one, a little more), each moved half the difference. At that distance a
   * blocker's hands land on the other's chest.
   */
  function keepApart(seen) {
    const up = [...seen].filter((v) => v.fallK < 0.3);
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < up.length; i++) for (let j = i + 1; j < up.length; j++) {
        const A = up[i].bot.group.position, B = up[j].bot.group.position;
        const min = 0.6 + (up[i].build === 'heavy' ? 0.05 : 0) + (up[j].build === 'heavy' ? 0.05 : 0);
        let dx = B.x - A.x, dz = B.z - A.z;
        const d = Math.hypot(dx, dz);
        if (d >= min) continue;
        if (d < 1e-4) { dx = 1; dz = 0; } else { dx /= d; dz /= d; }
        const push = (min - d) / 2;
        A.x -= dx * push; A.z -= dz * push; B.x += dx * push; B.z += dz * push;
      }
    }
  }

  /** The line of a man on the ground, feet to head: points along it, in the world (x, z), `f` of his length. */
  function bodyLine(l) {
    const lp = l.bot.group.position, yaw = l.bot.group.rotation.y, sgn = l.fallHow === 'back' ? -1 : 1;
    const fx = Math.sin(yaw) * sgn, fz = Math.cos(yaw) * sgn, len = 1.9 * l.fallK;
    return [0, 0.25, 0.5, 0.75, 1].map((f) => [lp.x + fx * len * f, lp.z + fz * len * f]);
  }

  /**
   * Two men on the ground do not lie in each other (a man who dives on a loose ball next to one already down lands
   * beside him), except a tackler and the man he took down, who go down wrapped together. The one who went down later
   * is moved, for the eye only.
   */
  function apartOnGround(seen) {
    const lying = [...seen].filter((v) => v.fallK > 0.3);
    if (lying.length < 2) return;
    const CLEAR = 0.45;
    for (let pass = 0; pass < 3; pass++) for (let i = 0; i < lying.length; i++) for (let j = i + 1; j < lying.length; j++) {
      let a = lying[i], b = lying[j];
      if (a.player?.tackledBy === b.player || b.player?.tackledBy === a.player) continue;
      if (b.fallK > a.fallK) [a, b] = [b, a]; // b: the later one down
      const A = bodyLine(a), B = bodyLine(b);
      let best = Infinity, ox = 0, oz = 0;
      for (const [ax, az] of A) for (const [bx, bz] of B) {
        const d = Math.hypot(bx - ax, bz - az);
        if (d < best) { best = d; ox = bx - ax; oz = bz - az; }
      }
      if (best >= CLEAR) continue;
      if (best < 1e-3) { const yaw = a.bot.group.rotation.y; ox = Math.cos(yaw); oz = -Math.sin(yaw); } else { ox /= best; oz /= best; }
      const g = b.bot.group.position;
      g.x += ox * (CLEAR - best); g.z += oz * (CLEAR - best);
    }
  }

  /**
   * Nobody stands in a man lying on the ground: the sim knows each player as a circle where his feet are, so a robot
   * on his feet over one lying down (stretched out over two meters of turf) is moved, for the eye only, just off him.
   */
  function clearOfFallen(seen) {
    const lying = [...seen].filter((v) => v.fallK > 0.3);
    if (!lying.length) return;
    // (A man pushed off one body in a pile can be pushed onto another: a few passes settle it.)
    for (let pass = 0; pass < 4; pass++) for (const v of seen) {
      if (v.fallK > 0.3) continue;
      const g = v.bot.group.position;
      for (const l of lying) {
        // His body: a line from his feet to past his head, along the way he fell.
        const lp = l.bot.group.position, yaw = l.bot.group.rotation.y, sgn = l.fallHow === 'back' ? -1 : 1;
        const fx = Math.sin(yaw) * sgn, fz = Math.cos(yaw) * sgn, len = 1.9 * l.fallK;
        const dx = g.x - lp.x, dz = g.z - lp.z;
        const along = Math.max(0, Math.min(len, dx * fx + dz * fz));
        const px = lp.x + fx * along, pz = lp.z + fz * along;
        let ox = g.x - px, oz = g.z - pz;
        const d = Math.hypot(ox, oz), clear = 0.5;
        if (d >= clear) continue;
        if (d < 1e-3) { ox = -fz; oz = fx; } else { ox /= d; oz /= d; }
        g.x = px + ox * clear; g.z = pz + oz * clear;
      }
    }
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
    // A punter lets it go as his leg swings through: it drops from his hands onto the foot.
    if (v.kickPunt && v.carry === 'ready' && v.kickU > 0.25) {
      const s = Math.min(1, (v.kickU - 0.25) / (CONTACT - 0.25)), foot = v.bot.point('footR', [-0.1246, 0.0292, 0.1576]);
      f.at = f.at.map((a, i) => a + (foot[i] + (i === 1 ? 0.12 : 0) - a) * s * s);
    }
    fa.set(...f.at).applyMatrix4(M);
    fb.set(...f.axis).transformDirection(M);
    fc.set(...f.up).transformDirection(M);
    return { at: fa, axis: fb, up: fc };
  }

  /** Stands everyone still in a pose (the menus behind). */
  function hide() { for (const v of all) v.bot.group.visible = false; ring.visible = false; referee.hide(); }

  return { O, D, all, referee, dress, sync, hide, viewOf, holding, footOf, handOf, get catcher() { return catcher; } };
}
